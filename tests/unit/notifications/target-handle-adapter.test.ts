import { describe, expect, it } from 'vitest';
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';

const subscription = {
  endpoint: 'https://push.test/1',
  p256dh: 'cDI1NmRoLXZhbHVl',
  auth: 'YXV0aC12YWx1ZQ',
} as const;

describe('TargetHandleAdapter (N1)', () => {
  const codec = new WebPushSubscriptionCodec();
  const adapter = new TargetHandleAdapter(codec);

  it('reads a web handle as a subscription', () => {
    expect(adapter.read('web', codec.encodeSubscription(subscription))).toEqual({
      kind: 'web',
      subscription: {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
    });
  });

  it('refuses to interpret an opaque handle as a web subscription', () => {
    expect(() => adapter.read('ios', 'device-token')).toThrow(/UNSUPPORTED_HANDLE/);
  });
});
