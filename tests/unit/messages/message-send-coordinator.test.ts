import { describe, expect, it, vi } from 'vitest';
import { E2eeNotAllowedException } from '@/core/errors/domain.error.js';
import { MessageRecord } from '@/modules/messages/logic/entities/message-record.js';
import { MessageSendCoordinator } from '@/modules/messages/logic/message-send-coordinator.js';

const created = new MessageRecord(
  'msg1',
  'chat1',
  'user1',
  'text',
  'hello',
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
);

function setup(chatType: 'direct' | 'secret' = 'direct') {
  const messages = {
    create: vi.fn(async () => created),
    findById: vi.fn(async (): Promise<MessageRecord | null> => created),
  };
  const chats = { findById: vi.fn(async () => ({ id: 'chat1', type: chatType })) };
  const policy = {
    requireMember: vi.fn(async () => undefined),
    assertChatUnblocked: vi.fn(async () => undefined),
  };
  const permissions = { assertCanPost: vi.fn(async () => undefined) };
  const members = { find: vi.fn(async () => null) };
  const drafts = { clearOnSend: vi.fn(async () => undefined) };
  const mentions = { sync: vi.fn(async () => ['user2']) };
  const notifications = { publish: vi.fn(async () => undefined) };
  const logger = { warn: vi.fn() };
  const timer = { expiryFor: vi.fn((): Date | null => null) };
  const coordinator = new MessageSendCoordinator(
    messages as never,
    chats as never,
    policy as never,
    permissions as never,
    members as never,
    drafts as never,
    mentions as never,
    notifications as never,
    logger as never,
    timer as never,
  );

  return {
    coordinator,
    messages,
    chats,
    policy,
    permissions,
    members,
    drafts,
    mentions,
    notifications,
    logger,
    timer,
  };
}

describe('MessageSendCoordinator (M2)', () => {
  it('runs the shared guards in the original order before creating a text message', async () => {
    const { coordinator, messages, chats, policy, permissions, members } = setup();

    await coordinator.sendText('user1', 'chat1', { body: 'hello' });

    expect(chats.findById).toHaveBeenCalledWith('chat1');
    expect(policy.requireMember).toHaveBeenCalledWith('chat1', 'user1');
    expect(permissions.assertCanPost).toHaveBeenCalledWith('chat1', 'user1', null);
    expect(policy.assertChatUnblocked).toHaveBeenCalledWith('chat1', 'user1');
    expect(members.find).toHaveBeenCalledWith('chat1', 'user1');

    const order = [
      chats.findById.mock.invocationCallOrder[0],
      policy.requireMember.mock.invocationCallOrder[0],
      permissions.assertCanPost.mock.invocationCallOrder[0],
      policy.assertChatUnblocked.mock.invocationCallOrder[0],
      messages.create.mock.invocationCallOrder[0],
    ];
    expect(order).toEqual([...order].sort((a, b) => (a ?? 0) - (b ?? 0)));
    expect(messages.create).toHaveBeenCalledWith(
      expect.objectContaining({
        chatId: 'chat1',
        senderId: 'user1',
        body: 'hello',
        type: 'text',
        replyToMessageId: null,
        expiresAt: null,
      }),
    );
  });

  it('validates a reply target in the same chat and publishes reply and mention events', async () => {
    const { coordinator, messages, notifications } = setup();
    messages.create.mockResolvedValueOnce(
      new MessageRecord(
        'msg1',
        'chat1',
        'user1',
        'text',
        'hello',
        'parent1',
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
      ),
    );

    await coordinator.sendText('user1', 'chat1', {
      body: 'hello',
      replyToMessageId: 'parent1',
    });

    expect(messages.findById).toHaveBeenCalledWith('chat1', 'parent1');
    expect(messages.create).toHaveBeenCalledWith(
      expect.objectContaining({ replyToMessageId: 'parent1' }),
    );
    expect(notifications.publish).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'message_created', messageId: 'msg1' }),
    );
    expect(notifications.publish).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'message_reply', replyToMessageId: 'parent1' }),
    );
    expect(notifications.publish).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'mention_created', mentionedUserIds: ['user2'] }),
    );
  });

  it('rejects a foreign reply target before creating the message', async () => {
    const { coordinator, messages } = setup();
    messages.findById.mockResolvedValueOnce(null);

    await expect(
      coordinator.sendText('user1', 'chat1', { body: 'hello', replyToMessageId: 'foreign' }),
    ).rejects.toThrow('Reply target must belong to this chat');
    expect(messages.create).not.toHaveBeenCalled();
  });

  it('rejects plaintext sends in secret chats before media lookup or creation', async () => {
    const { coordinator, messages } = setup('secret');

    await expect(coordinator.sendText('user1', 'chat1', { body: 'hello' })).rejects.toBeInstanceOf(
      E2eeNotAllowedException,
    );
    expect(messages.create).not.toHaveBeenCalled();
  });

  it('lets payload builders reuse the prepared guards and finish step', async () => {
    const { coordinator, messages, drafts, mentions, notifications } = setup();
    const build = vi.fn(async (prepared: { chatId: string; senderId: string }) => ({
      chatId: prepared.chatId,
      senderId: prepared.senderId,
      body: null,
      type: 'media' as const,
      media: {
        mediaId: 'media1',
        kind: 'image' as const,
        caption: null,
        durationMs: null,
        width: null,
        height: null,
      },
      replyToMessageId: 'parent1',
      expiresAt: null,
    }));

    await coordinator.sendMedia('user1', 'chat1', 'parent1', build);

    expect(build).toHaveBeenCalledWith(
      expect.objectContaining({ chatId: 'chat1', senderId: 'user1', replyToMessageId: 'parent1' }),
    );
    expect(messages.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'media',
        media: expect.objectContaining({ mediaId: 'media1' }),
      }),
    );
    expect(mentions.sync).toHaveBeenCalledTimes(1);
    expect(notifications.publish).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'message_created', messageId: 'msg1' }),
    );
    expect(drafts.clearOnSend).toHaveBeenCalledWith('chat1', 'user1');
  });

  it('keeps finish side effects best effort so a stored message is returned', async () => {
    const { coordinator, mentions, notifications, drafts, logger } = setup();
    mentions.sync.mockRejectedValueOnce(new Error('mentions down'));
    notifications.publish.mockRejectedValueOnce(new Error('notifications down'));
    drafts.clearOnSend.mockRejectedValueOnce(new Error('drafts down'));

    await expect(coordinator.sendText('user1', 'chat1', { body: 'hello' })).resolves.toBe(created);

    expect(logger.warn).toHaveBeenCalledTimes(3);
  });

  it('uses the injected timer for the membership self-destruct preset', async () => {
    const { coordinator, members, messages, timer } = setup();
    const expiresAt = new Date('2026-11-26T10:00:00.000Z');
    members.find.mockResolvedValueOnce({ selfDestructPreset: '24h' } as never);
    timer.expiryFor.mockReturnValueOnce(expiresAt);

    await coordinator.sendText('user1', 'chat1', { body: 'hello' });

    expect(timer.expiryFor).toHaveBeenCalledWith('24h');
    expect(messages.create).toHaveBeenCalledWith(expect.objectContaining({ expiresAt }));
  });
});
