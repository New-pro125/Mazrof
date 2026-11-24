import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type { WebPushSubscription } from '@/modules/notifications/logic/entities/web-push-subscription.js';

class WebPushSubscriptionCodecException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(cause: unknown) {
    super('Stored Web Push subscription is invalid', { cause });
  }
}

/** Converts validated web subscriptions to and from an opaque versioned handle. */
export class WebPushSubscriptionCodec {
  encode(subscription: WebPushSubscription): string {
    const canonical = JSON.stringify({
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    });

    return `webpush:v1:${Buffer.from(canonical, 'utf8').toString('base64url')}`;
  }

  decode(handle: string): WebPushSubscription {
    const parts = handle.split(':');

    if (parts.length !== 3 || parts[0] !== 'webpush' || parts[1] !== 'v1') {
      throw new WebPushSubscriptionCodecException(new Error('Unknown Web Push handle version'));
    }

    try {
      const parsed: unknown = JSON.parse(
        Buffer.from(parts[2] ?? '', 'base64url').toString('utf8'),
      );

      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Web Push payload is not an object');
      }

      const record = parsed as Record<string, unknown>;

      if (
        typeof record['endpoint'] !== 'string' ||
        typeof record['p256dh'] !== 'string' ||
        typeof record['auth'] !== 'string'
      ) {
        throw new Error('Web Push payload is missing required fields');
      }

      return {
        endpoint: record['endpoint'],
        keys: { p256dh: record['p256dh'], auth: record['auth'] },
      };
    } catch (error) {
      if (error instanceof WebPushSubscriptionCodecException) {
        throw error;
      }
      throw new WebPushSubscriptionCodecException(error);
    }
  }
}
