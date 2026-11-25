import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import type { NotificationProvider } from '@/core/config/notification.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UnsupportedHandleException } from '@/modules/notifications/data/notification-errors.js';
import type {
  WebPushSubscriptionCodec,
  WebPushSubscriptionInput,
} from '@/modules/notifications/data/web-push-subscription.codec.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type { WebPushSubscription } from '@/modules/notifications/logic/entities/web-push-subscription.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

export type ReadHandle =
  | { kind: 'web'; subscription: WebPushSubscription }
  | { kind: 'opaque'; handle: string };

/** The narrow boundary between stored handle formats and the configured provider. */
@injectable()
export class TargetHandleAdapter {
  constructor(
    @inject(NOTIFICATION_TYPES.WebPushSubscriptionCodec)
    private readonly codec: WebPushSubscriptionCodec,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig | undefined = undefined,
  ) {}

  get provider(): NotificationProvider {
    return this.config?.notifications.provider ?? 'webpush';
  }

  encodeSubscription(subscription: WebPushSubscriptionInput): string {
    return this.codec.encodeSubscription(subscription);
  }

  assertSupported(platform: NotificationTargetRecord['platform']): void {
    if (platform !== 'web' && this.provider === 'webpush') {
      throw new UnsupportedHandleException(platform);
    }
  }

  read(platform: NotificationTargetRecord['platform'], handle: string): ReadHandle {
    this.assertSupported(platform);

    return platform === 'web'
      ? { kind: 'web', subscription: this.codec.decode(handle) }
      : { kind: 'opaque', handle };
  }
}
