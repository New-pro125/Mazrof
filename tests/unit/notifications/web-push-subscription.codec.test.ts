import { describe, expect, it } from 'vitest';
import { DomainException } from '@/core/errors/domain.error.js';
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';

const subscription = {
  endpoint: 'https://push.example.com/subscription/1234',
  p256dh: 'p256dh-value',
  auth: 'auth-value',
} as const;

describe('WebPushSubscriptionCodec', () => {
  const codec = new WebPushSubscriptionCodec();

  it('round-trips a subscription and emits a versioned opaque string', () => {
    const encoded = codec.encodeSubscription(subscription);

    expect(encoded.startsWith('webpush:v1:')).toBe(true);
    expect(encoded).not.toContain(subscription.endpoint);
    expect(codec.decode(encoded)).toEqual({
      endpoint: subscription.endpoint,
      keys: { p256dh: subscription.p256dh, auth: subscription.auth },
    });
  });

  it('rejects an unknown version', () => {
    expect(() => codec.decode('webpush:v2:abc')).toThrow(DomainException);
  });

  it('rejects a malformed payload', () => {
    const malformed = `webpush:v1:${Buffer.from('{}', 'utf8').toString('base64url')}`;

    expect(() => codec.decode(malformed)).toThrow(DomainException);
  });

  it('rejects a malformed base64url segment', () => {
    expect(() => codec.decode('webpush:v1:**not-base64url**')).toThrow(DomainException);
  });
});
