import { type Job, Worker } from 'bullmq';
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { NotificationMuteReader } from '@/core/notifications/notification-mute.reader.js';
import type { NotificationSender } from '@/core/notifications/notification-sender.js';
import type { NotificationDeliveryJob } from '@/modules/notifications/data/notification-delivery.queue.js';
import { UnsupportedHandleException } from '@/modules/notifications/data/notification-errors.js';
import { NOTIFICATION_QUEUE_NAME } from '@/modules/notifications/data/notification-queue-name.js';
import type { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type { NotificationPayloadCodec } from '@/modules/notifications/logic/notification-payload.codec.js';
import type { NotificationOutboxRepository } from '@/modules/notifications/logic/ports/notification-outbox.repository.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';
import type { RedisClient } from '@/types/redis.js';

/** Consumes outbox jobs, rechecking target and mute state before each send. */
@injectable()
export class NotificationDeliveryWorker {
  private worker: Worker<NotificationDeliveryJob> | null = null;

  constructor(
    @inject(NOTIFICATION_TYPES.NotificationOutboxRepository)
    private readonly outbox: NotificationOutboxRepository,
    @inject(NOTIFICATION_TYPES.NotificationTargetRepository)
    private readonly targets: NotificationTargetRepository,
    @inject(NOTIFICATION_TYPES.NotificationTargetCipher)
    private readonly cipher: NotificationTargetCipher,
    @inject(CORE_TYPES.NotificationMuteReader) private readonly mute: NotificationMuteReader,
    @inject(CORE_TYPES.NotificationSender) private readonly sender: NotificationSender,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
    @inject(CORE_TYPES.RedisClient) private readonly redis: RedisClient,
    @inject(NOTIFICATION_TYPES.NotificationPayloadCodec)
    private readonly codec: NotificationPayloadCodec,
  ) {}

  start(): Promise<void> {
    if (this.worker !== null) {
      return Promise.resolve();
    }

    this.worker = new Worker<NotificationDeliveryJob>(
      NOTIFICATION_QUEUE_NAME,
      (job) => this.process(job),
      {
        connection: this.redis,
        concurrency: this.config.notifications.queueConcurrency,
      },
    );
    this.worker.on('error', (error: Error) => {
      this.logger.error({ err: error }, 'Notification delivery worker error');
    });

    return Promise.resolve();
  }

  async process(job: Job<NotificationDeliveryJob>): Promise<void> {
    const row = await this.outbox.findById(job.data.outboxId);

    if (!row) {
      return;
    }

    const delivery = this.codec.toDelivery(row);
    const target = await this.targets.findActiveById(row.userId, row.targetId);

    if (!target || (await this.mute.isMuted(row.userId, delivery.chatId, new Date()))) {
      await this.outbox.markSent(row.id, new Date());

      return;
    }

    try {
      await this.sender.send({
        ...delivery,
        targetId: target.id,
        platform: target.platform,
        handleHash: target.handleHash,
        handle: this.decryptHandle(target),
      });
      await this.outbox.markSent(row.id, new Date());
    } catch (error) {
      if (error instanceof UnsupportedHandleException) {
        this.logger.warn(
          {
            deliveryId: row.id,
            targetId: target.id,
            platform: target.platform,
            handleHash: target.handleHash,
          },
          'Skipping unsupported notification target',
        );
        await this.outbox.markSent(row.id, new Date());

        return;
      }

      const message = error instanceof Error ? error.message : 'Unknown sender failure';
      const attempts = job.attemptsMade + 1;

      if (attempts >= this.config.notifications.maxAttempts) {
        await this.outbox.markDead(row.id, attempts, message, new Date());

        return;
      }

      await this.outbox.markFailed(
        row.id,
        attempts,
        new Date(Date.now() + this.config.notifications.backoffMs * 2 ** (attempts - 1)),
        message,
        new Date(),
      );
      throw error;
    }
  }

  async close(): Promise<void> {
    await this.worker?.close();
    this.worker = null;
  }

  private decryptHandle(target: NotificationTargetRecord): string {
    return this.cipher.decrypt({
      ciphertext: target.handleCiphertext,
      iv: target.handleIv,
      authTag: target.handleAuthTag,
      hash: target.handleHash,
      hint: target.handleHint,
    });
  }
}
