import {
  deleteDraftAction,
  deleteMessageAction,
  getDraftAction,
  listMessagesAction,
  listPinnedMessagesAction,
  markReadAction,
  pinMessageAction,
  saveDraftAction,
  searchMessagesAction,
  sendMediaMessageAction,
  sendMessageAction,
  unpinMessageAction,
} from "@/features/chat/actions/chats";
import {
  deleteDraft,
  deleteText,
  getDraft,
  listPinnedMessages,
  markChatRead,
  pinMessage,
  saveDraft,
  unpinMessage,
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
  deleteDraft: jest.fn(),
  deleteText: jest.fn(),
  getDraft: jest.fn(),
  listPinnedMessages: jest.fn(),
  markChatRead: jest.fn(),
  pinMessage: jest.fn(),
  saveDraft: jest.fn(),
  unpinMessage: jest.fn(),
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

  it("returns a draft or null without exposing tokens", async () => {
    const draft = { body: "saved", updatedAt: "2026-12-01T00:00:00.000Z" };
    (getDraft as jest.Mock).mockResolvedValueOnce(draft).mockResolvedValueOnce(null);

    const found = await getDraftAction({ chatId: CHAT_ID });
    const missing = await getDraftAction({ chatId: CHAT_ID });

    expect(found).toEqual({ ok: true, data: draft });
    expect(missing).toEqual({ ok: true, data: null });
    expect(JSON.stringify(found)).not.toContain("token");
    expect(getDraft).toHaveBeenCalledWith(CHAT_ID);
  });

  it("trims saved draft bodies and rejects whitespace-only drafts", async () => {
    const draft = { body: "hello", updatedAt: "2026-12-01T00:00:00.000Z" };
    (saveDraft as jest.Mock).mockResolvedValue(draft);

    await expect(saveDraftAction({ chatId: CHAT_ID, body: "  hello  " })).resolves.toEqual({
      ok: true,
      data: draft,
    });
    expect(saveDraft).toHaveBeenCalledWith(CHAT_ID, "hello");

    const invalid = await saveDraftAction({ chatId: CHAT_ID, body: "   " });
    expect(invalid.ok).toBe(false);
    if ("error" in invalid) expect(invalid.error.code).toBe("VALIDATION");
    expect(saveDraft).toHaveBeenCalledTimes(1);
  });

  it("deletes a draft through a void action result", async () => {
    (deleteDraft as jest.Mock).mockResolvedValue(undefined);

    await expect(deleteDraftAction({ chatId: CHAT_ID })).resolves.toEqual({
      ok: true,
      data: undefined,
    });
    expect(deleteDraft).toHaveBeenCalledWith(CHAT_ID);

    const invalid = await deleteDraftAction({ chatId: "not-a-uuid" });
    expect(invalid.ok).toBe(false);
    expect(deleteDraft).toHaveBeenCalledTimes(1);
  });

  it("surfaces draft command errors with their error code", async () => {
    (getDraft as jest.Mock).mockRejectedValue(new AppError("E2EE_NOT_ALLOWED", "Forbidden", 403));

    const result = await getDraftAction({ chatId: CHAT_ID });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("E2EE_NOT_ALLOWED");
  });

  it("validates and forwards pin duration to the command", async () => {
    const pin = {
      messageId: MESSAGE_ID,
      pinnedAt: "2026-12-02T10:00:00.000Z",
      expiresAt: "2026-12-09T10:00:00.000Z",
    };
    (pinMessage as jest.Mock).mockResolvedValue(pin);

    await expect(
      pinMessageAction({ chatId: CHAT_ID, messageId: MESSAGE_ID, durationSeconds: 604800 }),
    ).resolves.toEqual({ ok: true, data: pin });
    expect(pinMessage).toHaveBeenCalledWith(CHAT_ID, MESSAGE_ID, 604800);

    const invalid = await pinMessageAction({
      chatId: CHAT_ID,
      messageId: MESSAGE_ID,
      durationSeconds: 59,
    });
    expect(invalid.ok).toBe(false);
    if ("error" in invalid) expect(invalid.error.code).toBe("VALIDATION");
    expect(pinMessage).toHaveBeenCalledTimes(1);
  });

  it("unpins and lists pinned messages through void and list results", async () => {
    (unpinMessage as jest.Mock).mockResolvedValue(undefined);
    (listPinnedMessages as jest.Mock).mockResolvedValue([message]);

    await expect(unpinMessageAction({ chatId: CHAT_ID, messageId: MESSAGE_ID })).resolves.toEqual({
      ok: true,
      data: undefined,
    });
    expect(unpinMessage).toHaveBeenCalledWith(CHAT_ID, MESSAGE_ID);

    await expect(listPinnedMessagesAction({ chatId: CHAT_ID })).resolves.toEqual({
      ok: true,
      data: [message],
    });
    expect(listPinnedMessages).toHaveBeenCalledWith(CHAT_ID);
  });

  it("surfaces pin conflicts without exposing token details", async () => {
    (pinMessage as jest.Mock).mockRejectedValue(new AppError("CONFLICT", "Pin limit reached", 409));

    const result = await pinMessageAction({
      chatId: CHAT_ID,
      messageId: MESSAGE_ID,
      durationSeconds: 3600,
    });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("CONFLICT");
    expect(JSON.stringify(result)).not.toContain("token");
  });
});
