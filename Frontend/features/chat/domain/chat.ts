export type ChatType = "direct" | "secret" | "group" | "channel";
export type MessageKind = "text" | "system" | "secret" | "media";

export const SELF_DESTRUCT_PRESETS = ["24h", "7d", "90d"] as const;
export type SelfDestructPreset = (typeof SELF_DESTRUCT_PRESETS)[number];

export type ChatParticipant = {
  userId: string;
  username: string | null;
  displayName: string;
  avatarKey: string | null;
};

export type Chat = {
  id: string;
  type: ChatType;
  visibility: "private" | "public" | null;
  description: string | null;
  title: string | null;
  unreadCount: number;
  selfDestructPreset?: SelfDestructPreset | null;
  participants: ChatParticipant[];
  createdAt: string;
  updatedAt: string;
  muted?: boolean;
  muteExpiresAt?: string | null;
};

export type MessageMedia = {
  mediaId: string;
  kind: string;
  contentType: string;
  sizeBytes: number;
  caption: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  downloadUrl: string;
  expiresAt: string;
};

export type MessageMention = {
  userId: string;
  username: string | null;
  displayName: string;
};

export type MentionInboxItem = {
  id: string;
  chatId: string;
  messageId: string;
  createdAt: string;
  readAt: string | null;
  mentionedBy: ChatParticipant;
};

export type MentionInboxPage = {
  unreadCount: number;
  items: MentionInboxItem[];
  nextCursor: string | null;
};

export type MentionReadResult = {
  id: string;
  readAt: string;
};

export type Message = {
  id: string;
  clientId?: string;
  chatId: string;
  senderId: string;
  type: MessageKind;
  body: string | null;
  replyToMessageId: string | null;
  forwardedFromChatId: string | null;
  forwardedFromMessageId: string | null;
  forwardedFromTitle: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  readAt: string | null;
  pinnedAt: string | null;
  pinExpiresAt: string | null;
  media: MessageMedia | null;
  mentions: MessageMention[];
};

export type ReadWatermark = {
  chatId: string;
  lastReadMessageId: string | null;
  lastReadAt: string | null;
};

export type MessageDraft = {
  body: string;
  updatedAt: string;
};

export type MessagePin = {
  messageId: string;
  pinnedAt: string;
  expiresAt: string;
};

export type Paged<T> = { items: T[]; nextCursor: string | null };

export type PaginationMetaLike = {
  pagination?: { nextCursor?: string | null } | null;
};

export function displayNameFor(chat: Chat, viewerId: string): string {
  if (chat.type === "group" || chat.type === "channel") return chat.title ?? "Unnamed chat";
  const peer = chat.participants.find((participant) => participant.userId !== viewerId);
  return peer?.displayName ?? peer?.username ?? "Unknown user";
}

export function isTombstone(message: Message): boolean {
  return message.deletedAt !== null;
}

export function nextCursorFrom(meta: PaginationMetaLike | undefined): string | null {
  return meta?.pagination?.nextCursor ?? null;
}

export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const incomingIds = new Set(incoming.map((message) => message.id));
  const incomingClientIds = new Set(
    incoming.flatMap((message) => (message.clientId ? [message.clientId] : [])),
  );
  const retained = current.filter(
    (message) => !incomingIds.has(message.id) && !incomingClientIds.has(message.id),
  );
  const byId = new Map([...retained, ...incoming].map((message) => [message.id, message]));
  return [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}
