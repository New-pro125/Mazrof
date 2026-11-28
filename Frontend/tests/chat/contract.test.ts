import {
  chatListDtoSchema,
  messageListDtoSchema,
  paginationMetaDtoSchema,
} from "@/features/chat/contract/chat.dto";
import { toChat, toMessage } from "@/features/chat/contract/chat.mapper";

const chatDto = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
  type: "direct",
  visibility: null,
  description: null,
  title: null,
  unreadCount: 2,
  selfDestructPreset: null,
  muted: false,
  muteExpiresAt: null,
  participants: [
    {
      userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
      username: "alice01",
      displayName: "Alice",
      avatarKey: null,
    },
    {
      userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
      username: "bob01",
      displayName: "Bob",
      avatarKey: null,
    },
  ],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

const messageDto = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
  chatId: chatDto.id,
  senderId: chatDto.participants[1].userId,
  type: "text",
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
  ciphertext: null,
  nonce: null,
  ephemeralPublicKey: null,
  senderDeviceId: null,
  recipientDeviceId: null,
  media: null,
  mentions: [],
};

describe("chat contract", () => {
  it("parses backend chat views and maps UUID identity without numeric shims", () => {
    const parsed = chatListDtoSchema.parse([chatDto]);
    const mapped = toChat(parsed[0]);

    expect(mapped.id).toBe(chatDto.id);
    expect(mapped.participants[0].userId).toBe(chatDto.participants[0].userId);
    expect(JSON.stringify(mapped)).not.toContain("content");
  });

  it("parses message views and pagination cursors", () => {
    const message = toMessage(messageListDtoSchema.parse([messageDto])[0]);
    const meta = paginationMetaDtoSchema.parse({
      pagination: { limit: 30, nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" },
    });

    expect(message.id).toBe(messageDto.id);
    expect(message.body).toBe("Hello");
    expect(meta.pagination.nextCursor).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");
  });
});
