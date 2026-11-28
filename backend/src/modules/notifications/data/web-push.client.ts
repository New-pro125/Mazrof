import { inject, injectable } from 'inversify';
import * as webpush from 'web-push';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { WebPushSubscription } from '@/modules/notifications/logic/entities/web-push-subscription.js';

export interface WebPushSendOptions {
  readonly TTL: number;
  readonly topic: string;
}

/** Owns the process-global `web-push` client and its VAPID configuration. */
@injectable()
export class WebPushClient {
  constructor(@inject(CORE_TYPES.Config) config: AppConfig) {
    const { vapidSubject, vapidPublicKey, vapidPrivateKey } = config.notifications;

    if (!(vapidSubject && vapidPublicKey && vapidPrivateKey)) {
      throw new Error('Web Push sender requires VAPID configuration');
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  async sendNotification(
    subscription: WebPushSubscription,
    payload: string,
    options: WebPushSendOptions,
  ): Promise<void> {
    await webpush.sendNotification(subscription, payload, options);
  }

  statusCodeOf(error: unknown): number | undefined {
    return error instanceof webpush.WebPushError ? error.statusCode : undefined;
  }
}
