import { render, screen } from "@testing-library/react";

import { ChatLayout } from "@/features/chat";
import { useChatStore } from "@/features/chat/client/chat-store";

const mockRefreshPinnedMessages = jest.fn();

jest.mock("../../client/hooks", () => ({
  useChatActions: () => ({
    loadOlder: jest.fn(),
    refreshPinnedMessages: mockRefreshPinnedMessages,
  }),
  useMessages: jest.fn(),
}));
jest.mock("@/shared/client/session", () => ({ useSession: jest.fn(() => ({ id: "viewer-1" })) }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const chat = {
  id: CHAT_ID,
  type: "direct" as const,
  visibility: null,
  description: null,
  title: null,
  unreadCount: 0,
  participants: [],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:30:00.000Z",
};

describe("ChatLayout", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Element.prototype.scrollIntoView = jest.fn();
    useChatStore.setState({
      selectedChatRoom: chat,
      cursorByChat: { [CHAT_ID]: "cursor-2" },
      focusMessageByChat: {},
    });
  });

  it("maps backend media into presentational fields and offers older-page loading", () => {
    const { useMessages } = jest.requireMock("../../client/hooks") as { useMessages: jest.Mock };
    useMessages.mockReturnValue([
      {
        id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
        chatId: CHAT_ID,
        senderId: "viewer-1",
        type: "media",
        body: null,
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
        media: {
          mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
          kind: "document",
          contentType: "application/pdf",
          sizeBytes: 1024,
          caption: "notes.pdf",
          durationMs: null,
          width: null,
          height: null,
          downloadUrl: "https://cdn.test/notes.pdf",
          expiresAt: "2026-11-29T10:05:00.000Z",
        },
        mentions: [],
      },
    ]);

    render(<ChatLayout />);

    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
    expect(screen.getByText("Load older messages")).toBeInTheDocument();
  });

  it("marks and scrolls to a highlighted message", () => {
    const { useMessages } = jest.requireMock("../../client/hooks") as { useMessages: jest.Mock };
    useMessages.mockReturnValue([
      {
        id: MESSAGE_ID,
        chatId: CHAT_ID,
        senderId: "viewer-1",
        type: "text",
        body: "Jump target",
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
      },
    ]);

    render(<ChatLayout highlightedMessageId={MESSAGE_ID} />);

    const row = screen.getByTestId(`message-row-${MESSAGE_ID}`);
    expect(row).toHaveClass("ring-2");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("scrolls to a pending mention focus once its message is loaded", () => {
    const { useMessages } = jest.requireMock("../../client/hooks") as { useMessages: jest.Mock };
    useMessages.mockReturnValue([
      {
        id: MESSAGE_ID,
        chatId: CHAT_ID,
        senderId: "viewer-1",
        type: "text",
        body: "Mention target",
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
      },
    ]);
    useChatStore.setState({ focusMessageByChat: { [CHAT_ID]: MESSAGE_ID } });

    render(<ChatLayout />);

    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(useChatStore.getState().focusMessageByChat[CHAT_ID]).toBeNull();
  });
});
