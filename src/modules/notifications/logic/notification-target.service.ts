import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import type { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

class TargetLimitException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_LIMIT_EXCEEDED;

  constructor() {
    super('Notification target limit reached');
  }
}

class TargetNotFoundException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_NOT_FOUND;

  constructor() {
    super('Notification target not found');
  }
}

type CreateTargetInput =
  | {
      platform: 'web';
      subscription: {
        endpoint: string;
        p256dh: string;
        auth: string;
      };
      label?: string | undefined;
    }
  | {
      platform: 'ios' | 'android' | 'custom';
      handle: string;
      label?: string | undefined;
    };

@injectable()
export class NotificationTargetService {
  constructor(
    @inject(NOTIFICATION_TYPES.NotificationTargetRepository)
    private readonly repository: NotificationTargetRepository,
    @inject(NOTIFICATION_TYPES.NotificationTargetCipher)
    private readonly cipher: NotificationTargetCipher,
    @inject(NOTIFICATION_TYPES.WebPushSubscriptionCodec)
    private readonly codec: WebPushSubscriptionCodec,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async create(userId: string, input: CreateTargetInput): Promise<NotificationTargetRecord> {
    const sealed =
      input.platform === 'web'
        ? this.cipher.encrypt(
            this.codec.encode({
              endpoint: input.subscription.endpoint,
              keys: {
                p256dh: input.subscription.p256dh,
                auth: input.subscription.auth,
              },
            }),
            input.subscription.endpoint,
          )
        : this.cipher.encrypt(input.handle);

    const created = await this.repository.createWithinLimit(
      userId,
      this.config.notifications.maxTargetsPerUser,
      {
        userId,
        platform: input.platform,
        handleCiphertext: sealed.ciphertext,
        handleIv: sealed.iv,
        handleAuthTag: sealed.authTag,
        handleHash: sealed.hash,
        handleHint: sealed.hint,
        label: input.label ?? null,
      },
    );

    if (created === null) {
      throw new TargetLimitException();
    }

    return created;
  }

  list(userId: string): Promise<NotificationTargetRecord[]> {
    return this.repository.listActive(userId);
  }

  async revoke(userId: string, id: string): Promise<void> {
    const revoked = await this.repository.revoke(userId, id, new Date());

    if (!revoked) {
      throw new TargetNotFoundException();
    }
  }
}
