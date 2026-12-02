import { act, renderHook, waitFor } from "@testing-library/react";

import { logoutAction } from "@/features/auth";
import {
  deleteMessageAction,
  editMessageAction,
  forwardMessageAction,
  listPinnedMessagesAction,
  pinMessageAction,
  sendMediaMessageAction,
  sendMessageAction,
  unpinMessageAction,
} from "@/features/chat/actions/chats";
import { useChatStore } from "@/features/chat/client/chat-store";
import { useChatActions } from "@/features/chat/client/hooks";
import { createPollingTransport } from "@/features/chat/client/polling-transport";
import type { Message } from "@/features/chat/domain/chat";
import { createDisconnectedTransport, getSocket, setSocketTransport } from "@/shared/client/socket";
import { toast } from "@/shared/client/use-toast";

jest.mock("@/features/auth", () => ({ logoutAction: jest.fn() }));
jest.mock("@/shared/client/session", () => ({ useSession: jest.fn(() => ({ id: "viewer-1" })) }));
jest.mock("@/features/chat/actions/chats", () => ({
  listChatsAction: jest.fn(),
  listMessagesAction: jest.fn(),
  listPinnedMessagesAction: jest.fn(),
  markReadAction: jest.fn(),
  deleteMessageAction: jest.fn(),
  pinMessageAction: jest.fn(),
  sendMessageAction: jest.fn(),
  sendMediaMessageAction: jest.fn(),
  editMessageAction: jest.fn(),
  forwardMessageAction: jest.fn(),
  unpinMessageAction: jest.fn(),
}));
jest.mock("@/shared/client/use-toast", () => ({ toast: jest.fn() }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const MEDIA_MESSAGE = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
  chatId: CHAT_ID,
  senderId: "viewer-1",
  type: "media" as const,
  body: null,
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:20:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  media: {
    mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a91",
    kind: "image",
    contentType: "image/png",
    sizeBytes: 5,
    caption: "hello",
    durationMs: null,
    width: null,
    height: null,
    downloadUrl: "https://cdn.test/photo.png",
    expiresAt: "2026-11-29T10:20:00.000Z",
  },
  mentions: [],
};

const TEXT_MESSAGE: Message = {
  id: MESSAGE_ID,
  chatId: CHAT_ID,
  senderId: "viewer-1",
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("chat write flows", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSocketTransport(createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 }));
    useChatStore.setState({
      messagesByChat: {},
      pinnedByChat: {},
      chats: [],
      cursorByChat: {},
      watermarkByChat: {},
    });
  });

  afterAll(() => {
    setSocketTransport(createDisconnectedTransport());
  });

  it("emits message:sent and rolls back optimistic message when send fails", async () => {
    const pending = deferred<{ ok: false; error: { code: string; message: string } }>();
    (sendMessageAction as jest.Mock).mockReturnValue(pending.promise);
    const transport = getSocket();
    const emitSpy = jest.spyOn(transport, "emit");

    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.sendMessage(CHAT_ID, "Hello");
    });

    expect(emitSpy).toHaveBeenCalledWith("message:sent", {
      chatId: CHAT_ID,
      body: "Hello",
      senderId: "viewer-1",
      clientId: expect.any(String),
    });

    const optimistic = useChatStore.getState().messagesByChat[CHAT_ID];
    expect(optimistic).toHaveLength(1);
    expect(optimistic[0]).toMatchObject({ body: "Hello", chatId: CHAT_ID, senderId: "viewer-1" });

    await act(async () => {
      pending.resolve({ ok: false, error: { code: "HTTP_ERROR", message: "failed" } });
      await pending.promise;
    });

    await waitFor(() => {
      expect(useChatStore.getState().messagesByChat[CHAT_ID]).toEqual([]);
    });

    emitSpy.mockRestore();
  });

  it("returns an unauthorized write error and logs out with a redirect to /login", async () => {
    const originalLocation = Object.getOwnPropertyDescriptor(window, "location");
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: jest.fn() },
    });
    const assignSpy = jest.spyOn(window.location, "assign");
    try {
      (logoutAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
      const error = { code: "UNAUTHORIZED" as const, message: "Login again" };
      (editMessageAction as jest.Mock).mockResolvedValue({ ok: false, error });
      const { result } = renderHook(() => useChatActions(null));

      let returned: { ok: boolean; error?: unknown } | undefined;
      await act(async () => {
        returned = await result.current.editMessage(CHAT_ID, MESSAGE_ID, "Edited");
      });

      expect(returned).toEqual({ ok: false, error });
      await waitFor(() => expect(logoutAction).toHaveBeenCalled());
      expect(assignSpy).toHaveBeenCalledWith("/login");
    } finally {
      assignSpy.mockRestore();
      if (originalLocation) Object.defineProperty(window, "location", originalLocation);
    }
  });

  it("replaces an edited message from the action result", async () => {
    const edited = {
      id: MESSAGE_ID,
      chatId: CHAT_ID,
      senderId: "viewer-1",
      type: "text",
      body: "Edited",
      replyToMessageId: null,
      forwardedFromChatId: null,
      forwardedFromMessageId: null,
      forwardedFromTitle: null,
      editedAt: "2026-11-28T10:10:00.000Z",
      deletedAt: null,
      createdAt: "2026-11-28T10:05:00.000Z",
      readAt: null,
      pinnedAt: null,
      pinExpiresAt: null,
      media: null,
      mentions: [],
    };
    (editMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: edited });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.editMessage(CHAT_ID, MESSAGE_ID, "Edited");
    });

    expect(useChatStore.getState().getMessages(CHAT_ID)[0].body).toBe("Edited");
  });

  it("forwards into a UUID target chat", async () => {
    const forwarded = {
      id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81",
      chatId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7d",
      senderId: "viewer-1",
      type: "text",
      body: "Hello",
      replyToMessageId: null,
      forwardedFromChatId: CHAT_ID,
      forwardedFromMessageId: MESSAGE_ID,
      forwardedFromTitle: null,
      editedAt: null,
      deletedAt: null,
      createdAt: "2026-11-28T10:12:00.000Z",
      readAt: null,
      pinnedAt: null,
      pinExpiresAt: null,
      media: null,
      mentions: [],
    };
    (forwardMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: forwarded });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.forwardMessage(CHAT_ID, MESSAGE_ID, forwarded.chatId);
    });

    expect(useChatStore.getState().getMessages(forwarded.chatId)[0].forwardedFromChatId).toBe(
      CHAT_ID,
    );
    expect(forwardMessageAction).toHaveBeenCalledWith({
      chatId: CHAT_ID,
      messageId: MESSAGE_ID,
      targetChatId: forwarded.chatId,
    });
  });

  it("turns a deleted message into a visible tombstone", async () => {
    (deleteMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    useChatStore.getState().upsertMessage(CHAT_ID, {
      id: MESSAGE_ID,
      chatId: CHAT_ID,
      senderId: "viewer-1",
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
    });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.deleteMessage(CHAT_ID, MESSAGE_ID);
    });

    expect(useChatStore.getState().getMessages(CHAT_ID)[0].body).toBeNull();
    expect(useChatStore.getState().getMessages(CHAT_ID)[0].deletedAt).not.toBeNull();
  });

  it("replaces an optimistic media message with the backend message", async () => {
    (sendMediaMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: MEDIA_MESSAGE });
    const { result } = renderHook(() => useChatActions(null));
    const file = new File(["bytes"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current.sendMediaMessage(
        CHAT_ID,
        file,
        { caption: "hello" },
        "data:image/png;base64,AAA",
      );
    });

    const messages = useChatStore.getState().getMessages(CHAT_ID);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      id: MEDIA_MESSAGE.id,
      clientId: expect.any(String),
      type: "media",
      media: { caption: "hello", downloadUrl: "https://cdn.test/photo.png" },
    });
    expect(sendMediaMessageAction).toHaveBeenCalledTimes(1);
  });

  it("rolls back a failed media send and shows a destructive toast", async () => {
    (sendMediaMessageAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "scan failed" },
    });
    const { result } = renderHook(() => useChatActions(null));
    const file = new File(["bytes"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current.sendMediaMessage(CHAT_ID, file);
    });

    expect(useChatStore.getState().getMessages(CHAT_ID)).toEqual([]);
    expect(toast).toHaveBeenCalledWith({
      title: "Upload failed",
      description: "scan failed",
      variant: "destructive",
    });
  });

  it("logs out on unauthorized media send without showing an upload toast", async () => {
    const originalLocation = Object.getOwnPropertyDescriptor(window, "location");
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: jest.fn() },
    });
    const assignSpy = jest.spyOn(window.location, "assign");
    try {
      (logoutAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
      const error = { code: "UNAUTHORIZED" as const, message: "Login again" };
      (sendMediaMessageAction as jest.Mock).mockResolvedValue({ ok: false, error });
      const { result } = renderHook(() => useChatActions(null));

      await act(async () => {
        await result.current.sendMediaMessage(
          CHAT_ID,
          new File(["bytes"], "photo.png", { type: "image/png" }),
        );
      });

      await waitFor(() => expect(logoutAction).toHaveBeenCalled());
      expect(assignSpy).toHaveBeenCalledWith("/login");
      expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Upload failed" }));
    } finally {
      assignSpy.mockRestore();
      if (originalLocation) Object.defineProperty(window, "location", originalLocation);
    }
  });

  it("pins a message and refreshes the chat pin list", async () => {
    const pinnedAt = "2026-12-02T10:00:00.000Z";
    const pinExpiresAt = "2026-12-09T10:00:00.000Z";
    const pinnedMessage: Message = { ...TEXT_MESSAGE, pinnedAt, pinExpiresAt };
    useChatStore.getState().upsertMessage(CHAT_ID, TEXT_MESSAGE);
    (pinMessageAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { messageId: MESSAGE_ID, pinnedAt, expiresAt: pinExpiresAt },
    });
    (listPinnedMessagesAction as jest.Mock).mockResolvedValue({ ok: true, data: [pinnedMessage] });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.pinMessage(CHAT_ID, MESSAGE_ID, 604800);
    });

    expect(pinMessageAction).toHaveBeenCalledWith({
      chatId: CHAT_ID,
      messageId: MESSAGE_ID,
      durationSeconds: 604800,
    });
    expect(listPinnedMessagesAction).toHaveBeenCalledWith({ chatId: CHAT_ID });
    expect(useChatStore.getState().getMessages(CHAT_ID)[0]).toMatchObject({
      id: MESSAGE_ID,
      pinnedAt,
      pinExpiresAt,
    });
    expect(useChatStore.getState().pinnedByChat[CHAT_ID]).toEqual([pinnedMessage]);
  });

  it("unpins a message and refreshes the chat pin list", async () => {
    const pinnedAt = "2026-12-02T10:00:00.000Z";
    const pinExpiresAt = "2026-12-09T10:00:00.000Z";
    const pinnedMessage: Message = { ...TEXT_MESSAGE, pinnedAt, pinExpiresAt };
    useChatStore.getState().upsertMessage(CHAT_ID, pinnedMessage);
    useChatStore.getState().setPinnedMessages(CHAT_ID, [pinnedMessage]);
    (unpinMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: undefined });
    (listPinnedMessagesAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.unpinMessage(CHAT_ID, MESSAGE_ID);
    });

    expect(unpinMessageAction).toHaveBeenCalledWith({ chatId: CHAT_ID, messageId: MESSAGE_ID });
    expect(listPinnedMessagesAction).toHaveBeenCalledWith({ chatId: CHAT_ID });
    expect(useChatStore.getState().getMessages(CHAT_ID)[0]).toMatchObject({
      id: MESSAGE_ID,
      pinnedAt: null,
      pinExpiresAt: null,
    });
    expect(useChatStore.getState().pinnedByChat[CHAT_ID]).toEqual([]);
  });
});
