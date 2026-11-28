import {
  fetchChats,
  fetchMessages,
  patchMessage,
  postForward,
  postMarkRead,
  postMessage,
  postOpenDirect,
  postUploadedMedia,
  removeMessage,
  searchMessages,
} from "@/features/chat/server/gateway";
import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({ requireAccessToken: jest.fn(() => "access") }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const PEER_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

const chatDto = {
  id: CHAT_ID,
  type: "direct",
  visibility: null,
  description: null,
  title: null,
  unreadCount: 0,
  participants: [
    { userId: CHAT_ID, username: "alice01", displayName: "Alice", avatarKey: null },
    { userId: PEER_ID, username: "bob01", displayName: "Bob", avatarKey: null },
  ],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

const messageDto = {
  id: MESSAGE_ID,
  chatId: CHAT_ID,
  senderId: PEER_ID,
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
  media: null,
  mentions: [],
};

describe("chat gateway", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lists chats with an explicit no-store policy and bearer token", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([chatDto]);

    const chats = await fetchChats();

    expect(chats[0].id).toBe(CHAT_ID);
    expect(backendFetch).toHaveBeenCalledWith("/api/chats", {
      cache: "no-store",
      token: "access",
    });
  });

  it("maps the keyset cursor and propagates it on the next request", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [messageDto],
      meta: { pagination: { nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" } },
    });

    const first = await fetchMessages(CHAT_ID);
    expect(first.nextCursor).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");

    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [],
      meta: { pagination: { nextCursor: null } },
    });
    const second = await fetchMessages(CHAT_ID, first.nextCursor ?? undefined);

    expect(second.nextCursor).toBeNull();
    expect((backendFetchEnvelope as jest.Mock).mock.calls[1][0]).toBe(
      `/api/chats/${CHAT_ID}/messages?limit=30&cursor=018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81`,
    );
  });

  it("treats missing pagination metadata as a terminal page", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({ data: [messageDto] });
    await expect(fetchMessages(CHAT_ID)).resolves.toMatchObject({ nextCursor: null });
  });

  it("throws ContractError on an invalid chat response", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([{ id: 1 }]);
    await expect(fetchChats()).rejects.toBeInstanceOf(ContractError);
  });

  it("sends, edits, forwards, reads, and deletes with exact paths and bodies", async () => {
    const editedMessageDto = {
      ...messageDto,
      body: "Edited",
      editedAt: "2026-11-28T10:06:00.000Z",
    };
    (backendFetch as jest.Mock)
      .mockResolvedValueOnce(chatDto)
      .mockResolvedValueOnce(messageDto)
      .mockResolvedValueOnce(editedMessageDto);

    await expect(postOpenDirect(PEER_ID)).resolves.toMatchObject({ id: CHAT_ID });
    await expect(postMessage(CHAT_ID, "Hello")).resolves.toMatchObject({ id: MESSAGE_ID });
    await expect(patchMessage(CHAT_ID, MESSAGE_ID, "Edited")).resolves.toMatchObject({
      body: "Edited",
    });

    (backendFetch as jest.Mock).mockResolvedValueOnce({
      chatId: CHAT_ID,
      lastReadMessageId: MESSAGE_ID,
      lastReadAt: null,
    });
    await expect(postMarkRead(CHAT_ID, MESSAGE_ID)).resolves.toMatchObject({ chatId: CHAT_ID });

    (backendFetch as jest.Mock).mockResolvedValueOnce(null);
    await expect(removeMessage(CHAT_ID, MESSAGE_ID)).resolves.toBeNull();

    (backendFetch as jest.Mock).mockResolvedValueOnce(messageDto);
    await expect(postForward(CHAT_ID, MESSAGE_ID, CHAT_ID)).resolves.toMatchObject({
      id: MESSAGE_ID,
    });

    const calls = (backendFetch as jest.Mock).mock.calls;
    expect(calls[0]).toEqual([
      "/api/chats",
      {
        cache: "no-store",
        token: "access",
        method: "POST",
        body: JSON.stringify({ participantId: PEER_ID }),
      },
    ]);
    expect(calls[1]).toEqual([
      `/api/chats/${CHAT_ID}/messages`,
      {
        cache: "no-store",
        token: "access",
        method: "POST",
        body: JSON.stringify({ body: "Hello" }),
      },
    ]);
    expect(calls[4][1]).toMatchObject({ method: "DELETE" });
    expect(calls[5][0]).toBe(`/api/chats/${CHAT_ID}/messages/${MESSAGE_ID}/forward`);
  });

  it("uploads media with multipart body, bearer token, and no-store", async () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("file", new File(["png"], "photo.png", { type: "image/png" }));
    (backendFetch as jest.Mock).mockResolvedValueOnce({
      ...messageDto,
      type: "media",
      media: {
        mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
        kind: "image",
        contentType: "image/png",
        sizeBytes: 3,
        caption: null,
        durationMs: null,
        width: null,
        height: null,
        downloadUrl: "https://cdn.test/photo.png",
        expiresAt: "2026-11-29T10:05:00.000Z",
      },
    });

    await expect(postUploadedMedia(CHAT_ID, form)).resolves.toMatchObject({
      type: "media",
      media: { kind: "image" },
    });

    expect(backendFetch).toHaveBeenCalledWith(
      `/api/chats/${CHAT_ID}/messages/media/upload`,
      {
        cache: "no-store",
        token: "access",
        method: "POST",
        body: form,
      },
    );
  });

  it("searches messages with encoded query, no-store, and an optional cursor", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [messageDto],
      meta: { pagination: { nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" } },
    });

    const page = await searchMessages(CHAT_ID, "hello world & more", "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");

    expect(page.items[0].id).toBe(MESSAGE_ID);
    expect(page.nextCursor).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");
    expect(backendFetchEnvelope).toHaveBeenCalledWith(
      `/api/chats/${CHAT_ID}/messages/search?q=hello+world+%26+more&limit=30&cursor=018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81`,
      { cache: "no-store", token: "access" },
    );
  });

  it("treats missing search pagination metadata as a terminal page", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({ data: [messageDto] });

    await expect(searchMessages(CHAT_ID, "hello")).resolves.toMatchObject({ nextCursor: null });
  });

  it("throws ContractError on an invalid search response", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [{ id: 1 }],
      meta: { pagination: { nextCursor: null } },
    });

    await expect(searchMessages(CHAT_ID, "hello")).rejects.toBeInstanceOf(ContractError);
  });
});
