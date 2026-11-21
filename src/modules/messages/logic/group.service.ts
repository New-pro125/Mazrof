import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  GroupFullException,
  OwnerCannotLeaveException,
  OwnerRoleImmutableException,
  UserBlockedException,
} from '@/core/errors/domain.error.js';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@/core/errors/http.error.js';
import type { UserBlockReader } from '@/core/privacy/user-block.reader.js';
import type { UserSummaryReader } from '@/core/users/user-summary.reader.js';
import type { UsernameReader } from '@/core/users/username.reader.js';
import type { ChatService } from '@/modules/messages/logic/chat.service.js';
import type {
  ChatMemberRecord,
  ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
import type { ChatRecord } from '@/modules/messages/logic/entities/chat-record.js';
import type { ChatView } from '@/modules/messages/logic/entities/chat-view.js';
import { GroupMemberView } from '@/modules/messages/logic/entities/group-member-view.js';
import {
  GROUP_MEMBER_UUID_PATTERN,
  GROUP_USERNAME_PATTERN,
} from '@/modules/messages/logic/group-member-ref.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/** Owns group creation, membership, and owner-only lifecycle rules. */
@injectable()
export class GroupService {
  constructor(
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
    @inject(MESSAGES_TYPES.ChatService) private readonly chatService: ChatService,
    @inject(MESSAGES_TYPES.MessagingPolicy) private readonly policy: MessagingPolicy,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
    @inject(CORE_TYPES.UsernameReader) private readonly usernames: UsernameReader,
    @inject(CORE_TYPES.UserSummaryReader) private readonly users: UserSummaryReader,
    @inject(CORE_TYPES.UserBlockReader) private readonly blocks: UserBlockReader,
  ) {}

  async createGroup(
    ownerId: string,
    title: string,
    references: readonly string[],
  ): Promise<ChatView> {
    const owner = ownerId.toLowerCase();
    const memberIds = await this.resolve(owner, references);

    if (memberIds.length + 1 > this.config.groups.maxMembers) {
      throw new GroupFullException();
    }

    const chat = await this.chats.createGroup(
      { type: 'group', title, directKey: null, createdBy: owner },
      owner,
      memberIds,
    );

    return this.chatService.view(chat, owner);
  }

  async listMembers(viewerId: string, chatId: string): Promise<GroupMemberView[]> {
    await this.requireGroup(chatId);
    await this.policy.requireMember(chatId, viewerId);

    return this.toMemberViews(await this.members.listByChat(chatId));
  }

  async addMembers(
    ownerId: string,
    chatId: string,
    references: readonly string[],
  ): Promise<GroupMemberView[]> {
    await this.requireGroup(chatId);
    await this.requireOwner(chatId, ownerId);

    const memberIds = await this.resolve(ownerId, references);
    const result = await this.members.addMany(chatId, memberIds, this.config.groups.maxMembers);

    if (result.full) {
      throw new GroupFullException();
    }

    return this.listMembers(ownerId, chatId);
  }

  async removeMember(ownerId: string, chatId: string, userId: string): Promise<void> {
    await this.requireGroup(chatId);
    await this.requireOwner(chatId, ownerId);

    const target = await this.members.find(chatId, userId);

    if (!target) {
      throw new NotFoundException('Group member not found');
    }

    if (target.role === 'owner') {
      throw new OwnerCannotLeaveException('The group owner cannot be removed');
    }

    if (target.leftAt !== null) {
      throw new NotFoundException('Group member not found');
    }

    await this.members.softLeave(chatId, userId, new Date());
  }

  async promoteAdmin(ownerId: string, chatId: string, userId: string): Promise<GroupMemberView> {
    return this.changeRole(ownerId, chatId, userId, 'admin');
  }

  async demoteAdmin(ownerId: string, chatId: string, userId: string): Promise<GroupMemberView> {
    return this.changeRole(ownerId, chatId, userId, 'member');
  }

  async leave(chatId: string, userId: string): Promise<void> {
    await this.requireGroup(chatId);

    const membership = await this.members.find(chatId, userId);

    if (!membership || membership.leftAt !== null) {
      throw new NotFoundException('Group membership not found');
    }

    if (membership.role === 'owner') {
      throw new OwnerCannotLeaveException();
    }

    await this.members.softLeave(chatId, userId, new Date());
  }

  async deleteGroup(ownerId: string, chatId: string): Promise<void> {
    await this.requireGroup(chatId);
    await this.requireOwner(chatId, ownerId);
    await this.chats.delete(chatId);
  }

  private async changeRole(
    ownerId: string,
    chatId: string,
    userId: string,
    role: Exclude<ChatMemberRole, 'owner'>,
  ): Promise<GroupMemberView> {
    await this.requireGroup(chatId);
    await this.requireOwner(chatId, ownerId);

    const target = await this.members.find(chatId, userId);

    if (!target || target.leftAt !== null) {
      throw new NotFoundException('Group member not found');
    }

    if (target.role === 'owner') {
      throw new OwnerRoleImmutableException();
    }

    const updated =
      target.role === role ? target : await this.members.setRole(chatId, userId, role);

    if (!updated) {
      throw new NotFoundException('Group member not found');
    }

    return this.toMemberView(updated);
  }

  private async toMemberView(membership: ChatMemberRecord): Promise<GroupMemberView> {
    const [view] = await this.toMemberViews([membership]);

    if (!view) {
      throw new NotFoundException('Group member not found');
    }

    return view;
  }

  private async requireGroup(chatId: string): Promise<ChatRecord> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type !== 'group') {
      throw new NotFoundException('Group not found');
    }

    return chat;
  }

  private async requireOwner(chatId: string, userId: string): Promise<void> {
    const membership = await this.members.find(chatId, userId);

    if (!membership || membership.leftAt !== null || membership.role !== 'owner') {
      throw new ForbiddenException('Only the group owner may perform this action');
    }
  }

  private async resolve(ownerId: string, references: readonly string[]): Promise<string[]> {
    const owner = ownerId.toLowerCase();
    const invalid: string[] = [];
    const uuids: string[] = [];
    const names: { original: string; normalized: string }[] = [];

    for (const reference of references) {
      const value = reference.trim();
      const normalized = value.replace(/^@/, '').toLowerCase();

      if (GROUP_MEMBER_UUID_PATTERN.test(value)) {
        uuids.push(value.toLowerCase());
      } else if (GROUP_USERNAME_PATTERN.test(normalized)) {
        names.push({ original: reference, normalized });
      } else {
        invalid.push(reference);
      }
    }

    const candidateUuids = uuids.filter((id) => id !== owner);
    const summaries =
      candidateUuids.length === 0 ? [] : await this.users.findSummaries(candidateUuids);
    const knownIds = new Set(summaries.map((summary) => summary.id));

    for (const id of candidateUuids) {
      if (!knownIds.has(id)) {
        invalid.push(id);
      }
    }

    const resolvedNames = await Promise.all(
      names.map((candidate) => this.usernames.findByUsername(candidate.normalized)),
    );

    resolvedNames.forEach((id, index) => {
      if (id === null) {
        invalid.push(names[index]?.original ?? '');
      }
    });

    if (invalid.length > 0) {
      throw new BadRequestException('Invalid group members', {
        details: { invalidMembers: invalid },
      });
    }

    const ids = [
      ...new Set([...candidateUuids, ...resolvedNames.filter((id): id is string => id !== null)]),
    ]
      .map((id) => id.toLowerCase())
      .filter((id) => id !== owner);

    const blocked = await Promise.all(ids.map((id) => this.blocks.isBlockedBetween(owner, id)));

    if (blocked.some(Boolean)) {
      throw new UserBlockedException();
    }

    return ids;
  }

  private async toMemberViews(
    memberships: readonly ChatMemberRecord[],
  ): Promise<GroupMemberView[]> {
    const summaries = await this.users.findSummaries(memberships.map((member) => member.userId));
    const byId = new Map(summaries.map((summary) => [summary.id, summary]));

    return memberships.flatMap((membership) => {
      const summary = byId.get(membership.userId);

      return summary === undefined
        ? []
        : [
            new GroupMemberView(
              membership.userId,
              summary.username,
              summary.displayName,
              summary.avatarKey,
              membership.role,
              membership.joinedAt,
            ),
          ];
    });
  }
}
