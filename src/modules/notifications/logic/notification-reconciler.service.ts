import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import type { NotificationOutboxRepository } from '@/modules/notifications/logic/ports/notification-outbox.repository.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

/** Drains due outbox rows after startup and periodically thereafter. */
@injectable()
export class NotificationReconciler {
  private running: boolean = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationDeliveryQueue)
    private readonly queue: NotificationDeliveryQueue,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async requeuePending(): Promise<number> {
    if (this.running) {
      return 0;
    }

    this.running = true;
    let attempted = 0;

    try {
      for (;;) {
        const batchSize = this.config.notifications.reconcileBatchSize;
        const rows = await this.outbox.findPending(batchSize);

        if (rows.length === 0) {
          break;
        }

        let succeeded = 0;

        for (const row of rows) {
          try {
            await this.queue.enqueue(row.id);
            succeeded += 1;
          } catch (error) {
            this.logger.warn(
              { err: error, outboxId: row.id },
              'Notification reconciliation enqueue failed',
            );
          }
        }

        attempted += rows.length;

        if (succeeded === 0) {
          this.logger.warn({ batchSize }, 'Notification reconciliation made no progress');
          break;
        }
      }
    } finally {
      this.running = false;
    }

    return attempted;
  }

  startRelay(): void {
    if (this.timer !== null) {
      return;
    }

    this.timer = setInterval(() => {
      void this.requeuePending().catch((error: unknown) => {
        this.logger.error({ err: error }, 'Notification relay failed');
      });
    }, this.config.notifications.relayIntervalMs);
    this.timer.unref();
  }

  stopRelay(): void {
    if (this.timer === null) {
      return;
    }

    clearInterval(this.timer);
    this.timer = null;
  }
}
