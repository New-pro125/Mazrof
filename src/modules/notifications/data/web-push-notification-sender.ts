import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type {
  NotificationDelivery,
  NotificationSender,
} from '@/core/notifications/notification-sender.js';
import { ProviderDeliveryFailedException } from '@/modules/notifications/data/notification-errors.js';
import type { WebPushClient } from '@/modules/notifications/data/web-push.client.js';
import type { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

const PUSH_TTL_SECONDS = 86_400;

/** Sends IDs-only Web Push messages through the provider-agnostic sender port. */
@injectable()
export class WebPushNotificationSender implements NotificationSender {
  constructor(
    @inject(NOTIFICATION_TYPES.WebPushClient) private readonly client: WebPushClient,
    @inject(NOTIFICATION_TYPES.TargetHandleAdapter) private readonly adapter: TargetHandleAdapter,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {}

  async send(input: NotificationDelivery): Promise<void> {
    const handle = this.adapter.read(input.platform, input.handle);

    if (handle.kind !== 'web') {
      throw new Error('Web Push sender requires a web subscription handle');
    }

    const payload = JSON.stringify({
      type: input.type,
      chatId: input.chatId,
      messageId: input.messageId,
      senderId: input.senderId,
      ...(input.mentionedUserId === null ? {} : { mentionedUserId: input.mentionedUserId }),
      occurredAt: input.occurredAt,
    });

    try {
      await this.client.sendNotification(handle.subscription, payload, {
        TTL: PUSH_TTL_SECONDS,
        topic: input.deliveryId.replaceAll('-', ''),
      });
    } catch (error) {
      const statusCode = this.client.statusCodeOf(error);
      const context: {
        deliveryId: string;
        targetId: string;
        handleHash: string;
        platform: string;
        statusCode?: number;
      } = {
        deliveryId: input.deliveryId,
        targetId: input.targetId,
        handleHash: input.handleHash,
        platform: input.platform,
      };

      if (statusCode !== undefined) {
        context.statusCode = statusCode;
      }

      this.logger.warn(context, 'Web Push delivery failed');
      throw new ProviderDeliveryFailedException(error);
    }
  }
}
