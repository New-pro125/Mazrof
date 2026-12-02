/* eslint-disable react/display-name */

import { fireEvent, render, screen, within } from "@testing-library/react";

import { useChatStore } from "@/features/chat";

import { SideBar } from "../../ui/containers/side-bar";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/features/settings", () => ({
  useSettingsPageType: () => ({ settingPageName: null }),
}));
jest.mock("../../ui/components/chats-search-bar", () => ({
  ChatsSearchBar: ({ onShowMentions }: { onShowMentions: () => void }) => (
    <button data-testid="open-mentions" onClick={onShowMentions}>
      Mentions
    </button>
  ),
}));
jest.mock("../../ui/containers/chats-list", () => ({
  ChatList: () => <div data-testid="chats-list">Chats List</div>,
}));
jest.mock("../../ui/components/new-chat-button", () => ({
  NewChatButton: () => <div data-testid="new-chat-button">New Chat Button</div>,
}));
jest.mock("@/features/chat/client/use-mentions", () => ({
  useMentions: () => ({
    mentions: [],
    unreadCount: 0,
    nextCursor: null,
    status: "ready",
    error: null,
    loadMore: jest.fn(),
    markOneRead: jest.fn(),
    markLoadedRead: jest.fn(),
  }),
}));

const shellProps = {
  darkMode: false,
  setDarkMode: jest.fn(),
  showContacts: false,
  setShowContacts: jest.fn(),
  showGlobalSearch: false,
  setShowGlobalSearch: jest.fn(),
};

describe("SideBar mentions view", () => {
  beforeEach(() => {
    useChatStore.setState({
      selectedChatRoom: null,
      previousChatRoom: null,
      chats: [],
      messagesByChat: {},
      focusMessageByChat: {},
    });
  });

  it("swaps the chat list for the mentions panel and back", () => {
    render(<SideBar {...shellProps} />);

    expect(screen.getByTestId("chats-list")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("open-mentions"));

    expect(screen.queryByTestId("chats-list")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Mentions" })).toBeInTheDocument();
    expect(screen.queryByTestId("new-chat-button")).not.toBeInTheDocument();

    const panel = screen.getByTestId("mentions-panel");
    fireEvent.click(within(panel).getByRole("button", { name: "Back to chats" }));

    expect(screen.getByTestId("chats-list")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mentions" })).not.toBeInTheDocument();
  });
});
