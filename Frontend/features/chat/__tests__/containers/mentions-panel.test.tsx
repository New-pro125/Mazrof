import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useChatStore } from "../../client/chat-store";
import { useMentions } from "../../client/use-mentions";
import type { Chat, MentionInboxItem } from "../../domain/chat";
import { MentionsPanel } from "../../ui/containers/mentions-panel";

jest.mock("../../client/use-mentions", () => ({ useMentions: jest.fn() }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const OTHER_MENTION_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82";
const ACTOR_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

const chat: Chat = {
  id: CHAT_ID,
  type: "group",
  visibility: "private",
  description: null,
  title: "Design",
  unreadCount: 0,
  participants: [],
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const mention = (id: string, readAt: string | null = null): MentionInboxItem => ({
  id,
  chatId: CHAT_ID,
  messageId: MESSAGE_ID,
  createdAt: "2026-12-01T10:00:00.000Z",
  readAt,
  mentionedBy: {
    userId: ACTOR_ID,
    username: "alice",
    displayName: "Alice",
    avatarKey: null,
  },
});

const mockMarkOneRead = jest.fn();
const mockMarkLoadedRead = jest.fn();
const mockLoadMore = jest.fn();
const mockOnBack = jest.fn();

function renderPanel() {
  (useMentions as jest.Mock).mockReturnValue({
    mentions: [mention(MENTION_ID), mention(OTHER_MENTION_ID, "2026-12-01T09:30:00.000Z")],
    unreadCount: 1,
    nextCursor: "cursor-2",
    status: "ready",
    error: null,
    loadMore: mockLoadMore,
    markOneRead: mockMarkOneRead,
    markLoadedRead: mockMarkLoadedRead,
  });

  render(<MentionsPanel onBack={mockOnBack} />);
}

describe("MentionsPanel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockMarkOneRead.mockResolvedValue({
      ok: true,
      data: { id: MENTION_ID, readAt: "2026-12-01T10:01:00.000Z" },
    });
    mockMarkLoadedRead.mockResolvedValue({ ok: true, data: 1 });
    useChatStore.setState({
      chats: [chat],
      selectedChatRoom: null,
      previousChatRoom: null,
      focusMessageByChat: {},
    });
  });

  it("renders the unread count, mention rows, paging, and bulk action", () => {
    renderPanel();

    expect(screen.getByRole("heading", { name: "Mentions" })).toBeInTheDocument();
    expect(screen.getByText("1 unread")).toBeInTheDocument();
    const unreadRow = screen.getByTestId(`mention-${MENTION_ID}`);
    const readRow = screen.getByTestId(`mention-${OTHER_MENTION_ID}`);
    expect(within(unreadRow).getByText("Alice")).toBeInTheDocument();
    expect(within(unreadRow).getByText("Unread")).toBeInTheDocument();
    expect(within(readRow).getByText("Read")).toBeInTheDocument();
    expect(within(unreadRow).getByText("Design")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load more" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all read" })).toBeInTheDocument();
  });

  it("marks a mention read, selects its chat, and requests message focus", async () => {
    renderPanel();

    fireEvent.click(screen.getByTestId(`mention-${MENTION_ID}`));

    await waitFor(() => expect(mockMarkOneRead).toHaveBeenCalledWith(MENTION_ID));
    expect(useChatStore.getState().selectedChatRoom?.id).toBe(CHAT_ID);
    expect(useChatStore.getState().focusMessageByChat[CHAT_ID]).toBe(MESSAGE_ID);
  });

  it("loads the next page and marks loaded unread mentions read", async () => {
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));

    expect(mockLoadMore).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockMarkLoadedRead).toHaveBeenCalledTimes(1));
  });

  it("returns to the chat list through the back control", () => {
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Back to chats" }));

    expect(mockOnBack).toHaveBeenCalledTimes(1);
  });

  it("renders loading and empty states", () => {
    (useMentions as jest.Mock).mockReturnValue({
      mentions: [],
      unreadCount: 0,
      nextCursor: null,
      status: "loading",
      error: null,
      loadMore: mockLoadMore,
      markOneRead: mockMarkOneRead,
      markLoadedRead: mockMarkLoadedRead,
    });

    const { rerender } = render(<MentionsPanel />);
    expect(screen.getByText("Loading mentions...")).toBeInTheDocument();

    (useMentions as jest.Mock).mockReturnValue({
      mentions: [],
      unreadCount: 0,
      nextCursor: null,
      status: "ready",
      error: null,
      loadMore: mockLoadMore,
      markOneRead: mockMarkOneRead,
      markLoadedRead: mockMarkLoadedRead,
    });
    rerender(<MentionsPanel />);

    expect(screen.getByText("No mentions yet")).toBeInTheDocument();
  });
});
