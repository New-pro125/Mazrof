import {
  displayNameFor,
  isTombstone,
  mergeMessages,
  nextCursorFrom,
} from "@/features/chat/domain/chat";

const peer = {
  userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  username: "bob01",
  displayName: "Bob",
  avatarKey: null,
};

const chat = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
  type: "direct" as const,
  visibility: null,
  description: null,
  title: null,
  unreadCount: 0,
  participants: [peer],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

const baseMessage = {
  id: "m1",
  chatId: chat.id,
  senderId: peer.userId,
  type: "text" as const,
  body: "Hello",
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:05:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  media: null,
  mentions: [],
};

describe("chat domain", () => {
  it("uses the peer display name for direct chats", () => {
    expect(displayNameFor(chat, "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b")).toBe("Bob");
  });

  it("replaces an optimistic message by clientId and preserves tombstones", () => {
    const optimistic = { ...baseMessage, id: "client-1", clientId: "client-1" };
    const serverMessage = { ...baseMessage, id: "m-server", clientId: "client-1" };
    const tombstone = {
      ...baseMessage,
      id: "m-old",
      body: null,
      deletedAt: "2026-11-28T10:06:00.000Z",
    };

    const merged = mergeMessages([optimistic, tombstone], [serverMessage]);

    expect(merged).toHaveLength(2);
    expect(merged.map((m) => m.id)).toContain("m-server");
    expect(merged.map((m) => m.id)).not.toContain("client-1");
    expect(isTombstone(tombstone)).toBe(true);
  });

  it("reads the next cursor from pagination metadata", () => {
    expect(nextCursorFrom({ pagination: { nextCursor: "cursor-2" } })).toBe("cursor-2");
    expect(nextCursorFrom({ pagination: { nextCursor: null } })).toBeNull();
  });
});
