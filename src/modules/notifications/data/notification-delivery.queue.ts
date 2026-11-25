import { Queue } from 'bullmq';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { NOTIFICATION_QUEUE_NAME } from '@/modules/notifications/data/notification-queue-name.js';
import type { NotificationEnqueuer } from '@/modules/notifications/logic/ports/notification-enqueuer.js';
import type { RedisClient } from '@/types/redis.js';

export interface NotificationDeliveryJob {
  outboxId: string;
}

/** Owns the durable delivery queue; job IDs match outbox IDs so enqueues deduplicate. */
@injectable()
export class NotificationDeliveryQueue implements NotificationEnqueuer {
  private queue: Queue<NotificationDeliveryJob> | null = null;

  constructor(
    @inject(CORE_TYPES.RedisClient) private readonly redis: RedisClient,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async enqueue(outboxId: string): Promise<void> {
    const { maxAttempts, backoffMs } = this.config.notifications;

    await this.client().add(
      'deliver',
      { outboxId },
      {
        jobId: outboxId,
        attempts: maxAttempts,
        backoff: { type: 'exponential', delay: backoffMs },
        removeOnComplete: true,
        removeOnFail: 100,
      },
    );
  }

  async close(): Promise<void> {
    await this.queue?.close();
    this.queue = null;
  }

  private client(): Queue<NotificationDeliveryJob> {
    this.queue ??= new Queue<NotificationDeliveryJob>(NOTIFICATION_QUEUE_NAME, {
      connection: this.redis,
    });

    return this.queue;
  }
}
