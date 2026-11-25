import type { Job } from 'bullmq';
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { MessagePinRepository } from '@/modules/messages/logic/ports/message-pin.repository.js';
import { RepeatableCleanupWorker } from '@/modules/messages/logic/repeatable-cleanup.worker.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import type { RedisClient } from '@/types/redis.js';

const QUEUE_NAME = 'pin-cleanup';
const JOB_NAME = 'delete-expired-pins';
const REPEAT_KEY = 'pin-cleanup-expired-pins';
const BATCH_SIZE = 100;
const MAX_BATCHES = 100;

/** Owns the repeatable job that physically removes elapsed pin metadata. */
@injectable()
export class PinCleanupWorker extends RepeatableCleanupWorker<{ deleted: number }> {
  private readonly pins: MessagePinRepository;
  private readonly logger: Logger;

  constructor(
    @inject(MESSAGES_TYPES.MessagePinRepository) pins: MessagePinRepository,
    @inject(CORE_TYPES.RedisClient) redis: RedisClient,
    @inject(CORE_TYPES.Config) config: AppConfig,
    @inject(CORE_TYPES.Logger) logger: Logger,
  ) {
    super({
      connection: redis,
      queueName: QUEUE_NAME,
      jobName: JOB_NAME,
      repeatKey: REPEAT_KEY,
      intervalMs: config.pinCleanup.intervalMinutes * 60_000,
      loggerLabel: 'Pin cleanup',
      logger,
    });
    this.pins = pins;
    this.logger = logger;
  }

  override async process(_job?: Job): Promise<{ deleted: number }> {
    let deleted = 0;

    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const removed = await this.pins.deleteExpired(new Date(), BATCH_SIZE);
      deleted += removed;

      if (removed < BATCH_SIZE) {
        break;
      }
    }

    this.logger.info({ deleted }, 'Expired message pin cleanup completed');

    return { deleted };
  }
}
