import {
  deleteMessageAction,
  listMessagesAction,
  markReadAction,
  searchMessagesAction,
  sendMediaMessageAction,
  sendMessageAction,
} from "@/features/chat/actions/chats";
import {
  deleteText,
  markChatRead,
  sendText,
  sendUploadedMedia,
} from "@/features/chat/server/commands";
import { listMessagesPage, searchMessagesPage } from "@/features/chat/server/queries";
import { AppError } from "@/shared/lib/errors";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/features/chat/server/queries", () => ({
  listMessagesPage: jest.fn(),
  searchMessagesPage: jest.fn(),
}));
jest.mock("@/features/chat/server/commands", () => ({
  deleteText: jest.fn(),
  markChatRead: jest.fn(),
  sendText: jest.fn(),
  sendUploadedMedia: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const message = {
  id: MESSAGE_ID,
  chatId: CHAT_ID,
  senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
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

describe("chat actions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("validates input and returns domain messages without tokens", async () => {
    (sendText as jest.Mock).mockResolvedValue(message);

    const result = await sendMessageAction({ chatId: CHAT_ID, body: "Hello" });

    expect(result).toEqual({ ok: true, data: message });
    expect(JSON.stringify(result)).not.toContain("accessToken");
    expect(JSON.stringify(result)).not.toContain("refreshToken");
  });

  it("returns a validation error for empty bodies without calling the command", async () => {
    const result = await sendMessageAction({ chatId: CHAT_ID, body: "   " });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(sendText).not.toHaveBeenCalled();
  });

  it("surfaces unauthorized errors without token details", async () => {
    (listMessagesPage as jest.Mock).mockRejectedValue(
      new AppError("UNAUTHORIZED", "Authentication required", 401),
    );

    const result = await listMessagesAction({ chatId: CHAT_ID });

    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("UNAUTHORIZED");
      expect(JSON.stringify(result)).not.toContain("token");
    }
  });

  it("returns null for delete and the watermark for markRead", async () => {
    (deleteText as jest.Mock).mockResolvedValue(null);
    (markChatRead as jest.Mock).mockResolvedValue({
      chatId: CHAT_ID,
      lastReadMessageId: MESSAGE_ID,
      lastReadAt: null,
    });

    await expect(deleteMessageAction({ chatId: CHAT_ID, messageId: MESSAGE_ID })).resolves.toEqual({
      ok: true,
      data: null,
    });
    await expect(markReadAction({ chatId: CHAT_ID, messageId: MESSAGE_ID })).resolves.toMatchObject(
      { ok: true, data: { chatId: CHAT_ID } },
    );
  });

  it("validates and forwards a clean multipart payload", async () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("sizeBytes", "12");
    form.set("caption", " hello ");
    form.set("extra", "must-not-forward");
    form.set("file", new File(["bytes"], "photo.png", { type: "image/png" }));
    (sendUploadedMedia as jest.Mock).mockResolvedValue({ ...message, type: "media" });

    const result = await sendMediaMessageAction(CHAT_ID, form);

    expect(result).toEqual({ ok: true, data: { ...message, type: "media" } });
    const [chatId, upload] = (sendUploadedMedia as jest.Mock).mock.calls[0];
    expect(chatId).toBe(CHAT_ID);
    expect([...upload.keys()]).toEqual(["kind", "sizeBytes", "caption", "file"]);
    expect(upload.get("caption")).toBe("hello");
    expect(upload.get("extra")).toBeNull();
  });

  it("returns VALIDATION when the upload has no file", async () => {
    const form = new FormData();
    form.set("kind", "document");
    form.set("sizeBytes", "12");

    const result = await sendMediaMessageAction(CHAT_ID, form);

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(sendUploadedMedia).not.toHaveBeenCalled();
  });

  it("searches messages with trimmed query and returns token-free domain data", async () => {
    const page = { items: [message], nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" };
    (searchMessagesPage as jest.Mock).mockResolvedValue(page);

    const result = await searchMessagesAction({
      chatId: CHAT_ID,
      q: "  hello  ",
      cursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81",
    });

    expect(result).toEqual({ ok: true, data: page });
    expect(searchMessagesPage).toHaveBeenCalledWith(
      CHAT_ID,
      "hello",
      "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81",
    );
    expect(JSON.stringify(result)).not.toContain("token");
  });

  it("rejects blank search queries before calling the query", async () => {
    const result = await searchMessagesAction({ chatId: CHAT_ID, q: "   " });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(searchMessagesPage).not.toHaveBeenCalled();
  });

  it("surfaces unauthorized search errors without token details", async () => {
    (searchMessagesPage as jest.Mock).mockRejectedValue(
      new AppError("UNAUTHORIZED", "Authentication required", 401),
    );

    const result = await searchMessagesAction({ chatId: CHAT_ID, q: "hello" });

    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("UNAUTHORIZED");
      expect(JSON.stringify(result)).not.toContain("token");
    }
  });

  it.each(["NOT_CHAT_MEMBER", "USER_BLOCKED", "E2EE_NOT_ALLOWED"] as const)(
    "surfaces %s search errors to the client",
    async (code) => {
      (searchMessagesPage as jest.Mock).mockRejectedValue(new AppError(code, "Unavailable", 403));

      const result = await searchMessagesAction({ chatId: CHAT_ID, q: "hello" });

      expect(result.ok).toBe(false);
      if ("error" in result) expect(result.error.code).toBe(code);
    },
  );
});
