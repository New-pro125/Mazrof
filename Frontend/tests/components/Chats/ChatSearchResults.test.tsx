import { fireEvent, render, screen } from "@testing-library/react";

import ChatSearchResults from "@/components/Chats/ChatSearchResults";
import type { ChatParticipant, Message } from "@/features/chat";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const SENDER_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const FIRST_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const SECOND_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";

const participants: ChatParticipant[] = [
  { userId: SENDER_ID, username: "bob01", displayName: "Bob", avatarKey: null },
];

function message(id: string, body: string | null): Message {
  return {
    id,
    chatId: CHAT_ID,
    senderId: SENDER_ID,
    type: body ? "text" : "media",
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
    media: body
      ? null
      : {
          mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
          kind: "document",
          contentType: "application/pdf",
          sizeBytes: 12,
          caption: "notes.pdf",
          durationMs: null,
          width: null,
          height: null,
          downloadUrl: "https://cdn.test/notes.pdf",
          expiresAt: "2026-11-29T10:05:00.000Z",
        },
    mentions: [],
  };
}

const baseProps = {
  nextCursor: null,
  status: "ready" as const,
  error: null,
  outsideLoadedIds: [],
  participants,
  viewerId: "viewer-1",
  onLoadMore: jest.fn(),
  onSelect: jest.fn(),
};

describe("ChatSearchResults", () => {
  beforeEach(() => jest.clearAllMocks());

  it("renders text and media-caption results with sender names", () => {
    render(
      <ChatSearchResults
        {...baseProps}
        results={[message(FIRST_ID, "hello"), message(SECOND_ID, null)]}
      />,
    );

    expect(screen.getByText("hello")).toBeInTheDocument();
    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("Bob")).toHaveLength(2);
  });

  it("renders empty and error states", () => {
    const { rerender } = render(<ChatSearchResults {...baseProps} results={[]} />);
    expect(screen.getByText("No messages found.")).toBeInTheDocument();

    rerender(
      <ChatSearchResults
        {...baseProps}
        results={[]}
        status="error"
        error="Search failed. Please try again."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Search failed");
  });

  it("keeps loaded results and retry controls visible when a later page fails", () => {
    const onLoadMore = jest.fn();
    render(
      <ChatSearchResults
        {...baseProps}
        results={[message(FIRST_ID, "hello")]}
        nextCursor="018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82"
        status="error"
        error="Search failed. Please try again."
        onLoadMore={onLoadMore}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Search failed");
    expect(screen.getByText("hello")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Load more results/i }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it("offers load-more and marks out-of-loaded-page results", () => {
    const onLoadMore = jest.fn();
    const onSelect = jest.fn();
    render(
      <ChatSearchResults
        {...baseProps}
        results={[message(FIRST_ID, "hello")]}
        nextCursor="018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82"
        outsideLoadedIds={[FIRST_ID]}
        onLoadMore={onLoadMore}
        onSelect={onSelect}
      />,
    );

    expect(screen.getByText("Outside loaded history.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Load more results/i }));
    fireEvent.click(screen.getByRole("button", { name: /Bob.*hello/i }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(FIRST_ID);
  });
});
