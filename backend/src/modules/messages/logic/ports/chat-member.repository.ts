import type {
  ChatMemberRecord,
  ChatMemberRole,
} from '@/modules/messages/logic/entities/chat-member-record.js';
import type { ChatMemberSearchResult } from '@/modules/messages/logic/entities/chat-member-search-result.js';
import type { SelfDestructPreset } from '@/modules/messages/logic/entities/self-destruct-preset.js';

export interface ChatMemberRepository {
  add(chatId: string, userId: string, role?: ChatMemberRole): Promise<ChatMemberRecord>;

  find(chatId: string, userId: string): Promise<ChatMemberRecord | null>;

  /**
   * Changes the role of an active membership only. Returns null when no active
   * membership exists. No other membership field is modified.
   */
  setRole(chatId: string, userId: string, role: ChatMemberRole): Promise<ChatMemberRecord | null>;

  /**
   * Inserts a subscriber or reactivates a left row with role forced to
   * `subscriber`, preserving read/mute/timer fields. Returns null when the
   * membership is already active.
   */
  addOrReactivateSubscriber(chatId: string, userId: string): Promise<ChatMemberRecord | null>;

  /** Active members of a chat, oldest membership first. Left members are excluded. */
  listByChat(chatId: string): Promise<ChatMemberRecord[]>;

  /**
   * Active members whose username or display name contains `needle` as a
   * case-insensitive literal substring, oldest membership first. `limit` is
   * applied in the database so the result never grows with the chat's size.
   */
  searchActiveMembers(
    chatId: string,
    needle: string,
    limit: number,
  ): Promise<ChatMemberSearchResult[]>;

  /**
   * Active memberships for several chats, used to hydrate chat lists without
   * N+1 queries. Left members are excluded.
   */
  listByChats(chatIds: readonly string[]): Promise<ChatMemberRecord[]>;

  /** Returns whether a membership row was removed. */
  remove(chatId: string, userId: string): Promise<boolean>;

  /** Active memberships only (`left_at IS NULL`). */
  countActive(chatId: string): Promise<number>;

  /** Marks an active membership as left; returns whether a row changed. */
  softLeave(chatId: string, userId: string, at: Date): Promise<boolean>;

  /** Reuses a left row, clearing `left_at` while preserving role and preferences. */
  reactivate(chatId: string, userId: string): Promise<ChatMemberRecord>;

  /**
   * Locks the chat row, checks the active-member cap, then adds or reactivates
   * everyone in one transaction. `full` means no rows were written.
   */
  addMany(
    chatId: string,
    userIds: readonly string[],
    maxMembers: number,
  ): Promise<{ added: ChatMemberRecord[]; full: boolean }>;

  /**
   * Invite-redemption admission. Uses the same chat-row lock as `addMany`, but
   * a reactivated row is forced to the requested role; read/mute/timer state is
   * preserved. `maxMembers: null` means the chat is uncapped.
   */
  addInvitee(
    chatId: string,
    userIds: readonly string[],
    role: 'member' | 'subscriber',
    maxMembers: number | null,
  ): Promise<{ added: ChatMemberRecord[]; full: boolean }>;

  /**
   * Advances the read watermark only when `messageId` is newer than the stored
   * id. Returns the current membership row, including on a stale no-op.
   */
  markRead(chatId: string, userId: string, messageId: string): Promise<ChatMemberRecord>;

  /** Updates only this user's timer for this chat. */
  setSelfDestructPreset(
    chatId: string,
    userId: string,
    preset: SelfDestructPreset | null,
  ): Promise<ChatMemberRecord>;

  /** Updates only this user's mute state for this chat. */
  setMute(
    chatId: string,
    userId: string,
    mutedAt: Date | null,
    mutedUntil: Date | null,
  ): Promise<ChatMemberRecord>;
}
