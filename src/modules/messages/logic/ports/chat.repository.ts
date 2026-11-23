import type {
  ChatRecord,
  ChatType,
  GroupVisibility,
} from '@/modules/messages/logic/entities/chat-record.js';

/** Input accepted when creating a chat. */
export interface CreateChatInput {
  type: ChatType;
  title: string | null;
  directKey: string | null;
  createdBy: string | null;
  description?: string | null;
}

export interface ChatRepository {
  create(input: CreateChatInput): Promise<ChatRecord>;

  /**
   * Creates a chat and all initial memberships in one transaction, so a
   * partial chat can never be observed if a member insert fails.
   */
  createWithMembers(input: CreateChatInput, memberIds: readonly string[]): Promise<ChatRecord>;

  /** Creates a group and its owner/member rows in one transaction. */
  createGroup(
    input: CreateChatInput,
    ownerId: string,
    memberIds: readonly string[],
  ): Promise<ChatRecord>;

  /** Creates a channel and its owner membership in one transaction. */
  createChannel(input: CreateChatInput, ownerId: string): Promise<ChatRecord>;

  findById(id: string): Promise<ChatRecord | null>;

  /** Updates group visibility and returns the refreshed row. */
  setVisibility(chatId: string, visibility: GroupVisibility): Promise<ChatRecord>;

  /** Looks up the single direct chat for a deterministic pair key. */
  findDirectByKey(directKey: string): Promise<ChatRecord | null>;

  /**
   * Active chats the user belongs to, most recently updated first.
   * Left memberships are excluded.
   */
  listByUser(userId: string): Promise<ChatRecord[]>;

  /** Deletes a chat and, by cascade, its members and messages. */
  delete(id: string): Promise<boolean>;
}
