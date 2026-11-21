import type { ChatMemberRole } from '@/modules/messages/logic/entities/chat-member-record.js';

/** Public representation of an active group membership. */
export class GroupMemberView {
  constructor(
    readonly userId: string,
    readonly username: string | null,
    readonly displayName: string,
    readonly avatarKey: string | null,
    readonly role: ChatMemberRole,
    readonly joinedAt: Date,
  ) {}
}
