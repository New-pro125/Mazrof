import type { Job } from 'bullmq';
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { MediaAccess } from '@/core/media/media-access.port.js';
import type { MentionService } from '@/modules/messages/logic/mention.service.js';
import type { MessageRepository } from '@/modules/messages/logic/ports/message.repository.js';
import type { MessagePinRepository } from '@/modules/messages/logic/ports/message-pin.repository.js';
import { RepeatableCleanupWorker } from '@/modules/messages/logic/repeatable-cleanup.worker.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import type { RedisClient } from '@/types/redis.js';

const QUEUE_NAME = 'self-destruct-cleanup';
const JOB_NAME = 'scrub-expired-messages';
const REPEAT_KEY = 'self-destruct-cleanup-expired-messages';
const BATCH_SIZE = 100;
const MAX_BATCHES = 100;

/** Owns the repeatable job that scrubs elapsed self-destructing messages. */
@injectable()
export class SelfDestructCleanupWorker extends RepeatableCleanupWorker<{ scrubbed: number }> {
  private readonly messages: MessageRepository;
  private readonly pins: MessagePinRepository;
  private readonly mentions: MentionService;
  private readonly getMediaAccess: () => MediaAccess;
  private readonly logger: Logger;

  constructor(
    @inject(MESSAGES_TYPES.MessageRepository) messages: MessageRepository,
    @inject(MESSAGES_TYPES.MessagePinRepository) pins: MessagePinRepository,
    @inject(MESSAGES_TYPES.MentionService) mentions: MentionService,
    @inject(CORE_TYPES.MediaAccessProvider) getMediaAccess: () => MediaAccess,
    @inject(CORE_TYPES.RedisClient) redis: RedisClient,
    @inject(CORE_TYPES.Config) config: AppConfig,
    @inject(CORE_TYPES.Logger) logger: Logger,
  ) {
    super({
      connection: redis,
      queueName: QUEUE_NAME,
      jobName: JOB_NAME,
      repeatKey: REPEAT_KEY,
      intervalMs: config.selfDestructCleanup.intervalMinutes * 60_000,
      loggerLabel: 'Self-destruct cleanup',
      logger,
    });
    this.messages = messages;
    this.pins = pins;
    this.mentions = mentions;
    this.getMediaAccess = getMediaAccess;
    this.logger = logger;
  }

  override async process(_job?: Job): Promise<{ scrubbed: number }> {
    let scrubbed = 0;

    for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
      const due = await this.messages.listExpired(new Date(), BATCH_SIZE);

      if (due.length === 0) {
        break;
      }

      for (const message of due) {
        // Pins and media are released before the scrub so a release failure
        // leaves the row for the next retry to finish.
        await this.pins.removeForMessage(message.chatId, message.id);
        await this.mentions.hideForMessage(message.chatId, message.id);

        const mediaId = message.media?.mediaId ?? null;

        if (mediaId !== null) {
          await this.getMediaAccess().releaseIfUnreferenced(mediaId);
        }

        if (await this.messages.scrubExpired(message.chatId, message.id, new Date())) {
          scrubbed += 1;
        }
      }
    }

    this.logger.info({ scrubbed }, 'Expired self-destructing message cleanup completed');

    return { scrubbed };
  }
}
