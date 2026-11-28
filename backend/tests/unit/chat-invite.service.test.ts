import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import {
  GroupFullException,
  GroupInviteInvalidException,
  UserBlockedException,
} from '@/core/errors/domain.error.js';
import { ForbiddenException } from '@/core/errors/http.error.js';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import { ChatInviteService } from '@/modules/messages/logic/chat-invite.service.js';
import type { ChatInviteTokenFactory } from '@/modules/messages/logic/chat-invite-token.factory.js';
import {
  ChatInviteRecord,
  type GeneratedChatInviteToken,
} from '@/modules/messages/logic/entities/chat-invite-record.js';
import { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatInviteRepository } from '@/modules/messages/logic/ports/chat-invite.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';

const CHAT_ID = '00000000-0000-7000-8000-000000000010';
const OWNER = '00000000-0000-7000-8000-000000000001';
const GUEST = '00000000-0000-7000-8000-000000000002';

function chat(type: 'group' | 'channel' = 'group'): ChatRecord {
  return new ChatRecord(
    CHAT_ID,
    type,
    type === 'group' ? 'Team' : 'News',
    null,
    OWNER,
    new Date('2026-11-21T00:00:00.000Z'),
    new Date('2026-11-21T00:00:00.000Z'),
    'private',
    type === 'channel' ? 'Daily' : null,
  );
}

function record(tokenHash: string, tokenHint = 'abcd'): ChatInviteRecord {
  return new ChatInviteRecord(
    CHAT_ID,
    tokenHash,
    tokenHint,
    OWNER,
    new Date('2026-11-21T00:00:00.000Z'),
    new Date('2026-11-21T00:00:00.000Z'),
  );
}

function setup() {
  const tokens = {
    generate: vi.fn<() => GeneratedChatInviteToken>(),
    hash: vi.fn((token: string) => `hash:${token}`),
  };
  const invites = {
    findByChatId: vi.fn(),
    findByTokenHash: vi.fn(),
    upsert: vi.fn(),
    delete: vi.fn(),
  };
  const policy = {
    requireManagedOwner: vi.fn(async () => chat()),
    assertPairUnblocked: vi.fn(),
  };
  const chats = { findById: vi.fn(async () => chat()) };
  const members = {
    find: vi.fn(),
    listByChat: vi.fn(async () => [{ userId: OWNER, role: 'owner' }]),
    addInvitee: vi.fn(async () => ({ added: [{ role: 'member' }], full: false })),
  };
  const chatService = { view: vi.fn(async () => ({ id: CHAT_ID, visibility: 'private' })) };
  const config = { appOrigin: 'https://app.example/', groups: { maxMembers: 3 } } as AppConfig;

  const service = new ChatInviteService(
    tokens as unknown as ChatInviteTokenFactory,
    invites as unknown as ChatInviteRepository,
    policy as unknown as MessagingPolicy,
    chats as unknown as ChatRepository,
    members as unknown as ChatMemberRepository,
    chatService as unknown as ChatService,
    config,
  );

  return { service, tokens, invites, policy, chats, members, chatService };
}

describe('ChatInviteService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('manages invites for both groups and channels through the managed-owner check', async () => {
    const { service, policy, invites, tokens } = setup();
    tokens.generate.mockReturnValue({
      token: 'token',
      tokenHash: 'hash:token',
      tokenHint: 'oken',
    });
    invites.upsert.mockImplementation(async (input) => record(input.tokenHash, input.tokenHint));

    for (const type of ['group', 'channel'] as const) {
      invites.findByChatId
        .mockResolvedValueOnce(record('hash:current', 'oken'))
        .mockResolvedValueOnce(null);
      policy.requireManagedOwner.mockResolvedValue(chat(type));
      await expect(service.get(OWNER, CHAT_ID)).resolves.toMatchObject({ tokenHint: 'oken' });
      await expect(service.issue(OWNER, CHAT_ID)).resolves.toMatchObject({ rotated: false });
      await expect(service.revoke(OWNER, CHAT_ID)).resolves.toBeUndefined();
      expect(policy.requireManagedOwner).toHaveBeenCalledWith(CHAT_ID, OWNER);
    }
  });

  it('issues the first token once and rotates later tokens', async () => {
    const { service, tokens, invites } = setup();
    tokens.generate
      .mockReturnValueOnce({
        token: 'first-token',
        tokenHash: 'hash:first-token',
        tokenHint: 'st-0',
      })
      .mockReturnValueOnce({
        token: 'second-token',
        tokenHash: 'hash:second-token',
        tokenHint: 'ken',
      });
    invites.findByChatId
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(record('hash:first-token'));
    invites.upsert.mockImplementation(async (input) => record(input.tokenHash, input.tokenHint));

    const first = await service.issue(OWNER, CHAT_ID);
    expect(first.rotated).toBe(false);
    expect(first.token).toBe('first-token');
    expect(first.url).toBe('https://app.example/invite/first-token');
    expect(first.invite.tokenHint).toBe('st-0');

    const second = await service.issue(OWNER, CHAT_ID);
    expect(second.rotated).toBe(true);
    expect(second.token).toBe('second-token');
    expect(invites.upsert).toHaveBeenCalledTimes(2);
  });

  it('reads metadata only and reports a missing invite', async () => {
    const { service, invites } = setup();
    invites.findByChatId.mockResolvedValueOnce(record('hash:current')).mockResolvedValueOnce(null);

    await expect(service.get(OWNER, CHAT_ID)).resolves.toEqual({
      tokenHint: 'abcd',
      createdAt: new Date('2026-11-21T00:00:00.000Z'),
      updatedAt: new Date('2026-11-21T00:00:00.000Z'),
    });
    await expect(service.get(OWNER, CHAT_ID)).rejects.toMatchObject({
      code: 'GROUP_INVITE_NOT_FOUND',
    });
  });

  it('revokes idempotently and refuses non-owners', async () => {
    const { service, invites, policy } = setup();
    invites.delete.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await expect(service.revoke(OWNER, CHAT_ID)).resolves.toBeUndefined();
    await expect(service.revoke(OWNER, CHAT_ID)).resolves.toBeUndefined();

    policy.requireManagedOwner.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.revoke(GUEST, CHAT_ID)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects unknown, revoked, rotated, and non-group invite tokens', async () => {
    const { service, invites, chats } = setup();
    invites.findByTokenHash.mockResolvedValueOnce(null).mockResolvedValueOnce(record('hash:old'));

    await expect(service.redeem(GUEST, 'unknown')).rejects.toMatchObject({
      code: 'GROUP_INVITE_INVALID',
    });

    chats.findById.mockResolvedValueOnce({ ...chat(), type: 'direct' });
    await expect(service.redeem(GUEST, 'old')).rejects.toMatchObject({
      code: 'GROUP_INVITE_INVALID',
    });
  });

  it('treats active members as a no-op and reactivates left members as members', async () => {
    const { service, invites, members, chatService } = setup();
    invites.findByTokenHash.mockResolvedValue(record('hash:current'));
    members.find.mockResolvedValueOnce({ userId: GUEST, role: 'member', leftAt: null });
    members.addInvitee.mockResolvedValueOnce({ added: [{ role: 'member' }], full: false });

    await expect(service.redeem(GUEST, 'current')).resolves.toEqual({
      id: CHAT_ID,
      visibility: 'private',
    });
    expect(members.addInvitee).not.toHaveBeenCalled();
    expect(chatService.view).toHaveBeenCalledWith(expect.objectContaining({ id: CHAT_ID }), GUEST);

    members.find.mockResolvedValueOnce({ userId: GUEST, role: 'admin', leftAt: new Date() });
    await service.redeem(GUEST, 'current');
    expect(members.addInvitee).toHaveBeenCalledWith(CHAT_ID, [GUEST], 'member', 3);
  });

  it('redeems channel invites as uncapped subscribers', async () => {
    const { service, invites, chats, members } = setup();
    invites.findByTokenHash.mockResolvedValue(record('hash:current'));
    chats.findById.mockResolvedValueOnce(chat('channel'));
    members.find.mockResolvedValueOnce(null);

    await expect(service.redeem(GUEST, 'current')).resolves.toEqual({
      id: CHAT_ID,
      visibility: 'private',
    });
    expect(members.addInvitee).toHaveBeenCalledWith(CHAT_ID, [GUEST], 'subscriber', null);
  });

  it('applies owner block checks and the member cap', async () => {
    const { service, invites, policy, members } = setup();
    invites.findByTokenHash.mockResolvedValue(record('hash:current'));
    members.find.mockResolvedValue(null);

    policy.assertPairUnblocked.mockRejectedValueOnce(new UserBlockedException());
    await expect(service.redeem(GUEST, 'current')).rejects.toBeInstanceOf(UserBlockedException);
    expect(members.addInvitee).not.toHaveBeenCalled();

    members.addInvitee.mockResolvedValueOnce({ added: [], full: true });
    await expect(service.redeem(GUEST, 'current')).rejects.toBeInstanceOf(GroupFullException);
  });

  it('reports a missing owner as an invalid invite', async () => {
    const { service, invites, members } = setup();
    invites.findByTokenHash.mockResolvedValue(record('hash:current'));
    members.listByChat.mockResolvedValue([]);

    await expect(service.redeem(GUEST, 'current')).rejects.toBeInstanceOf(
      GroupInviteInvalidException,
    );
  });
});
