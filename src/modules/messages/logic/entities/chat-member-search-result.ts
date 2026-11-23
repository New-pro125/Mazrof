import type { ChatMemberRole } from '@/modules/messages/logic/entities/chat-member-record.js';

/** An active membership hydrated with the public name fields used by member search. */
export class ChatMemberSearchResult {
  constructor(
    readonly userId: string,
    readonly username: string | null,
    readonly displayName: string,
    readonly avatarKey: string | null,
    readonly role: ChatMemberRole,
    readonly joinedAt: Date,
  ) {}
}
