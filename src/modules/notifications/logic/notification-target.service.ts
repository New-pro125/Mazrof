import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  TargetLimitException,
  TargetNotFoundException,
} from '@/modules/notifications/data/notification-errors.js';
import type { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
import type { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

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
    @inject(NOTIFICATION_TYPES.TargetHandleAdapter)
    private readonly handles: TargetHandleAdapter,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async create(userId: string, input: CreateTargetInput): Promise<NotificationTargetRecord> {
    this.handles.assertSupported(input.platform);

    const sealed =
      input.platform === 'web'
        ? this.cipher.encrypt(
            this.handles.encodeSubscription(input.subscription),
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
