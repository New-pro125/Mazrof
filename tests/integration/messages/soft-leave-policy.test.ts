import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MessagesContainer } from '@/modules/messages/messages.container.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

describe('Soft-leave membership policy', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let chatRepository: ChatRepository;
  let members: ChatMemberRepository;
  let policy: MessagingPolicy;
  let chats: ChatService;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);

    const container = new MessagesContainer(app.container);
    chatRepository = container.get(MESSAGES_TYPES.ChatRepository);
    members = container.get(MESSAGES_TYPES.ChatMemberRepository);
    policy = container.get(MESSAGES_TYPES.MessagingPolicy);
    chats = container.get(MESSAGES_TYPES.ChatService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('hides a left group from chat lists and rejects membership checks', async () => {
    const owner = await auth.createUser();
    const guest = await auth.createUser();
    const chat = await chatRepository.createGroup(
      { type: 'group', title: 'Team', directKey: null, createdBy: owner.id },
      owner.id,
      [guest.id],
    );
    const chatId = chat.id;

    await members.softLeave(chatId, guest.id, new Date());

    await expect(policy.requireMember(chatId, guest.id)).rejects.toThrow(
      'You are not a member of this chat',
    );
    expect((await chats.listForUser(guest.id)).map((chat) => chat.id)).not.toContain(chatId);
    expect((await chats.listForUser(owner.id)).map((chat) => chat.id)).toContain(chatId);
  });
});
