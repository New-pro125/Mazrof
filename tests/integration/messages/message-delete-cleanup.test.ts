import { Container } from 'inversify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageRecord } from '@/modules/messages/logic/entities/message-record.js';
import { MessageService } from '@/modules/messages/logic/message.service.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import type { MessageRepository } from '@/modules/messages/logic/ports/message.repository.js';
import type { MessageMentionRepository } from '@/modules/messages/logic/ports/message-mention.repository.js';
import type { MessagePinRepository } from '@/modules/messages/logic/ports/message-pin.repository.js';
import { MessagesContainer } from '@/modules/messages/messages.container.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

const record = new MessageRecord(
  'msg1',
  'chat1',
  'sender1',
  'media',
  null,
  null,
  null,
  null,
  null,
  null,
  new Date('2026-11-25T10:00:00Z'),
  null,
  null,
  null,
  null,
  null,
  {
    mediaId: 'media1',
    kind: 'image',
    caption: null,
    durationMs: null,
    width: null,
    height: null,
  },
);

describe('MessageService transactional delete (M5)', () => {
  it('uses one repository cleanup call and releases external media after commit', async () => {
    const messages = {
      findById: vi.fn(async () => record),
      softDeleteWithCleanup: vi.fn(async () => record),
      markDeleted: vi.fn(),
    };
    const mentions = { sync: vi.fn(), hideForMessage: vi.fn() };
    const pins = { removeForMessage: vi.fn() };
    const mediaAccess = { releaseIfUnreferenced: vi.fn(async () => undefined) };
    const chats = { findById: vi.fn(async () => ({ id: 'chat1', type: 'direct' })) };
    const policy = { requireMember: vi.fn(async () => undefined) };
    const permissions = { assertCanModifyMessage: vi.fn(async () => undefined) };
    const coordinator = {
      sendText: vi.fn(),
      sendMedia: vi.fn(),
      syncMentions: vi.fn(),
      finish: vi.fn(),
      assertNotSecret: vi.fn(async () => undefined),
      assertSecret: vi.fn(async () => undefined),
      expiryFor: vi.fn(async () => null),
    };
    const service = new MessageService(
      coordinator as never,
      chats as never,
      { find: vi.fn() } as never,
      {} as never,
      {} as never,
      mediaAccess as never,
      {} as never,
      permissions as never,
      messages as never,
      policy as never,
    );

    await service.remove('sender1', 'chat1', 'msg1');

    expect(messages.softDeleteWithCleanup).toHaveBeenCalledWith(
      'chat1',
      'msg1',
      'sender1',
      expect.any(Date),
    );
    expect(messages.markDeleted).not.toHaveBeenCalled();
    expect(mentions.hideForMessage).not.toHaveBeenCalled();
    expect(pins.removeForMessage).not.toHaveBeenCalled();
    expect(mediaAccess.releaseIfUnreferenced).toHaveBeenCalledWith('media1');
  });
});

describe('PostgresMessageRepository softDeleteWithCleanup (M5)', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let messages: MessageRepository;
  let members: ChatMemberRepository;
  let mentions: MessageMentionRepository;
  let pins: MessagePinRepository;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
    const container = new MessagesContainer(new Container({ parent: app.container }));
    messages = container.get<MessageRepository>(MESSAGES_TYPES.MessageRepository);
    members = container.get<ChatMemberRepository>(MESSAGES_TYPES.ChatMemberRepository);
    mentions = container.get<MessageMentionRepository>(MESSAGES_TYPES.MessageMentionRepository);
    pins = container.get<MessagePinRepository>(MESSAGES_TYPES.MessagePinRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('soft deletes the message with its mention and pin metadata in one transaction', async () => {
    const sender = await auth.createUser();
    const recipient = await auth.createUser();
    const chat = await app.pool.query<{ id: string }>(
      `INSERT INTO chats (type, title, direct_key, created_by)
       VALUES ('direct', NULL, $1, $2) RETURNING id`,
      [`${sender.id}:${recipient.id}`, sender.id],
    );
    const chatId = chat.rows[0]?.id;

    if (!chatId) {
      throw new Error('Could not seed chat');
    }

    await members.add(chatId, sender.id);
    await members.add(chatId, recipient.id);
    const message = await messages.create({ chatId, senderId: sender.id, body: 'delete me' });
    await mentions.sync(chatId, message.id, [recipient.id], new Date());
    await pins.pin(chatId, recipient.id, message.id, new Date(Date.now() + 3_600_000));

    const deleted = await (
      messages as MessageRepository & {
        softDeleteWithCleanup: (
          chatId: string,
          messageId: string,
          userId: string,
          deletedAt: Date,
        ) => Promise<MessageRecord>;
      }
    ).softDeleteWithCleanup(chatId, message.id, sender.id, new Date());

    expect(deleted.deletedAt).toBeInstanceOf(Date);

    const mentionCount = await app.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM message_mentions WHERE message_id = $1`,
      [message.id],
    );
    const pinCount = await app.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM message_pins WHERE message_id = $1`,
      [message.id],
    );
    const row = await app.pool.query<{ body: string | null; deleted_at: Date | null }>(
      `SELECT body, deleted_at FROM messages WHERE chat_id = $1 AND id = $2`,
      [chatId, message.id],
    );

    expect(mentionCount.rows[0]?.count).toBe(0);
    expect(pinCount.rows[0]?.count).toBe(0);
    expect(row.rows[0]?.deleted_at).not.toBeNull();
  });
});
