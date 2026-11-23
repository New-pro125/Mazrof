import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MessagesContainer } from '@/modules/messages/messages.container.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('channel repository operations', () => {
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

  it('creates a channel with an owner and preserves preferences on resubscribe', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const subscriber = await fixture.verifiedUser('Reader');
    const container = new MessagesContainer(app.container);
    const chats = container.get<ChatRepository>(MESSAGES_TYPES.ChatRepository);
    const members = container.get<ChatMemberRepository>(MESSAGES_TYPES.ChatMemberRepository);

    const chat = await chats.createChannel(
      {
        type: 'channel',
        title: 'News',
        directKey: null,
        createdBy: owner.id,
        description: 'Daily',
      },
      owner.id,
    );
    expect(chat).toMatchObject({ id: chat.id, visibility: 'public', description: 'Daily' });
    expect((await members.find(chat.id, owner.id))?.role).toBe('owner');

    const first = await members.addOrReactivateSubscriber(chat.id, subscriber.id);
    expect(first?.role).toBe('subscriber');
    expect(await members.addOrReactivateSubscriber(chat.id, subscriber.id)).toBeNull();

    await app.pool.query(
      `update chat_members
       set last_read_message_id = $3, muted_at = now(), self_destruct_preset = '7d'
       where chat_id = $1 and user_id = $2`,
      [chat.id, subscriber.id, '00000000-0000-7000-8000-000000000001'],
    );
    await members.softLeave(chat.id, subscriber.id, new Date());

    const reactivated = await members.addOrReactivateSubscriber(chat.id, subscriber.id);
    expect(reactivated).toMatchObject({
      role: 'subscriber',
      leftAt: null,
      lastReadMessageId: '00000000-0000-7000-8000-000000000001',
      selfDestructPreset: '7d',
    });
    expect(reactivated?.mutedAt).toBeInstanceOf(Date);
  });
});
