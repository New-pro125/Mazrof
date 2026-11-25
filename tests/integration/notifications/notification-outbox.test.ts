import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { notificationOutbox } from '@/core/database/schema/index.js';
import { PostgresNotificationOutboxRepository } from '@/modules/notifications/data/postgres-notification-outbox.repository.js';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from '../messages/messaging-api.fixture.js';

type OutboxPayload = {
  messageId?: string;
  type?: string;
  [key: string]: unknown;
};

describe('notification outbox', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;

  beforeEach(async () => {
    app = await TestApp.create();
    await app.clearDatabase();
    fixture = new MessagingApiFixture(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('writes one message_created row per non-sender target with an ID-only payload', async () => {
    const sender = await fixture.verifiedUser('OutboxSender');
    const recipient = await fixture.verifiedUser('OutboxRecipient');
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);

    for (const user of [sender, recipient]) {
      const created = await app.request
        .post('/api/notifications/targets')
        .set(user.headers)
        .send({
          platform: 'web',
          subscription: {
            endpoint: `https://push.example.com/outbox-${user.id.slice(-4)}`,
            p256dh: 'cDI1NmRoLXZhbHVl',
            auth: 'YXV0aC12YWx1ZQ',
          },
        });
      expect(created.status).toBe(201);
    }

    const response = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(sender.headers)
      .send({ body: 'secret body must not be persisted' });
    expect(response.status).toBe(201);

    const rows = (await app.db.select().from(notificationOutbox)).filter(
      (row) => (row.payload as OutboxPayload).messageId === response.body.data.id,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: 'message_created',
      userId: recipient.id,
      status: expect.stringMatching(/^(pending|sent)$/),
      attempts: 0,
    });

    for (const row of rows) {
      for (const forbidden of ['body', 'preview', 'key', 'ciphertext']) {
        expect(row.payload).not.toHaveProperty(forbidden);
      }
    }
  });

  it('writes reply and mention rows for a mentioned recipient', async () => {
    const sender = await fixture.verifiedUser('OutboxReplySender');
    const recipient = await fixture.verifiedUser('OutboxReplyRecipient');
    await fixture.setUsername(recipient, 'outboxbob');
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);

    const created = await app.request
      .post('/api/notifications/targets')
      .set(recipient.headers)
      .send({ platform: 'android', handle: 'outbox-reply-handle-0001' });
    expect(created.status).toBe(201);

    const parent = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(sender.headers)
      .send({ body: 'parent' });
    expect(parent.status).toBe(201);

    const response = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(sender.headers)
      .send({ body: '@outboxbob hello', replyToMessageId: parent.body.data.id as string });
    expect(response.status).toBe(201);

    const rows = (await app.db.select().from(notificationOutbox)).filter(
      (row) => (row.payload as OutboxPayload).messageId === response.body.data.id,
    );
    expect(rows.map((row) => row.type).sort()).toEqual([
      'mention_created',
      'message_created',
      'message_reply',
    ]);
    expect(rows.every((row) => row.userId === recipient.id)).toBe(true);

    const mention = rows.find((row) => row.type === 'mention_created');
    expect(mention?.payload).toMatchObject({ mentionedUserId: recipient.id });
    for (const row of rows) {
      for (const forbidden of ['body', 'preview', 'key', 'ciphertext']) {
        expect(row.payload).not.toHaveProperty(forbidden);
      }
    }
  });

  it('skips fan-out when the recipient has muted the chat', async () => {
    const sender = await fixture.verifiedUser('OutboxMuteSender');
    const recipient = await fixture.verifiedUser('OutboxMuteRecipient');
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);

    const created = await app.request
      .post('/api/notifications/targets')
      .set(recipient.headers)
      .send({ platform: 'ios', handle: 'outbox-muted-handle-01' });
    expect(created.status).toBe(201);

    const muted = await app.request
      .patch(`/api/chats/${chatId}/mute`)
      .set(recipient.headers)
      .send({ preset: 'forever' });
    expect(muted.status).toBe(200);

    const response = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(sender.headers)
      .send({ body: 'muted recipient' });
    expect(response.status).toBe(201);

    const rows = (await app.db.select().from(notificationOutbox)).filter(
      (row) => (row.payload as OutboxPayload).messageId === response.body.data.id,
    );
    expect(rows).toEqual([]);
  });

  it('deduplicates rows with the same event, user, and type and maps status transitions', async () => {
    const sender = await fixture.verifiedUser('OutboxDedupeSender');
    const recipient = await fixture.verifiedUser('OutboxDedupeRecipient');
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);

    const created = await app.request
      .post('/api/notifications/targets')
      .set(recipient.headers)
      .send({
        platform: 'web',
        subscription: {
          endpoint: 'https://push.example.com/outbox-dedupe-1',
          p256dh: 'cDI1NmRoLXZhbHVl',
          auth: 'YXV0aC12YWx1ZQ',
        },
      });
    expect(created.status).toBe(201);

    const repository = new PostgresNotificationOutboxRepository(app.db);
    const eventId = await repository.nextEventId();
    expect(() => z.uuid({ version: 'v7' }).parse(eventId)).not.toThrow();

    const row = {
      eventId,
      targetId: created.body.data.id as string,
      userId: recipient.id,
      type: 'message_created' as const,
      payload: {
        chatId,
        messageId: eventId,
        senderId: sender.id,
        occurredAt: new Date().toISOString(),
      },
    };

    expect(await repository.createMany([row])).toHaveLength(1);
    expect(await repository.createMany([row])).toHaveLength(0);
    expect(
      await app.db.select().from(notificationOutbox).where(eq(notificationOutbox.eventId, eventId)),
    ).toHaveLength(1);

    const [outboxRow] = await app.db
      .select()
      .from(notificationOutbox)
      .where(eq(notificationOutbox.eventId, eventId));
    expect(outboxRow).toBeDefined();
    if (!outboxRow) {
      throw new Error('Outbox row was not created');
    }

    await repository.markFailed(
      outboxRow.id,
      2,
      new Date(Date.now() + 60_000),
      'provider down',
      new Date(),
    );
    expect(await repository.findById(outboxRow.id)).toMatchObject({
      status: 'failed',
      attempts: 2,
      lastError: 'provider down',
    });
    expect((await repository.findPending(10)).some((item) => item.id === outboxRow.id)).toBe(false);

    await app.db
      .update(notificationOutbox)
      .set({ status: 'pending', nextAttemptAt: new Date(Date.now() + 60_000) })
      .where(eq(notificationOutbox.id, outboxRow.id));
    expect((await repository.findPending(10)).some((item) => item.id === outboxRow.id)).toBe(false);

    await app.db
      .update(notificationOutbox)
      .set({ nextAttemptAt: new Date(Date.now() - 1000) })
      .where(eq(notificationOutbox.id, outboxRow.id));
    expect((await repository.findPending(10)).some((item) => item.id === outboxRow.id)).toBe(true);

    await repository.markSent(outboxRow.id, new Date());
    expect(await repository.findById(outboxRow.id)).toMatchObject({ status: 'sent', attempts: 2 });
  });

  it('drains a seeded pending backlog during startup', async () => {
    const sender = await fixture.verifiedUser('OutboxDrainSender');
    const recipient = await fixture.verifiedUser('OutboxDrainRecipient');
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);
    const created = await app.request
      .post('/api/notifications/targets')
      .set(recipient.headers)
      .send({
        platform: 'web',
        subscription: {
          endpoint: 'https://push.example.com/outbox-drain-01',
          p256dh: 'cDI1NmRoLXZhbHVl',
          auth: 'YXV0aC12YWx1ZQ',
        },
      });
    expect(created.status).toBe(201);

    const seedRepository = new PostgresNotificationOutboxRepository(app.db);
    const eventId = await seedRepository.nextEventId();
    const [seeded] = await seedRepository.createMany([
      {
        eventId,
        targetId: created.body.data.id as string,
        userId: recipient.id,
        type: 'message_created',
        payload: {
          chatId,
          messageId: eventId,
          senderId: sender.id,
          occurredAt: new Date().toISOString(),
        },
      },
    ]);
    expect(seeded).toBeDefined();
    if (!seeded) {
      throw new Error('Outbox row was not seeded');
    }

    await app.close();
    app = await TestApp.create();
    const repository = new PostgresNotificationOutboxRepository(app.db);

    for (let attempt = 0; attempt < 40; attempt += 1) {
      const row = await repository.findById(seeded.id);
      if (row?.status === 'sent') {
        expect(row.status).toBe('sent');
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    throw new Error('Seeded outbox row was not drained during startup');
  });
});
