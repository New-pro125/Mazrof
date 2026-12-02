import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as webpush from 'web-push';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from '../messages/messaging-api.fixture.js';

describe('notification target API', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    fixture = new MessagingApiFixture(app);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    fixture.auth.emails.clear();
  });

  it('requires auth and verified email, then creates, lists, and revokes a target', async () => {
    const user = await fixture.verifiedUser('NotifyTarget');

    expect((await app.request.post('/api/notifications/targets')).status).toBe(401);

    const unverified = await fixture.unverifiedUser('NotifyUnverified');
    expect(
      (await app.request.post('/api/notifications/targets').set(unverified.headers)).status,
    ).toBe(403);

    const created = await app.request
      .post('/api/notifications/targets')
      .set(user.headers)
      .send({
        platform: 'web',
        subscription: {
          endpoint: 'https://push.example.com/endpoint',
          p256dh: 'cDI1NmRoLXZhbHVl',
          auth: 'YXV0aC12YWx1ZQ',
        },
        label: 'laptop',
      });
    expect(created.status).toBe(201);
    expect(created.body.success).toBe(true);
    expect(created.body.data).not.toHaveProperty('handle');
    expect(created.body.data.handleHint).toBe('oint');

    const duplicate = await app.request
      .post('/api/notifications/targets')
      .set(user.headers)
      .send({
        platform: 'web',
        subscription: {
          endpoint: 'https://push.example.com/endpoint',
          p256dh: 'cDI1NmRoLXZhbHVl',
          auth: 'YXV0aC12YWx1ZQ',
        },
      });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');

    const targetId = created.body.data.id as string;
    const listed = await app.request.get('/api/notifications/targets').set(user.headers);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].id).toBe(targetId);

    const revoked = await app.request
      .delete(`/api/notifications/targets/${targetId}`)
      .set(user.headers);
    expect(revoked.status).toBe(204);
    expect(revoked.text).toBe('');

    const after = await app.request.get('/api/notifications/targets').set(user.headers);
    expect(after.body.data).toHaveLength(0);
  });

  it('rejects malformed handle and platform input', async () => {
    const user = await fixture.verifiedUser('NotifyValidation');
    const response = await app.request
      .post('/api/notifications/targets')
      .set(user.headers)
      .send({ platform: 'carrier-pigeon', handle: '' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a malformed Web Push subscription', async () => {
    const user = await fixture.verifiedUser('NotifyWebValidation');
    const response = await app.request
      .post('/api/notifications/targets')
      .set(user.headers)
      .send({
        platform: 'web',
        subscription: { endpoint: 'http://push.example.com', p256dh: '', auth: '' },
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 instead of revealing another user’s target', async () => {
    const owner = await fixture.verifiedUser('NotifyOwner');
    const other = await fixture.verifiedUser('NotifyOther');
    const created = await app.request
      .post('/api/notifications/targets')
      .set(owner.headers)
      .send({ platform: 'ios', handle: 'private-handle-99' });
    const targetId = created.body.data.id as string;

    const response = await app.request
      .delete(`/api/notifications/targets/${targetId}`)
      .set(other.headers);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOTIFICATION_TARGET_NOT_FOUND');
  });

  it('enforces the configured active-target limit', async () => {
    const user = await fixture.verifiedUser('NotifyLimit');
    const config = app.container.get<AppConfig>(CORE_TYPES.Config);
    const originalLimit = config.notifications.maxTargetsPerUser;

    Object.defineProperty(config.notifications, 'maxTargetsPerUser', {
      value: 1,
      configurable: true,
    });

    try {
      const first = await app.request
        .post('/api/notifications/targets')
        .set(user.headers)
        .send({
          platform: 'web',
          subscription: {
            endpoint: 'https://push.example.com/first-0001',
            p256dh: 'cDI1NmRoLXZhbHVl',
            auth: 'YXV0aC12YWx1ZQ',
          },
        });
      expect(first.status).toBe(201);

      const second = await app.request
        .post('/api/notifications/targets')
        .set(user.headers)
        .send({
          platform: 'web',
          subscription: {
            endpoint: 'https://push.example.com/second-002',
            p256dh: 'cDI1NmRoLXZhbHVl',
            auth: 'YXV0aC12YWx1ZQ',
          },
        });
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe('NOTIFICATION_TARGET_LIMIT_EXCEEDED');
    } finally {
      Object.defineProperty(config.notifications, 'maxTargetsPerUser', {
        value: originalLimit,
        configurable: true,
      });
    }
  });

  it('rejects an opaque handle when the webpush provider is selected', async () => {
    const keys = webpush.generateVAPIDKeys();
    const names = [
      'NOTIFICATION_PROVIDER',
      'NOTIFICATION_VAPID_SUBJECT',
      'NOTIFICATION_VAPID_PUBLIC_KEY',
      'NOTIFICATION_VAPID_PRIVATE_KEY',
    ] as const;
    const original = new Map(names.map((name) => [name, process.env[name]]));
    let webpushApp: TestApp | undefined;

    try {
      process.env.NOTIFICATION_PROVIDER = 'webpush';
      process.env.NOTIFICATION_VAPID_SUBJECT = 'mailto:ops@example.test';
      process.env.NOTIFICATION_VAPID_PUBLIC_KEY = keys.publicKey;
      process.env.NOTIFICATION_VAPID_PRIVATE_KEY = keys.privateKey;
      webpushApp = await TestApp.create();
      const webpushFixture = new MessagingApiFixture(webpushApp);
      const user = await webpushFixture.verifiedUser('NotifyWebpushOpaque');

      const response = await webpushApp.request
        .post('/api/notifications/targets')
        .set(user.headers)
        .send({ platform: 'ios', handle: 'device-token' });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('UNSUPPORTED_HANDLE');
    } finally {
      await webpushApp?.close();
      for (const name of names) {
        const value = original.get(name);
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
    }
  });

  it('exposes authenticated capability metadata without secrets', async () => {
    const user = await fixture.verifiedUser('NotifyCapability');
    const config = app.container.get<AppConfig>(CORE_TYPES.Config);

    expect((await app.request.get('/api/notifications/capabilities')).status).toBe(401);

    const unverified = await fixture.unverifiedUser('NotifyCapabilityUnverified');
    expect(
      (await app.request.get('/api/notifications/capabilities').set(unverified.headers)).status,
    ).toBe(403);

    const response = await app.request.get('/api/notifications/capabilities').set(user.headers);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toEqual({
      enabled: true,
      provider: config.notifications.provider,
      webPush:
        config.notifications.provider === 'webpush' && config.notifications.vapidPublicKey
          ? { vapidPublicKey: config.notifications.vapidPublicKey }
          : null,
    });
    expect(JSON.stringify(response.body.data)).not.toContain(
      config.notifications.vapidPrivateKey ?? '__no_private_key__',
    );
    expect(response.body.data).not.toHaveProperty('vapidSubject');
    expect(response.body.data).not.toHaveProperty('vapidPrivateKey');
    expect(response.body.data).not.toHaveProperty('encryptionKey');
  });

  it('does not expose notification routes when notifications are disabled', async () => {
    process.env.NOTIFICATIONS_ENABLED = 'false';
    let disabledApp: TestApp | undefined;

    try {
      disabledApp = await TestApp.create();
      const targetResponse = await disabledApp.request.get('/api/notifications/targets');
      expect(targetResponse.status).toBe(404);

      const capabilityResponse = await disabledApp.request.get('/api/notifications/capabilities');
      expect(capabilityResponse.status).toBe(404);
    } finally {
      await disabledApp?.close();
      delete process.env.NOTIFICATIONS_ENABLED;
    }
  });
});
