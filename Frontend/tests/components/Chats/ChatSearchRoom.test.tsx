import { render, screen } from "@testing-library/react";

import ManagedChatRoom from "@/components/Chats/ManagedChatRoom";
import PersonalChat from "@/components/PersonalChats/PersonalChat";
import { useChatSearch } from "@/features/chat/client/use-chat-search";

jest.mock("@/components/Chats/InfoChatBar", () => {
  const MockInfoChatBar = ({
    search,
  }: {
    search?: { disabled?: boolean; disabledReason?: string };
  }) => (
    <div
      data-testid="info-bar"
      data-disabled={String(search?.disabled ?? false)}
      data-reason={search?.disabledReason ?? ""}
    />
  );
  function MockPersonalDrop() {
    return <div />;
  }
  MockInfoChatBar.PersonalDrop = MockPersonalDrop;
  return { __esModule: true, default: MockInfoChatBar };
});
jest.mock("@/components/Chats/ChatLayout", () => ({
  __esModule: true,
  default: ({ highlightedMessageId }: { highlightedMessageId?: string | null }) => (
    <div data-testid="history" data-highlight={highlightedMessageId ?? ""} />
  ),
}));
jest.mock("@/components/Chats/ChatSearchResults", () => ({
  __esModule: true,
  default: () => <div data-testid="results" />,
}));
jest.mock("@/components/Chats/InputMessage/UploadingAlert", () => ({
  __esModule: true,
  UploadingAlert: () => <div />,
}));
jest.mock("@/components/Chats/InputMessage/InputMessage", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/components/Chats/ManagedComposer", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/components/Groups/GroupDropDownMenu", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/components/Channels/ChannelDropDownMenu", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/features/chat/client/use-chat-search", () => ({ useChatSearch: jest.fn() }));
jest.mock("@/features/chat", () => ({
  displayNameFor: jest.fn(() => "Bob"),
  useChatStore: jest.fn((selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: null }),
  ),
  useManagedChats: jest.fn(() => ({ members: [] })),
}));
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer-1" }) }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const controller = {
  isOpen: false,
  query: "",
  results: [],
  nextCursor: null,
  status: "idle" as const,
  error: null,
  highlightedMessageId: null,
  outsideLoadedIds: [],
  setQuery: jest.fn(),
  open: jest.fn(),
  close: jest.fn(),
  submit: jest.fn(),
  loadMore: jest.fn(),
  jumpTo: jest.fn(),
  clearHighlight: jest.fn(),
};

describe("chat room search wiring", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useChatSearch as jest.Mock).mockReturnValue(controller);
    const { useChatStore } = jest.requireMock("@/features/chat") as {
      useChatStore: jest.Mock;
    };
    useChatStore.mockImplementation((selector: (state: unknown) => unknown) =>
      selector({
        selectedChatRoom: {
          id: CHAT_ID,
          type: "direct",
          participants: [],
        },
      }),
    );
  });

  it("shows history while search is idle and results when loaded", () => {
    const { rerender } = render(<PersonalChat />);
    expect(screen.getByTestId("history")).toBeInTheDocument();
    expect(screen.queryByTestId("results")).not.toBeInTheDocument();

    (useChatSearch as jest.Mock).mockReturnValue({ ...controller, status: "ready", isOpen: true });
    rerender(<PersonalChat />);
    expect(screen.getByTestId("results")).toBeInTheDocument();
    expect(screen.queryByTestId("history")).not.toBeInTheDocument();
  });

  it("passes a highlight id through to history", () => {
    (useChatSearch as jest.Mock).mockReturnValue({
      ...controller,
      highlightedMessageId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
    });
    render(<PersonalChat />);
    expect(screen.getByTestId("history")).toHaveAttribute(
      "data-highlight",
      "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
    );
  });

  it("disables search in secret chats", () => {
    const { useChatStore } = jest.requireMock("@/features/chat") as {
      useChatStore: jest.Mock;
    };
    useChatStore.mockImplementation((selector: (state: unknown) => unknown) =>
      selector({
        selectedChatRoom: {
          id: CHAT_ID,
          type: "secret",
          participants: [],
        },
      }),
    );

    render(<PersonalChat />);
    expect(screen.getByTestId("info-bar")).toHaveAttribute("data-disabled", "true");
    expect(screen.getByTestId("info-bar")).toHaveAttribute(
      "data-reason",
      "Search is unavailable in secret chats",
    );
  });

  it("wires managed group rooms to the same search controller", () => {
    render(<ManagedChatRoom chatType="group" />);
    expect(useChatSearch).toHaveBeenCalledWith(CHAT_ID);
    expect(screen.getByTestId("history")).toBeInTheDocument();
  });
});
