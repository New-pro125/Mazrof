import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PinnedMessage } from "@/features/chat";
import { listPinnedMessagesAction } from "@/features/chat/actions/chats";
import { useChatStore } from "@/features/chat/client/chat-store";

jest.mock("@/features/chat/actions/chats", () => ({
  listPinnedMessagesAction: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const OTHER_MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const pinnedAt = "2026-12-02T10:00:00.000Z";
const expiresAt = "2026-12-09T10:00:00.000Z";

function message(id: string, body: string) {
  return {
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
    createdAt: "2026-12-02T09:59:00.000Z",
    readAt: null,
    pinnedAt,
    pinExpiresAt: expiresAt,
    media: null,
    mentions: [],
  };
}

function selectChat() {
  useChatStore.setState({
    selectedChatRoom: {
      id: CHAT_ID,
      type: "direct",
      visibility: "private",
      description: null,
      title: null,
      unreadCount: 0,
      participants: [],
      createdAt: "2026-12-02T09:00:00.000Z",
      updatedAt: "2026-12-02T09:00:00.000Z",
    },
    pinnedByChat: {},
    messagesByChat: {},
  });
}

describe("PinnedMessage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    selectChat();
  });

  it("loads pins for the selected chat and renders the latest one", async () => {
    const latest = message(MESSAGE_ID, "First pinned");
    const older = message(OTHER_MESSAGE_ID, "Second pinned");
    (listPinnedMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: [latest, older],
    });

    render(<PinnedMessage />);

    await waitFor(() => {
      expect(listPinnedMessagesAction).toHaveBeenCalledWith({ chatId: CHAT_ID });
    });
    const bar = await screen.findByTestId("pinned-messages-bar");
    expect(bar).toHaveTextContent("Pinned message");
    expect(bar).toHaveTextContent("First pinned");
    expect(bar).toHaveTextContent("2");
    expect(useChatStore.getState().pinnedByChat[CHAT_ID]).toEqual([latest, older]);
  });

  it("jumps to the latest pinned message", async () => {
    const user = userEvent.setup();
    const latest = message(MESSAGE_ID, "First pinned");
    (listPinnedMessagesAction as jest.Mock).mockResolvedValue({ ok: true, data: [latest] });
    const onJumpToMessage = jest.fn();

    render(<PinnedMessage onJumpToMessage={onJumpToMessage} />);

    await user.click(await screen.findByTestId("pinned-message-latest"));
    expect(onJumpToMessage).toHaveBeenCalledWith(MESSAGE_ID);
  });

  it("renders nothing when the chat has no pinned messages", async () => {
    (listPinnedMessagesAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });

    render(<PinnedMessage />);

    await waitFor(() => {
      expect(listPinnedMessagesAction).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("pinned-messages-bar")).not.toBeInTheDocument();
  });

  it("renders nothing when the pin list cannot be loaded", async () => {
    (listPinnedMessagesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "FORBIDDEN", message: "Not a member" },
    });

    render(<PinnedMessage />);

    await waitFor(() => {
      expect(listPinnedMessagesAction).toHaveBeenCalled();
    });
    expect(screen.queryByTestId("pinned-messages-bar")).not.toBeInTheDocument();
  });
});
