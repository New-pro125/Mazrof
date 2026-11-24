import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import type { NotificationOutboxRepository } from '@/modules/notifications/logic/ports/notification-outbox.repository.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

const BATCH_SIZE = 500;

/** Re-adds due outbox rows after startup so commits are never lost to enqueue failures. */
@injectable()
export class NotificationReconciler {
  constructor(
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationDeliveryQueue)
    private readonly queue: NotificationDeliveryQueue,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {}

  async requeuePending(): Promise<number> {
    const rows = await this.outbox.findPending(BATCH_SIZE);

    for (const row of rows) {
      try {
        await this.queue.enqueue(row.id);
      } catch (error) {
        this.logger.warn(
          { err: error, outboxId: row.id },
          'Notification reconciliation enqueue failed',
        );
      }
    }

    return rows.length;
  }
}
