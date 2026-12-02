import { act, renderHook, waitFor } from "@testing-library/react";

import { deleteDraftAction, getDraftAction, saveDraftAction } from "../../actions/chats";
import { useChatStore } from "../../client/chat-store";
import { useInputTextMessage } from "../../client/input-message-store";
import { useDraftSync } from "../../client/use-draft";

jest.mock("../../actions/chats", () => ({
  deleteDraftAction: jest.fn(),
  getDraftAction: jest.fn(),
  saveDraftAction: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const OTHER_CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const SECRET_CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7d";
const GROUP_CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7e";

describe("useDraftSync", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    useInputTextMessage.setState({ textMessage: "" });
    useChatStore.setState({
      selectedChatRoom: { id: CHAT_ID, type: "direct" } as any,
    });
    (getDraftAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    (saveDraftAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { body: "hello", updatedAt: "2026-12-01T00:00:00.000Z" },
    });
    (deleteDraftAction as jest.Mock).mockResolvedValue({ ok: true, data: undefined });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("loads an existing draft for the selected cloud chat", async () => {
    (getDraftAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { body: "saved draft", updatedAt: "2026-12-01T00:00:00.000Z" },
    });

    renderHook(() => useDraftSync());

    await waitFor(() => {
      expect(useInputTextMessage.getState().textMessage).toBe("saved draft");
    });
    expect(getDraftAction).toHaveBeenCalledWith({ chatId: CHAT_ID });
  });

  it("does not load drafts for secret or managed chats", async () => {
    for (const [id, type] of [
      [SECRET_CHAT_ID, "secret"],
      [GROUP_CHAT_ID, "group"],
    ] as const) {
      jest.clearAllMocks();
      useChatStore.setState({ selectedChatRoom: { id, type } as any });
      const view = renderHook(() => useDraftSync());

      await waitFor(() => {
        expect(getDraftAction).not.toHaveBeenCalled();
      });
      view.unmount();
    }
  });

  it("does not resave an unchanged draft when switching chats", async () => {
    (getDraftAction as jest.Mock).mockImplementation(async ({ chatId }: { chatId: string }) =>
      chatId === CHAT_ID
        ? { ok: true, data: { body: "saved", updatedAt: "2026-12-01T00:00:00.000Z" } }
        : { ok: true, data: null },
    );
    renderHook(() => useDraftSync());
    await waitFor(() => expect(useInputTextMessage.getState().textMessage).toBe("saved"));

    act(() => {
      useChatStore.setState({
        selectedChatRoom: { id: OTHER_CHAT_ID, type: "direct" } as any,
      });
    });

    await waitFor(() => {
      expect(getDraftAction).toHaveBeenCalledWith({ chatId: OTHER_CHAT_ID });
    });
    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("does not autosave after the backend rejects draft access", async () => {
    (getDraftAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "FORBIDDEN", message: "E2EE_NOT_ALLOWED" },
    });
    renderHook(() => useDraftSync());
    await waitFor(() => expect(getDraftAction).toHaveBeenCalled());

    act(() => {
      useInputTextMessage.getState().setTextMessage("typed after rejection");
    });
    act(() => {
      jest.advanceTimersByTime(700);
    });

    expect(saveDraftAction).not.toHaveBeenCalled();
  });

  it("persists text typed before the draft load finishes when switching chats", async () => {
    let resolveFirstGet: ((value: unknown) => void) | undefined;
    (getDraftAction as jest.Mock)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirstGet = resolve;
          }),
      )
      .mockResolvedValue({ ok: true, data: null });

    renderHook(() => useDraftSync());
    await waitFor(() => expect(getDraftAction).toHaveBeenCalledWith({ chatId: CHAT_ID }));

    act(() => {
      useInputTextMessage.getState().setTextMessage("quick note");
    });
    act(() => {
      useChatStore.setState({
        selectedChatRoom: { id: OTHER_CHAT_ID, type: "direct" } as any,
      });
    });

    expect(saveDraftAction).toHaveBeenCalledWith({ chatId: CHAT_ID, body: "quick note" });
    await act(async () => {
      resolveFirstGet?.({ ok: true, data: null });
    });
  });

  it("debounces saving a draft when text changes", async () => {
    renderHook(() => useDraftSync());
    await waitFor(() => expect(getDraftAction).toHaveBeenCalled());

    act(() => {
      useInputTextMessage.getState().setTextMessage("hello");
    });

    expect(saveDraftAction).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(700);
    });

    await waitFor(() => {
      expect(saveDraftAction).toHaveBeenCalledWith({ chatId: CHAT_ID, body: "hello" });
    });
  });

  it("deletes the draft immediately when text is cleared", async () => {
    (getDraftAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { body: "saved", updatedAt: "2026-12-01T00:00:00.000Z" },
    });
    renderHook(() => useDraftSync());
    await waitFor(() => expect(useInputTextMessage.getState().textMessage).toBe("saved"));

    act(() => {
      useInputTextMessage.getState().setTextMessage("");
    });

    await waitFor(() => {
      expect(deleteDraftAction).toHaveBeenCalledWith({ chatId: CHAT_ID });
    });
  });
});
