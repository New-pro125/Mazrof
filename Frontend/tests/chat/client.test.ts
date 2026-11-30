import { createElement } from "react";

import { act, render, renderHook, waitFor } from "@testing-library/react";

import { logoutAction } from "@/features/auth";
import {
  listChatsAction,
  listMessagesAction,
  markReadAction,
  sendMessageAction,
} from "@/features/chat/actions/chats";
import { useChatStore } from "@/features/chat/client/chat-store";
import { ChatSyncProvider } from "@/features/chat/client/chat-sync-provider";
import { useChats, useMessages } from "@/features/chat/client/hooks";
import { createPollingTransport, getChatSocket } from "@/features/chat/client/polling-transport";
import { createDisconnectedTransport, getSocket, setSocketTransport } from "@/shared/client/socket";

jest.mock("@/features/auth", () => ({ logoutAction: jest.fn() }));
jest.mock("@/features/chat/actions/chats", () => ({
  listChatsAction: jest.fn(),
  listMessagesAction: jest.fn(),
  markReadAction: jest.fn(),
  sendMessageAction: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const OTHER_CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const makeMessage = (id: string, body: string) => ({
  id,
  chatId: CHAT_ID,
  senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  type: "text" as const,
  body,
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
const CHAT = {
  id: CHAT_ID,
  type: "direct" as const,
  visibility: null,
  description: null,
  title: null,
  unreadCount: 1,
  participants: [],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

async function expectNoUnhandledRejection(run: () => void | Promise<void>): Promise<void> {
  const reasons: unknown[] = [];
  const onUnhandled = (reason: unknown) => reasons.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    await run();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reasons).toEqual([]);
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
}

describe("chat client", () => {
  let view: ReturnType<typeof render> | undefined;

  beforeEach(() => {
    jest.clearAllMocks();
    (listChatsAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
    (markReadAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { chatId: CHAT_ID, lastReadMessageId: MESSAGE_ID, lastReadAt: null },
    });
    useChatStore.setState({
      chats: [],
      messagesByChat: {},
      cursorByChat: {},
      selectedChatRoom: null,
      previousChatRoom: null,
      watermarkByChat: {},
    });
  });

  afterEach(() => {
    act(() => view?.unmount());
    view = undefined;
    setSocketTransport(createDisconnectedTransport());
    jest.useRealTimers();
  });

  it("replaces an optimistic message when the transport receives the server copy", async () => {
    (sendMessageAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { ...makeMessage(MESSAGE_ID, "Hello"), clientId: "client-1" },
    });
    act(() => {
      useChatStore.getState().upsertMessage(CHAT_ID, {
        ...makeMessage("client-1", "Hello"),
        clientId: "client-1",
      });
    });

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    transport.emit("message:sent", {
      chatId: CHAT_ID,
      body: "Hello",
      senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
      clientId: "client-1",
    });

    await waitFor(() =>
      expect(useChatStore.getState().messagesByChat[CHAT_ID].map((m) => m.id)).toEqual([
        MESSAGE_ID,
      ]),
    );
    transport.disconnect();
  });

  it("keeps last-good history when polling fails", async () => {
    (listMessagesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Login again" },
    });
    (listChatsAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Login again" },
    });
    act(() => {
      useChatStore.getState().upsertMessage(CHAT_ID, makeMessage(MESSAGE_ID, "Hello"));
    });

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    await transport.pollNow();

    expect(useChatStore.getState().messagesByChat[CHAT_ID]).toHaveLength(1);
    transport.disconnect();
  });

  it("marks the latest visible message read and refreshes the chat list after a successful poll", async () => {
    const watermark = {
      chatId: CHAT_ID,
      lastReadMessageId: MESSAGE_ID,
      lastReadAt: "2026-11-28T10:06:00.000Z",
    };
    (listChatsAction as jest.Mock).mockResolvedValue({ ok: true, data: [CHAT] });
    (listMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [makeMessage(MESSAGE_ID, "Hello")], nextCursor: "cursor-2" },
    });
    (markReadAction as jest.Mock).mockResolvedValue({ ok: true, data: watermark });
    act(() => useChatStore.getState().setSelectedChat(CHAT));

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    await transport.pollChatNow();

    expect(markReadAction).toHaveBeenCalledWith({ chatId: CHAT_ID, messageId: MESSAGE_ID });
    expect(useChatStore.getState().watermarkByChat[CHAT_ID]).toEqual(watermark);
    await waitFor(() => expect(useChatStore.getState().chats).toEqual([CHAT]));
    expect(listChatsAction).toHaveBeenCalledTimes(1);
    transport.disconnect();
  });

  it("marks a backend message read instead of a trailing optimistic message", async () => {
    const optimisticId = "client-pending";
    const watermark = {
      chatId: CHAT_ID,
      lastReadMessageId: MESSAGE_ID,
      lastReadAt: null,
    };
    (listMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [makeMessage(MESSAGE_ID, "Hello")], nextCursor: "cursor-2" },
    });
    (markReadAction as jest.Mock).mockResolvedValue({ ok: true, data: watermark });
    act(() => useChatStore.getState().setSelectedChat(CHAT));
    act(() =>
      useChatStore.getState().upsertMessage(CHAT_ID, {
        ...makeMessage(optimisticId, "Sending"),
        clientId: optimisticId,
        createdAt: "2026-11-28T10:07:00.000Z",
      }),
    );

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    await transport.pollChatNow();

    expect(useChatStore.getState().getMessages(CHAT_ID).at(-1)?.id).toBe(optimisticId);
    expect(markReadAction).toHaveBeenCalledWith({ chatId: CHAT_ID, messageId: MESSAGE_ID });
    transport.disconnect();
  });

  it("logs out and redirects on unauthorized polling while keeping last-good history", async () => {
    const originalLocation = Object.getOwnPropertyDescriptor(window, "location");
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: jest.fn() },
    });
    const assignSpy = jest.spyOn(window.location, "assign");
    try {
      (logoutAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
      (listMessagesAction as jest.Mock).mockResolvedValue({
        ok: false,
        error: { code: "UNAUTHORIZED", message: "Login again" },
      });
      (listChatsAction as jest.Mock).mockResolvedValue({
        ok: false,
        error: { code: "UNAUTHORIZED", message: "Login again" },
      });
      act(() => useChatStore.getState().upsertMessage(CHAT_ID, makeMessage(MESSAGE_ID, "Hello")));
      act(() => useChatStore.getState().setSelectedChat(CHAT));

      const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
      await transport.pollNow();

      await waitFor(() => expect(logoutAction).toHaveBeenCalled());
      expect(assignSpy).toHaveBeenCalledWith("/login");
      expect(useChatStore.getState().messagesByChat[CHAT_ID]).toHaveLength(1);
      transport.disconnect();
    } finally {
      assignSpy.mockRestore();
      if (originalLocation) Object.defineProperty(window, "location", originalLocation);
    }
  });

  it("ignores an undefined listChatsAction result", async () => {
    (listChatsAction as jest.Mock).mockResolvedValueOnce(undefined);

    await expectNoUnhandledRejection(async () => {
      const { unmount } = renderHook(() => useChats());
      await waitFor(() => expect(listChatsAction).toHaveBeenCalledTimes(1));
      unmount();
    });
  });

  it("ignores an undefined sendMessageAction result in the transport", async () => {
    (sendMessageAction as jest.Mock).mockResolvedValueOnce(undefined);
    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });

    try {
      await expectNoUnhandledRejection(() => {
        transport.emit("message:sent", {
          chatId: CHAT_ID,
          body: "Hello",
          senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
          clientId: "client-undefined-result",
        });
      });
    } finally {
      transport.disconnect();
    }
  });

  it("stores chats and cursor from successful polls", async () => {
    (listChatsAction as jest.Mock).mockResolvedValue({ ok: true, data: [CHAT] });
    (listMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [makeMessage(MESSAGE_ID, "Hello")], nextCursor: "cursor-2" },
    });
    act(() => useChatStore.getState().setSelectedChat(CHAT));

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    await transport.pollNow();

    expect(useChatStore.getState().chats).toEqual([CHAT]);
    expect(useChatStore.getState().cursorByChat[CHAT_ID]).toBe("cursor-2");
    expect(listChatsAction).toHaveBeenCalledTimes(1);
    const { result } = renderHook(() => useChatStore((s) => s.chats));
    expect(result.current).toEqual([CHAT]);
    transport.disconnect();
  });

  it("returns a stable empty message array when a chat has no history", () => {
    const { result, rerender } = renderHook(({ id }) => useMessages(id), {
      initialProps: { id: undefined as string | undefined },
    });
    const empty = result.current;
    expect(empty).toEqual([]);

    rerender({ id: CHAT_ID });
    expect(result.current).toBe(empty);
  });

  it("does not overwrite an older-page cursor on a later poll", async () => {
    (listMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [makeMessage(MESSAGE_ID, "Hello")], nextCursor: "cursor-2" },
    });
    act(() => useChatStore.getState().setSelectedChat(CHAT));

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    await transport.pollChatNow();
    expect(useChatStore.getState().cursorByChat[CHAT_ID]).toBe("cursor-2");

    act(() => useChatStore.getState().setCursor(CHAT_ID, "older-cursor"));
    (listMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [makeMessage(MESSAGE_ID, "Hello")], nextCursor: "cursor-2" },
    });
    await transport.pollChatNow();

    expect(useChatStore.getState().cursorByChat[CHAT_ID]).toBe("older-cursor");
    transport.disconnect();
  });

  it("keeps socket listeners when the selected chat changes", async () => {
    jest.useFakeTimers();
    (sendMessageAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { ...makeMessage(MESSAGE_ID, "Hello"), clientId: "client-2" },
    });
    act(() => useChatStore.getState().setSelectedChat(CHAT));

    view = render(createElement(ChatSyncProvider, null, "child"));
    const transport = getChatSocket();
    const received: unknown[] = [];
    const unsubscribe = transport.on("message:receive", (message) => received.push(message));

    act(() => {
      useChatStore.getState().setSelectedChat({ ...CHAT, id: OTHER_CHAT_ID });
    });

    expect(getSocket()).toBe(transport);
    await act(async () => {
      getChatSocket().emit("message:sent", {
        chatId: CHAT_ID,
        body: "Hello",
        senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
        clientId: "client-2",
      });
    });

    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ id: MESSAGE_ID });
    unsubscribe();
  });
});
