import type { z } from 'zod';
import { StoredHandleInvalidException } from '@/modules/notifications/data/notification-errors.js';
import type { WebPushSubscription } from '@/modules/notifications/logic/entities/web-push-subscription.js';
import { webPushSubscriptionSchema } from '@/modules/notifications/web/dto/notification.schemas.js';

export type WebPushSubscriptionInput = z.infer<typeof webPushSubscriptionSchema>;

const BASE64URL = /^[A-Za-z0-9_-]+$/;

/** Converts validated web subscriptions to and from an opaque versioned handle. */
export class WebPushSubscriptionCodec {
  encodeSubscription(subscription: WebPushSubscriptionInput): string {
    const canonical = JSON.stringify({
      endpoint: subscription.endpoint,
      p256dh: subscription.p256dh,
      auth: subscription.auth,
    });

    return `webpush:v1:${Buffer.from(canonical, 'utf8').toString('base64url')}`;
  }

  decode(handle: string): WebPushSubscription {
    const parts = handle.split(':');

    if (parts.length !== 3 || parts[0] !== 'webpush' || parts[1] !== 'v1') {
      throw new StoredHandleInvalidException(new Error('Unknown Web Push handle version'));
    }

    const encoded = parts[2] ?? '';

    if (!BASE64URL.test(encoded)) {
      throw new StoredHandleInvalidException(new Error('Web Push handle is not base64url'));
    }

    try {
      const parsed: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
      const record = webPushSubscriptionSchema.parse({
        endpoint: (parsed as { endpoint?: unknown } | null)?.endpoint,
        p256dh: (parsed as { p256dh?: unknown } | null)?.p256dh,
        auth: (parsed as { auth?: unknown } | null)?.auth,
      });

      return {
        endpoint: record.endpoint,
        keys: { p256dh: record.p256dh, auth: record.auth },
      };
    } catch (error) {
      throw new StoredHandleInvalidException(error);
    }
  }
}
