import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UserBlockedException } from '@/core/errors/domain.error.js';
import { NotFoundException } from '@/core/errors/http.error.js';
import { ChannelService } from '@/modules/messages/logic/channel.service.js';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';

const CHAT_ID = '00000000-0000-7000-8000-000000000010';
const OWNER = '00000000-0000-7000-8000-000000000001';
const READER = '00000000-0000-7000-8000-000000000002';

function chat(
  type: 'channel' | 'group' = 'channel',
  visibility: 'public' | 'private' = type === 'channel' ? 'public' : 'private',
): ChatRecord {
  return new ChatRecord(
    CHAT_ID,
    type,
    'News',
    null,
    OWNER,
    new Date('2026-11-22T00:00:00.000Z'),
    new Date('2026-11-22T00:00:00.000Z'),
    visibility,
    type === 'channel' ? 'Daily' : null,
  );
}

function setup() {
  const chats = { createChannel: vi.fn(async () => chat()), findById: vi.fn(async () => chat()) };
  const members = {
    addOrReactivateSubscriber: vi.fn(
      async (): Promise<{ role: 'subscriber' } | null> => ({ role: 'subscriber' }),
    ),
  };
  const policy = {
    requireChannel: vi.fn(async () => chat()),
    assertChannelJoinable: vi.fn(async () => undefined),
    assertChannelUnblocked: vi.fn(),
  };
  const chatService = { view: vi.fn(async () => ({ id: CHAT_ID, type: 'channel' })) };

  const service = new ChannelService(
    chats as unknown as ChatRepository,
    members as unknown as ChatMemberRepository,
    policy as unknown as MessagingPolicy,
    chatService as unknown as ChatService,
  );

  return { service, chats, members, policy, chatService };
}

describe('ChannelService', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('creates a public channel with its description and owner', async () => {
    const { service, chats, chatService } = setup();

    await expect(service.createChannel(OWNER, 'News', 'Daily')).resolves.toMatchObject({
      id: CHAT_ID,
    });
    expect(chats.createChannel).toHaveBeenCalledWith(
      {
        type: 'channel',
        title: 'News',
        directKey: null,
        createdBy: OWNER,
        description: 'Daily',
      },
      OWNER,
    );
    expect(chatService.view).toHaveBeenCalledWith(expect.anything(), OWNER);
  });

  it('reports first subscription, idempotent active subscription, and reactivation', async () => {
    const { service, members } = setup();
    members.addOrReactivateSubscriber
      .mockResolvedValueOnce({ role: 'subscriber' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ role: 'subscriber' });

    await expect(service.subscribe(READER, CHAT_ID)).resolves.toMatchObject({ created: true });
    await expect(service.subscribe(READER, CHAT_ID)).resolves.toMatchObject({ created: false });
    await expect(service.subscribe(READER, CHAT_ID)).resolves.toMatchObject({ created: true });
  });

  it('checks the channel and owner block before subscribing', async () => {
    const { service, policy } = setup();
    policy.assertChannelUnblocked.mockRejectedValueOnce(new UserBlockedException());

    await expect(service.subscribe(READER, CHAT_ID)).rejects.toBeInstanceOf(UserBlockedException);
    expect(policy.requireChannel).toHaveBeenCalledWith(CHAT_ID);
    expect(policy.assertChannelUnblocked).toHaveBeenCalledWith(expect.any(ChatRecord), READER);
  });

  it('rejects non-channel chat ids', async () => {
    const { service, policy } = setup();
    policy.requireChannel.mockRejectedValueOnce(new NotFoundException('Channel not found'));

    await expect(service.subscribe(READER, CHAT_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('checks joinability before block status and membership mutation', async () => {
    const { service, policy } = setup();
    const calls: string[] = [];
    policy.requireChannel.mockImplementationOnce(() => {
      calls.push('requireChannel');
      return Promise.resolve(chat());
    });
    policy.assertChannelJoinable.mockImplementationOnce(() => {
      calls.push('assertChannelJoinable');
      return Promise.resolve(undefined);
    });
    policy.assertChannelUnblocked.mockImplementationOnce(() => {
      calls.push('assertChannelUnblocked');
      return Promise.resolve(undefined);
    });

    await expect(service.subscribe(READER, CHAT_ID)).resolves.toMatchObject({ created: true });
    expect(calls).toEqual(['requireChannel', 'assertChannelJoinable', 'assertChannelUnblocked']);
  });

  it('keeps open subscription on public channels', async () => {
    const { service, members, policy } = setup();
    const publicChat = chat('channel', 'public');
    policy.requireChannel.mockResolvedValueOnce(publicChat);

    await expect(service.subscribe(READER, CHAT_ID)).resolves.toMatchObject({ created: true });
    expect(policy.assertChannelJoinable).toHaveBeenCalledWith(publicChat, READER);
    expect(members.addOrReactivateSubscriber).toHaveBeenCalledWith(CHAT_ID, READER.toLowerCase());
  });

  it('hides private channels from non-members without adding them', async () => {
    const { service, members, policy } = setup();
    const privateChat = chat('channel', 'private');
    policy.requireChannel.mockResolvedValueOnce(privateChat);
    policy.assertChannelJoinable.mockRejectedValueOnce(new NotFoundException('Channel not found'));

    await expect(service.subscribe(READER, CHAT_ID)).rejects.toBeInstanceOf(NotFoundException);
    expect(members.addOrReactivateSubscriber).not.toHaveBeenCalled();
  });

  it('treats an active private subscriber as an idempotent no-op', async () => {
    const { service, members, policy } = setup();
    const privateChat = chat('channel', 'private');
    policy.requireChannel.mockResolvedValueOnce(privateChat);
    members.addOrReactivateSubscriber.mockResolvedValueOnce(null);

    await expect(service.subscribe(READER, CHAT_ID)).resolves.toMatchObject({ created: false });
    expect(policy.assertChannelJoinable).toHaveBeenCalledWith(privateChat, READER);
  });

  it('rejects soft-left subscribers from private channels', async () => {
    const { service, policy } = setup();
    policy.requireChannel.mockResolvedValueOnce(chat('channel', 'private'));
    policy.assertChannelJoinable.mockRejectedValueOnce(new NotFoundException('Channel not found'));

    await expect(service.subscribe(READER, CHAT_ID)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
