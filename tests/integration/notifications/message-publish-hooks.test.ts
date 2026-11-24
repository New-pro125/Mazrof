import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { messages } from '@/core/database/schema/index.js';
import type { NotificationEvent } from '@/core/notifications/notification-event.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from '../messages/messaging-api.fixture.js';

describe('message notification publishing hooks', () => {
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

  it('never fails a stored message when the publisher throws', async () => {
    const sender = await fixture.verifiedUser('PublishSender');
    const recipient = await fixture.verifiedUser('PublishRecipient');
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);

    app.container.rebind<NotificationPublisher>(CORE_TYPES.NotificationPublisher).toConstantValue({
      publish: () => Promise.reject(new Error('publisher down')),
    });

    const response = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(sender.headers)
      .send({ body: 'hello' });

    expect(response.status).toBe(201);
    expect(response.body.data.body).toBe('hello');

    const stored = await app.db
      .select()
      .from(messages)
      .where(eq(messages.id, response.body.data.id as string));
    expect(stored).toHaveLength(1);
  });

  it('publishes created, reply, and mention events with IDs only', async () => {
    const alice = await fixture.verifiedUser('PublishAlice');
    const bob = await fixture.verifiedUser('PublishBob');
    await fixture.setUsername(bob, 'publishbob');
    const chatId = await fixture.openDirectChat(bob.id, alice.headers);
    const events: NotificationEvent[] = [];

    app.container.rebind<NotificationPublisher>(CORE_TYPES.NotificationPublisher).toConstantValue({
      publish: (event) => {
        events.push(event);

        return Promise.resolve();
      },
    });

    const parent = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(alice.headers)
      .send({ body: 'parent' });
    expect(parent.status).toBe(201);
    events.length = 0;

    const response = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(alice.headers)
      .send({ body: '@publishbob hello', replyToMessageId: parent.body.data.id as string });

    expect(response.status).toBe(201);
    const messageId = response.body.data.id as string;
    const parentId = parent.body.data.id as string;

    expect(events.map((event) => event.type)).toEqual([
      'message_created',
      'message_reply',
      'mention_created',
    ]);
    expect(events[0]).toMatchObject({
      type: 'message_created',
      chatId,
      messageId,
      senderId: alice.id,
    });
    expect(events[1]).toMatchObject({
      type: 'message_reply',
      chatId,
      messageId,
      senderId: alice.id,
      replyToMessageId: parentId,
    });
    expect(events[2]).toMatchObject({
      type: 'mention_created',
      chatId,
      messageId,
      senderId: alice.id,
      mentionedUserIds: [bob.id],
    });

    for (const event of events) {
      expect(JSON.stringify(event)).not.toContain('@publishbob hello');
      expect(JSON.stringify(event)).not.toContain('parent');
    }
  });
});
