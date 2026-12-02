import { render, screen } from "@testing-library/react";

import { ManagedChatRoom, useChatSearch } from "@/features/chat";
import { PersonalChat } from "@/features/personal-chats";

jest.mock("@/features/chat", () => ({
  ...jest.requireActual("@/features/chat"),
  ChatSearchResults: () => <div data-testid="results" />,
  displayNameFor: jest.fn(() => "Bob"),
  useChatSearch: jest.fn(),
  useChatStore: jest.fn((selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: null }),
  ),
  useDraftSync: jest.fn(),
  useManagedChats: jest.fn(() => ({ members: [] })),
}));
jest.mock("../../ui/containers/info-chat-bar", () => {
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
  return { InfoChatBar: MockInfoChatBar };
});
jest.mock("../../ui/containers/chat-layout", () => ({
  ChatLayout: ({ highlightedMessageId }: { highlightedMessageId?: string | null }) => (
    <div data-testid="history" data-highlight={highlightedMessageId ?? ""} />
  ),
}));
jest.mock("../../ui/components/chat-search-results", () => ({
  ChatSearchResults: () => <div data-testid="results" />,
}));
jest.mock("../../ui/containers/input-message/uploading-alert", () => ({
  UploadingAlert: () => <div />,
}));
jest.mock("../../ui/containers/input-message/input-message", () => ({
  InputMessage: () => <div />,
}));
jest.mock("../../ui/containers/managed-composer", () => ({
  ManagedComposer: () => <div />,
}));
jest.mock("../../client/use-chat-search", () => ({ useChatSearch: jest.fn() }));
jest.mock("../../client/chat-store", () => ({
  useChatStore: jest.fn((selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: null }),
  ),
}));
jest.mock("../../client/managed-chats", () => ({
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

const storeMocks = () => {
  const barrel = jest.requireMock("@/features/chat") as { useChatStore: jest.Mock };
  const local = jest.requireMock("../../client/chat-store") as { useChatStore: jest.Mock };
  return [barrel.useChatStore, local.useChatStore];
};

const searchMocks = () => {
  const barrel = jest.requireMock("@/features/chat") as { useChatSearch: jest.Mock };
  const local = jest.requireMock("../../client/use-chat-search") as { useChatSearch: jest.Mock };
  return [barrel.useChatSearch, local.useChatSearch, useChatSearch as jest.Mock];
};

describe("chat room search wiring", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const mock of searchMocks()) mock.mockReturnValue(controller);
    for (const mock of storeMocks()) {
      mock.mockImplementation((selector: (state: unknown) => unknown) =>
        selector({
          selectedChatRoom: {
            id: CHAT_ID,
            type: "direct",
            participants: [],
          },
        }),
      );
    }
  });

  it("shows history while search is idle and results when loaded", () => {
    const { rerender } = render(<PersonalChat />);
    expect(screen.getByTestId("history")).toBeInTheDocument();
    expect(screen.queryByTestId("results")).not.toBeInTheDocument();

    for (const mock of searchMocks()) {
      mock.mockReturnValue({ ...controller, status: "ready", isOpen: true });
    }
    rerender(<PersonalChat />);
    expect(screen.getByTestId("results")).toBeInTheDocument();
    expect(screen.queryByTestId("history")).not.toBeInTheDocument();
  });

  it("passes a highlight id through to history", () => {
    for (const mock of searchMocks()) {
      mock.mockReturnValue({
        ...controller,
        highlightedMessageId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
      });
    }
    render(<PersonalChat />);
    expect(screen.getByTestId("history")).toHaveAttribute(
      "data-highlight",
      "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
    );
  });

  it("disables search in secret chats", () => {
    for (const mock of storeMocks()) {
      mock.mockImplementation((selector: (state: unknown) => unknown) =>
        selector({
          selectedChatRoom: {
            id: CHAT_ID,
            type: "secret",
            participants: [],
          },
        }),
      );
    }

    render(<PersonalChat />);
    expect(screen.getByTestId("info-bar")).toHaveAttribute("data-disabled", "true");
    expect(screen.getByTestId("info-bar")).toHaveAttribute(
      "data-reason",
      "Search is unavailable in secret chats",
    );
  });

  it("wires managed group rooms to the same search controller", () => {
    render(<ManagedChatRoom chatType="group" groupMenu={() => <div />} />);
    const localSearch = jest.requireMock("../../client/use-chat-search") as {
      useChatSearch: jest.Mock;
    };
    expect(localSearch.useChatSearch).toHaveBeenCalledWith(CHAT_ID);
    expect(screen.getByTestId("history")).toBeInTheDocument();
  });
});
