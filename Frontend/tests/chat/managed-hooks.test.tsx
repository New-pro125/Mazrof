import { act, renderHook } from "@testing-library/react";

import {
  createGroupAction,
  deleteChatAction,
  listMembersAction,
  setChatSelfDestructAction,
} from "@/features/chat/actions/managed-chats";
import { useChatStore } from "@/features/chat/client/chat-store";
import { useManagedChats } from "@/features/chat/client/managed-chats";

jest.mock("@/features/chat/client/session-expiry", () => ({
  isUnauthorizedResult: jest.fn(() => false),
  handleChatUnauthorized: jest.fn(),
}));
jest.mock("@/features/chat/actions/managed-chats", () => ({
  createGroupAction: jest.fn(),
  deleteChatAction: jest.fn(),
  listMembersAction: jest.fn(),
  subscribeChannelAction: jest.fn(),
  setVisibilityAction: jest.fn(),
  getInviteAction: jest.fn(),
  issueInviteAction: jest.fn(),
  revokeInviteAction: jest.fn(),
  joinByInviteAction: jest.fn(),
  searchMembersAction: jest.fn(),
  addMembersAction: jest.fn(),
  removeMemberAction: jest.fn(),
  setMemberRoleAction: jest.fn(),
  leaveChatAction: jest.fn(),
  setChatMuteAction: jest.fn(),
  setChatSelfDestructAction: jest.fn(),
}));

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const chat = { id: ID, type: "group" as const, title: "Team" };

describe("useManagedChats", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useChatStore.setState({ chats: [], selectedChatRoom: null, messagesByChat: {} });
  });

  it("adds and selects a newly created chat", async () => {
    (createGroupAction as jest.Mock).mockResolvedValue({ ok: true, data: chat });
    const { result } = renderHook(() => useManagedChats());
    await act(async () => {
      await result.current.createGroup({ title: "Team", members: [] });
    });
    expect(useChatStore.getState().chats).toEqual([chat]);
    expect(useChatStore.getState().selectedChatRoom).toEqual(chat);
    expect(result.current.pending).toBe(false);
  });

  it("leaves store state unchanged when a mutation fails", async () => {
    (createGroupAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "FORBIDDEN", message: "No" },
    });
    const { result } = renderHook(() => useManagedChats());
    await act(async () => {
      await result.current.createGroup({ title: "Team", members: [] });
    });
    expect(useChatStore.getState().chats).toEqual([]);
    expect(useChatStore.getState().selectedChatRoom).toBeNull();
  });

  it("removes the chat and its cached data on delete", async () => {
    useChatStore.setState({
      chats: [chat as never],
      selectedChatRoom: chat as never,
      messagesByChat: { [ID]: [] },
      cursorByChat: { [ID]: null },
      watermarkByChat: { [ID]: { chatId: ID, lastReadMessageId: null, lastReadAt: null } },
      previousChatRoom: chat as never,
    });
    (deleteChatAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    const { result } = renderHook(() => useManagedChats());
    await act(async () => {
      await result.current.deleteChat(ID);
    });
    const state = useChatStore.getState();
    expect(state.chats).toEqual([]);
    expect(state.selectedChatRoom).toBeNull();
    expect(state.previousChatRoom).toBeNull();
    expect(state.messagesByChat[ID]).toBeUndefined();
    expect(state.cursorByChat[ID]).toBeUndefined();
    expect(state.watermarkByChat[ID]).toBeUndefined();
  });

  it("loads members for a selected chat", async () => {
    (listMembersAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
    const { result } = renderHook(() => useManagedChats(ID));
    await act(async () => {
      await result.current.refreshMembers();
    });
    expect(listMembersAction).toHaveBeenCalledWith({ chatId: ID });
    expect(result.current.members).toEqual([]);
  });

  it("updates the chat self-destruct preset after saving", async () => {
    useChatStore.setState({
      chats: [{ ...chat, selfDestructPreset: "24h" } as never],
      selectedChatRoom: null,
      messagesByChat: {},
    });
    (setChatSelfDestructAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { preset: "7d" },
    });
    const { result } = renderHook(() => useManagedChats(ID));
    await act(async () => {
      await result.current.setSelfDestruct(ID, "7d");
    });
    expect(setChatSelfDestructAction).toHaveBeenCalledWith({ chatId: ID, preset: "7d" });
    expect(useChatStore.getState().getChat(ID)?.selfDestructPreset).toBe("7d");
  });

  it("keeps pending true until the last overlapping action settles", async () => {
    let releaseFirst: (value: unknown) => void = () => {};
    let releaseSecond: (value: unknown) => void = () => {};
    const first = new Promise<unknown>((resolve) => {
      releaseFirst = resolve;
    });
    const second = new Promise<unknown>((resolve) => {
      releaseSecond = resolve;
    });
    (createGroupAction as jest.Mock).mockReturnValue(first);
    (deleteChatAction as jest.Mock).mockReturnValue(second);
    const { result } = renderHook(() => useManagedChats());

    let firstRun: Promise<unknown> = Promise.resolve();
    let secondRun: Promise<unknown> = Promise.resolve();
    act(() => {
      firstRun = result.current.createGroup({ title: "Team", members: [] });
      secondRun = result.current.deleteChat(ID);
    });
    expect(result.current.pending).toBe(true);

    await act(async () => {
      releaseFirst({ ok: true, data: chat });
      await firstRun;
    });
    expect(result.current.pending).toBe(true);

    await act(async () => {
      releaseSecond({ ok: true, data: null });
      await secondRun;
    });
    expect(result.current.pending).toBe(false);
  });
});
