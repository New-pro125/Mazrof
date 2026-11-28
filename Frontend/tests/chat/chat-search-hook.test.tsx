import { act, renderHook } from "@testing-library/react";

import { searchMessagesAction } from "@/features/chat/actions/chats";
import { useChatStore } from "@/features/chat/client/chat-store";
import {
  handleChatUnauthorized,
  isUnauthorizedResult,
} from "@/features/chat/client/session-expiry";
import { useChatSearch } from "@/features/chat/client/use-chat-search";
import { toast } from "@/shared/client/use-toast";

jest.mock("@/features/chat/actions/chats", () => ({ searchMessagesAction: jest.fn() }));
jest.mock("@/features/chat/client/session-expiry", () => ({
  isUnauthorizedResult: jest.fn(() => false),
  handleChatUnauthorized: jest.fn(),
}));
jest.mock("@/shared/client/use-toast", () => ({ toast: jest.fn() }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const OTHER_CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const FIRST_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const SECOND_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const CURSOR = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82";

function message(id: string, body: string) {
  return {
    id,
    clientId: undefined,
    chatId: CHAT_ID,
    senderId: OTHER_CHAT_ID,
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
  };
}

describe("useChatSearch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useChatStore.setState({ messagesByChat: {} });
  });

  it("submits a trimmed query and stores the first page", async () => {
    (searchMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [message(FIRST_ID, "hello")], nextCursor: CURSOR },
    });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("  hello  "));
    await act(async () => {
      await result.current.submit();
    });

    expect(searchMessagesAction).toHaveBeenCalledWith({ chatId: CHAT_ID, q: "hello" });
    expect(result.current.isOpen).toBe(true);
    expect(result.current.status).toBe("ready");
    expect(result.current.results.map((item) => item.id)).toEqual([FIRST_ID]);
    expect(result.current.nextCursor).toBe(CURSOR);
  });

  it("appends deduplicated results on loadMore", async () => {
    (searchMessagesAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [message(FIRST_ID, "hello")], nextCursor: CURSOR },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          items: [message(FIRST_ID, "hello"), message(SECOND_ID, "second")],
          nextCursor: null,
        },
      });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });
    await act(async () => {
      await result.current.loadMore();
    });

    expect(searchMessagesAction).toHaveBeenLastCalledWith({
      chatId: CHAT_ID,
      q: "hello",
      cursor: CURSOR,
    });
    expect(result.current.results.map((item) => item.id)).toEqual([FIRST_ID, SECOND_ID]);
    expect(result.current.nextCursor).toBeNull();
  });

  it("uses the submitted query for pagination after the header input changes", async () => {
    (searchMessagesAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [message(FIRST_ID, "hello")], nextCursor: CURSOR },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [message(SECOND_ID, "second")], nextCursor: null },
      });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });
    act(() => result.current.setQuery("goodbye"));
    await act(async () => {
      await result.current.loadMore();
    });

    expect(searchMessagesAction).toHaveBeenLastCalledWith({
      chatId: CHAT_ID,
      q: "hello",
      cursor: CURSOR,
    });
  });

  it("ignores a response that arrives after the chat changes", async () => {
    let release: (value: unknown) => void = () => {};
    const pending = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    (searchMessagesAction as jest.Mock).mockReturnValue(pending);
    const { result, rerender } = renderHook(({ chatId }) => useChatSearch(chatId), {
      initialProps: { chatId: CHAT_ID },
    });

    act(() => result.current.setQuery("hello"));
    let firstRun: Promise<void> = Promise.resolve();
    act(() => {
      firstRun = result.current.submit();
    });
    rerender({ chatId: OTHER_CHAT_ID });

    await act(async () => {
      release({ ok: true, data: { items: [message(FIRST_ID, "hello")], nextCursor: null } });
      await firstRun;
    });

    expect(result.current.results).toEqual([]);
    expect(result.current.status).toBe("idle");
  });

  it("ignores an in-flight submit after the search is closed", async () => {
    let release: (value: unknown) => void = () => {};
    const pending = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    (searchMessagesAction as jest.Mock).mockReturnValue(pending);
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    let submitRun: Promise<void> = Promise.resolve();
    act(() => {
      submitRun = result.current.submit();
    });
    act(() => result.current.close());

    await act(async () => {
      release({ ok: true, data: { items: [message(FIRST_ID, "hello")], nextCursor: CURSOR } });
      await submitRun;
    });

    expect(result.current.isOpen).toBe(false);
    expect(result.current.status).toBe("idle");
    expect(result.current.results).toEqual([]);
    expect(result.current.nextCursor).toBeNull();
  });

  it("ignores an in-flight page load after jumping to a loaded message", async () => {
    useChatStore.setState({ messagesByChat: { [CHAT_ID]: [message(FIRST_ID, "hello")] } });
    let release: (value: unknown) => void = () => {};
    const pending = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    (searchMessagesAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [message(FIRST_ID, "hello")], nextCursor: CURSOR },
      })
      .mockReturnValueOnce(pending);
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });
    let loadRun: Promise<void> = Promise.resolve();
    act(() => {
      loadRun = result.current.loadMore();
    });
    act(() => result.current.jumpTo(FIRST_ID));

    await act(async () => {
      release({ ok: true, data: { items: [message(SECOND_ID, "second")], nextCursor: null } });
      await loadRun;
    });

    expect(result.current.status).toBe("idle");
    expect(result.current.highlightedMessageId).toBe(FIRST_ID);
    expect(result.current.results.map((item) => item.id)).toEqual([FIRST_ID]);
  });

  it("jumps to loaded messages and notes unloaded ones", () => {
    useChatStore.setState({ messagesByChat: { [CHAT_ID]: [message(FIRST_ID, "hello")] } });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.jumpTo(FIRST_ID));
    expect(result.current.isOpen).toBe(false);
    expect(result.current.highlightedMessageId).toBe(FIRST_ID);

    act(() => result.current.jumpTo(SECOND_ID));
    expect(result.current.isOpen).toBe(false);
    expect(result.current.outsideLoadedIds).toEqual([SECOND_ID]);
  });

  it("shows a retryable error and toasts rate limits", async () => {
    (isUnauthorizedResult as jest.Mock).mockReturnValue(false);
    (searchMessagesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "CONFLICT", message: "Slow down" },
    });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("Search is temporarily unavailable. Please try again.");
    expect(toast).toHaveBeenCalledTimes(1);
    expect(handleChatUnauthorized).not.toHaveBeenCalled();
  });

  it("maps unavailable-chat errors without toasting", async () => {
    (isUnauthorizedResult as jest.Mock).mockReturnValue(false);
    (searchMessagesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "NOT_CHAT_MEMBER", message: "No" },
    });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.error).toBe("Search is unavailable for this chat.");
    expect(toast).not.toHaveBeenCalled();
  });
});
