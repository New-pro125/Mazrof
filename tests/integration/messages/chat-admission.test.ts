import { Container } from 'inversify';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UniqueConstraintException } from '@/core/errors/repository.error.js';
import { ChatService } from '@/modules/messages/logic/chat.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MessagesContainer } from '@/modules/messages/messages.container.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

type AdmissionHelper = {
  addMembersWithCap: (input: {
    chatId: string;
    userIds: readonly string[];
    role: string;
    maxMembers: number | null;
    forceRole: boolean;
    errorContext: string;
  }) => Promise<{ added: unknown[]; full: boolean }>;
};

describe('Chat direct admission (M4)', () => {
  function setup(chats: Record<string, unknown>, members: Record<string, unknown>) {
    const users = {
      findSummaries: vi.fn(async (ids: readonly string[]) =>
        ids.map((id) => ({
          id,
          username: null,
          displayName: 'Participant',
          avatarKey: null,
        })),
      ),
    };
    const policy = { assertPairUnblocked: vi.fn(async () => undefined) };
    const e2eeDevices = { hasAnyDevice: vi.fn(async () => true) };
    const messages = { countUnreadByChats: vi.fn(async () => new Map()) };

    return new ChatService(
      chats as never,
      members as never,
      messages as never,
      policy as never,
      users as never,
      e2eeDevices as never,
    );
  }

  it('creates the chat and both memberships through one transactional repository call', async () => {
    const winner = { id: 'chat1', type: 'direct', title: null };
    const chats = {
      create: vi.fn(),
      createWithMembers: vi.fn(async () => winner),
      findDirectByKey: vi.fn(async () => null),
    };
    const members = { add: vi.fn(), listByChat: vi.fn(async () => []) };
    const service = setup(chats, members);

    const result = await service.openDirect('user1', 'user2');

    expect(chats.createWithMembers).toHaveBeenCalledWith(
      { type: 'direct', title: null, directKey: 'user1:user2', createdBy: 'user1' },
      ['user1', 'user2'],
    );
    expect(chats.create).not.toHaveBeenCalled();
    expect(members.add).not.toHaveBeenCalled();
    expect(result.created).toBe(true);
    expect(result.view).toMatchObject({ id: 'chat1', type: 'direct', title: null });
  });

  it('returns the winning chat after a unique race without writing memberships separately', async () => {
    const winner = { id: 'chat1', type: 'direct', title: null };
    const chats = {
      create: vi.fn(),
      createWithMembers: vi.fn(() => {
        throw new UniqueConstraintException('chats_direct_key_unique');
      }),
      findDirectByKey: vi.fn(async () => winner),
    };
    const members = { add: vi.fn(), listByChat: vi.fn(async () => []) };
    const service = setup(chats, members);

    const result = await service.openDirect('user1', 'user2');

    expect(result.created).toBe(false);
    expect(result.view).toMatchObject({ id: 'chat1', type: 'direct', title: null });
    expect(members.add).not.toHaveBeenCalled();
  });
});

describe('Chat member admission (M3)', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let chats: ChatRepository;
  let members: ChatMemberRepository;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
    const container = new MessagesContainer(new Container({ parent: app.container }));
    chats = container.get<ChatRepository>(MESSAGES_TYPES.ChatRepository);
    members = container.get<ChatMemberRepository>(MESSAGES_TYPES.ChatMemberRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('routes addMany and addInvitee through the same transactional helper', async () => {
    const owner = await auth.createUser();
    const first = await auth.createUser();
    const second = await auth.createUser();
    const chat = await chats.create({
      type: 'group',
      title: 'Team',
      directKey: null,
      createdBy: owner.id,
    });
    await members.add(chat.id, owner.id, 'owner');

    const helper = vi.spyOn(members as unknown as AdmissionHelper, 'addMembersWithCap');

    await members.addMany(chat.id, [first.id], 3);
    expect(helper).toHaveBeenCalledWith({
      chatId: chat.id,
      userIds: [first.id.toLowerCase()],
      role: 'member',
      maxMembers: 3,
      forceRole: false,
      errorContext: 'group members',
    });

    await members.addInvitee(chat.id, [second.id], 'member', null);
    expect(helper).toHaveBeenLastCalledWith({
      chatId: chat.id,
      userIds: [second.id.toLowerCase()],
      role: 'member',
      maxMembers: null,
      forceRole: true,
      errorContext: 'invitee',
    });
  });

  it('reports a full group without partially adding the requested members', async () => {
    const config = app.container.get<AppConfig>(CORE_TYPES.Config);
    const originalMax = config.groups.maxMembers;
    (config.groups as { maxMembers: number }).maxMembers = 2;

    try {
      const owner = await auth.createUser();
      const first = await auth.createUser();
      const second = await auth.createUser();
      const third = await auth.createUser();
      const chat = await chats.createGroup(
        { type: 'group', title: 'Team', directKey: null, createdBy: owner.id },
        owner.id,
        [first.id],
      );

      const result = await members.addMany(chat.id, [second.id, third.id], 2);

      expect(result).toEqual({ added: [], full: true });
      expect((await members.listByChat(chat.id)).map((member) => member.userId).sort()).toEqual(
        [first.id, owner.id].sort(),
      );
    } finally {
      (config.groups as { maxMembers: number }).maxMembers = originalMax;
    }
  });
});
