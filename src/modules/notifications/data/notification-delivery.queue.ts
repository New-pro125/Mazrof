import { Queue } from 'bullmq';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { RedisClient } from '@/types/redis.js';

const QUEUE_NAME = 'notification-delivery';

export interface NotificationDeliveryJob {
  outboxId: string;
}

/** Owns the durable delivery queue; job IDs match outbox IDs so enqueues deduplicate. */
@injectable()
export class NotificationDeliveryQueue {
  private queue: Queue<NotificationDeliveryJob> | null = null;

  constructor(@inject(CORE_TYPES.RedisClient) private readonly redis: RedisClient) {}

  async enqueue(outboxId: string): Promise<void> {
    await this.client().add('deliver', { outboxId }, { jobId: outboxId });
  }

  async close(): Promise<void> {
    await this.queue?.close();
    this.queue = null;
  }

  private client(): Queue<NotificationDeliveryJob> {
    this.queue ??= new Queue<NotificationDeliveryJob>(QUEUE_NAME, { connection: this.redis });

    return this.queue;
  }
}
