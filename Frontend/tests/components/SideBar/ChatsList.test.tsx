import { fireEvent, render, screen } from "@testing-library/react";

import ChatList from "@/components/SideBar/ChatsList";

const setSelectedChat = jest.fn();

jest.mock("@/features/chat", () => ({
  useChats: jest.fn(),
  useChatStore: jest.fn((selector: (state: unknown) => unknown) =>
    selector({
      chats: [],
      selectedChatRoom: null,
      messagesByChat: {},
      setSelectedChat,
    }),
  ),
  displayNameFor: jest.fn(() => "John Doe"),
  isTombstone: jest.fn(() => false),
}));
jest.mock("@/shared/client/session", () => ({ useSession: jest.fn(() => ({ id: "viewer-1" })) }));
jest.mock("../../../components/SideBar/Avatar", () => ({
  __esModule: true,
  default: ({ name }: { name: string }) => <div data-testid={`avatar-mock-${name}`}>Avatar</div>,
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const chats = [
  {
    id: CHAT_ID,
    type: "direct" as const,
    visibility: null,
    description: null,
    title: null,
    unreadCount: 2,
    participants: [],
    createdAt: "2026-11-28T10:00:00.000Z",
    updatedAt: "2026-11-28T10:30:00.000Z",
  },
];

describe("ChatList", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const { useChats } = jest.requireMock("@/features/chat") as { useChats: jest.Mock };
    useChats.mockReturnValue(chats);
  });

  it("renders backend chat data and selects by UUID", () => {
    render(<ChatList />);

    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("2026-11-28T10:30:00.000Z")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    fireEvent.click(screen.getByText("John Doe"));
    expect(setSelectedChat).toHaveBeenCalledWith(chats[0]);
  });
});
