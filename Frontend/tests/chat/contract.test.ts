import {
  chatListDtoSchema,
  messageListDtoSchema,
  paginationMetaDtoSchema,
} from "@/features/chat/contract/chat.dto";
import {
  mediaInputFromFormData,
  searchMessagesInputSchema,
  sendMediaInputSchema,
} from "@/features/chat/contract/chat.inputs";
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

describe("chat media input contract", () => {
  const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

  it("parses recognized media fields and ignores blank extras", () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("sizeBytes", "12");
    form.set("caption", "hello");
    form.set("extra", "ignored");
    form.set("file", new File(["bytes"], "photo.png", { type: "image/png" }));

    const parsed = sendMediaInputSchema.parse({
      ...mediaInputFromFormData(form),
      chatId: CHAT_ID,
    });

    expect(parsed).toMatchObject({
      chatId: CHAT_ID,
      kind: "image",
      sizeBytes: 12,
      caption: "hello",
    });
    expect(parsed).not.toHaveProperty("extra");
  });

  it("rejects a missing file and an invalid chat id", () => {
    const form = new FormData();
    form.set("kind", "document");
    form.set("sizeBytes", "12");

    expect(() =>
      sendMediaInputSchema.parse({ ...mediaInputFromFormData(form), chatId: CHAT_ID }),
    ).toThrow();
    form.set("file", new File(["x"], "x.pdf", { type: "application/pdf" }));
    expect(() =>
      sendMediaInputSchema.parse({ ...mediaInputFromFormData(form), chatId: "not-a-uuid" }),
    ).toThrow();
  });
});

describe("chat search input contract", () => {
  const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
  const CURSOR = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";

  it("trims the query and accepts an optional cursor", () => {
    expect(
      searchMessagesInputSchema.parse({ chatId: CHAT_ID, q: "  hello world  ", cursor: CURSOR }),
    ).toEqual({ chatId: CHAT_ID, q: "hello world", cursor: CURSOR });
    expect(searchMessagesInputSchema.parse({ chatId: CHAT_ID, q: "hello" })).toEqual({
      chatId: CHAT_ID,
      q: "hello",
    });
  });

  it.each([
    ["blank query", { chatId: CHAT_ID, q: "   " }],
    ["overlong query", { chatId: CHAT_ID, q: "x".repeat(201) }],
    ["invalid chat id", { chatId: "not-a-uuid", q: "hello" }],
    ["invalid cursor", { chatId: CHAT_ID, q: "hello", cursor: "cursor-1" }],
  ])("rejects %s", (_label, input) => {
    expect(() => searchMessagesInputSchema.parse(input)).toThrow();
  });
});
