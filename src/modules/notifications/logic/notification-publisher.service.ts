import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  type NotificationEvent,
  notificationEventSchema,
} from '@/core/notifications/notification-event.js';
import type { NotificationMuteReader } from '@/core/notifications/notification-mute.reader.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';
import type { NotificationRecipientReader } from '@/core/notifications/notification-recipient.reader.js';
import type { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type {
  CreateOutboxRow,
  NotificationOutboxRepository,
} from '@/modules/notifications/logic/ports/notification-outbox.repository.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

/** Fans typed events out into the durable outbox; never throws to the producer. */
@injectable()
export class NotificationPublisherService implements NotificationPublisher {
  constructor(
    @inject(CORE_TYPES.NotificationRecipientReader)
    private readonly recipients: NotificationRecipientReader,
    @inject(CORE_TYPES.NotificationMuteReader) private readonly mute: NotificationMuteReader,
    @inject(NOTIFICATION_TYPES.NotificationTargetRepository)
    private readonly targets: NotificationTargetRepository,
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationDeliveryQueue)
    private readonly queue: NotificationDeliveryQueue,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {}

  async publish(candidate: NotificationEvent): Promise<void> {
    const event = notificationEventSchema.parse(candidate);
    const at = new Date(event.occurredAt);
    const candidates = await this.resolveCandidates(event);
    const unmuted: string[] = [];

    for (const userId of candidates) {
      if (!(await this.mute.isMuted(userId, event.chatId, at))) {
        unmuted.push(userId);
      }
    }

    const targets = await this.targets.listActiveByUsers(unmuted);
    const newestByUser = new Map<string, NotificationTargetRecord>();

    for (const target of targets) {
      const existing = newestByUser.get(target.userId);

      if (existing === undefined || target.createdAt.getTime() > existing.createdAt.getTime()) {
        newestByUser.set(target.userId, target);
      }
    }

    if (newestByUser.size === 0) {
      return;
    }

    const eventId = await this.outbox.nextEventId();
    const rows: CreateOutboxRow[] = [...newestByUser.values()].map((target) => ({
      eventId,
      targetId: target.id,
      userId: target.userId,
      type: event.type,
      payload: {
        chatId: event.chatId,
        messageId: event.messageId,
        senderId: event.senderId,
        occurredAt: event.occurredAt,
        ...(event.type === 'message_reply' ? { replyToMessageId: event.replyToMessageId } : {}),
        ...(event.type === 'mention_created' ? { mentionedUserId: target.userId } : {}),
      },
    }));

    const inserted = await this.outbox.createMany(rows);

    for (const row of inserted) {
      try {
        await this.queue.enqueue(row.id);
      } catch (error) {
        this.logger.warn({ err: error, outboxId: row.id }, 'Notification enqueue failed');
      }
    }
  }

  private async resolveCandidates(event: NotificationEvent): Promise<string[]> {
    const active = await this.recipients.listActiveUserIds(event.chatId);
    const eligible = active.filter((userId) => userId !== event.senderId);

    if (event.type === 'mention_created') {
      return eligible.filter((userId) => event.mentionedUserIds.includes(userId));
    }

    return eligible;
  }
}
