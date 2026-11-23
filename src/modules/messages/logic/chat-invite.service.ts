import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  GroupFullException,
  GroupInviteInvalidException,
  GroupInviteNotFoundException,
} from '@/core/errors/domain.error.js';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import type { ChatInviteTokenFactory } from '@/modules/messages/logic/chat-invite-token.factory.js';
import type { ChatInviteRecord } from '@/modules/messages/logic/entities/chat-invite-record.js';
import type { ChatView } from '@/modules/messages/logic/entities/chat-view.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatInviteRepository } from '@/modules/messages/logic/ports/chat-invite.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

export interface ChatInviteView {
  readonly tokenHint: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ChatInviteIssueResult {
  readonly invite: ChatInviteView;
  readonly token: string;
  readonly url: string;
  readonly rotated: boolean;
}

/** Owns the full invite lifecycle and the token-to-membership redemption path. */
@injectable()
export class ChatInviteService {
  constructor(
    @inject(MESSAGES_TYPES.ChatInviteTokenFactory)
    private readonly tokens: ChatInviteTokenFactory,
    @inject(MESSAGES_TYPES.ChatInviteRepository)
    private readonly invites: ChatInviteRepository,
    @inject(MESSAGES_TYPES.MessagingPolicy) private readonly policy: MessagingPolicy,
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
    @inject(MESSAGES_TYPES.ChatService) private readonly chatService: ChatService,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async get(viewerId: string, chatId: string): Promise<ChatInviteView> {
    await this.policy.requireManagedOwner(chatId, viewerId);
    const invite = await this.invites.findByChatId(chatId);

    if (!invite) {
      throw new GroupInviteNotFoundException();
    }

    return this.toView(invite);
  }

  async issue(viewerId: string, chatId: string): Promise<ChatInviteIssueResult> {
    const chat = await this.policy.requireManagedOwner(chatId, viewerId);
    const existing = await this.invites.findByChatId(chat.id);
    const generated = this.tokens.generate();
    const stored = await this.invites.upsert({
      chatId: chat.id,
      createdById: viewerId,
      tokenHash: generated.tokenHash,
      tokenHint: generated.tokenHint,
    });
    const origin = this.config.appOrigin.replace(/\/$/, '');

    return {
      invite: this.toView(stored),
      token: generated.token,
      url: `${origin}/invite/${generated.token}`,
      rotated: existing !== null,
    };
  }

  async revoke(viewerId: string, chatId: string): Promise<void> {
    const chat = await this.policy.requireManagedOwner(chatId, viewerId);
    await this.invites.delete(chat.id);
  }

  async redeem(userId: string, token: string): Promise<ChatView> {
    const invite = await this.invites.findByTokenHash(this.tokens.hash(token));

    if (!invite) {
      throw new GroupInviteInvalidException();
    }

    const chat = await this.chats.findById(invite.chatId);

    if (chat?.type !== 'group' && chat?.type !== 'channel') {
      throw new GroupInviteInvalidException();
    }

    const owner = (await this.members.listByChat(chat.id)).find(
      (member) => member.role === 'owner',
    );

    if (!owner) {
      throw new GroupInviteInvalidException();
    }

    await this.policy.assertPairUnblocked(owner.userId, userId);

    const existing = await this.members.find(chat.id, userId);

    if (existing && existing.leftAt === null) {
      return this.chatService.view(chat, userId);
    }

    const result = await this.members.addInvitee(
      chat.id,
      [userId],
      chat.type === 'channel' ? 'subscriber' : 'member',
      chat.type === 'channel' ? null : this.config.groups.maxMembers,
    );

    if (result.full) {
      throw new GroupFullException();
    }

    return this.chatService.view(chat, userId);
  }

  private toView(invite: ChatInviteRecord): ChatInviteView {
    return {
      tokenHint: invite.tokenHint,
      createdAt: invite.createdAt,
      updatedAt: invite.updatedAt,
    };
  }
}
