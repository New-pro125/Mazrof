import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { GroupDropDownMenu } from "@/features/groups";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
  const addMembers = jest.fn();
  const leaveChat = jest.fn();
  return {
    __mockAddMembers: addMembers,
    __mockLeaveChat: leaveChat,
    SelfDestructDialog: ({ chatId, isOpen }: { chatId: string; isOpen: boolean }) => (
      <div data-testid="self-destruct-dialog" data-chat-id={chatId} data-open={String(isOpen)} />
    ),
    useManagedChats: () => ({
      members: [],
      addMembers,
      refreshMembers: jest.fn(),
      removeMember: jest.fn(),
      setMemberRole: jest.fn(),
      leaveChat,
      deleteChat: jest.fn(),
      setMute: jest.fn(),
      setVisibility: jest.fn(),
      searchMemberRefs: jest.fn(),
      issueInvite: jest.fn(),
      revokeInvite: jest.fn(),
      invite: null,
    }),
  };
});

const { __mockAddMembers: mockAddMembers, __mockLeaveChat: mockLeaveChat } =
  jest.requireMock("@/features/chat");

jest.mock("../ui/containers/add-member", () => ({
  AddMember: ({ isOpen, onClose }: { chatId: string; isOpen: boolean; onClose: () => void }) => (
    <div data-testid="add-member" data-open={isOpen}>
      {isOpen && <button onClick={onClose}>Close</button>}
    </div>
  ),
}));

jest.mock("../ui/containers/group-settings", () => ({
  GroupSettings: ({
    isOpen,
    onClose,
  }: {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
  }) => (
    <div data-testid="group-settings" data-open={isOpen}>
      {isOpen && <button onClick={onClose}>Close</button>}
    </div>
  ),
}));

jest.mock("../ui/containers/group-members-list", () => ({
  GroupMembersDialog: ({
    isOpen,
    onClose,
  }: {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
  }) => (
    <div data-testid="members-list" data-open={isOpen}>
      {isOpen && <button onClick={onClose}>Close</button>}
    </div>
  ),
}));

jest.mock("../ui/containers/mute-notification", () => ({
  MuteNotification: ({
    isOpen,
    onClose,
  }: {
    chatId: string;
    isOpen: boolean;
    onClose: () => void;
  }) => (
    <div data-testid="mute-notification" data-open={isOpen}>
      {isOpen && <button onClick={onClose}>Close</button>}
    </div>
  ),
}));

jest.mock("../ui/containers/delete-member", () => ({
  DeleteMember: ({ isOpen }: { chatId: string; isOpen: boolean }) => (
    <div data-testid="delete-member" data-open={isOpen} />
  ),
}));

jest.mock("../ui/containers/delete-group", () => ({
  DeleteGroup: ({ isOpen }: { chatId: string; isOpen: boolean }) => (
    <div data-testid="delete-group" data-open={isOpen} />
  ),
}));

jest.mock("../ui/containers/edit-member", () => ({
  EditMember: ({ isOpen }: { chatId: string; isOpen: boolean }) => (
    <div data-testid="edit-member" data-open={isOpen} />
  ),
}));

jest.mock("../ui/containers/leave-group", () => ({
  LeaveGroup: ({ isOpen }: { chatId: string; isOpen: boolean }) => (
    <div data-testid="leave-group" data-open={isOpen} />
  ),
}));

jest.mock("@/shared/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dropdown-menu">{children}</div>
  ),
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="dropdown-content">{children}</div>
  ),
  DropdownMenuItem: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
  }) => (
    <div onClick={onClick} data-testid="dropdown-item">
      {children}
    </div>
  ),
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => (
    <button data-testid="dropdown-trigger">{children}</button>
  ),
}));

describe("GroupDropDownMenu", () => {
  beforeEach(() => jest.clearAllMocks());

  it("renders the dropdown trigger", () => {
    render(<GroupDropDownMenu chatId={CHAT_ID} role="admin" />);
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("opens management dialogs for an owner", async () => {
    const user = userEvent.setup();
    render(<GroupDropDownMenu chatId={CHAT_ID} role="owner" />);
    await user.click(screen.getByText(/add (member|subscriber)/i));
    expect(screen.getByTestId(/add-(member|subscriber)/i)).toBeInTheDocument();
  });

  it("hides management actions from an admin while keeping member actions", () => {
    render(<GroupDropDownMenu chatId={CHAT_ID} role="admin" />);
    expect(screen.queryByText("Add Member")).not.toBeInTheDocument();
    expect(screen.queryByText("Edit Member")).not.toBeInTheDocument();
    expect(screen.queryByText("Delete Member")).not.toBeInTheDocument();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
    expect(screen.queryByText("Delete Group")).not.toBeInTheDocument();
    expect(screen.queryByText("Send Announcement")).not.toBeInTheDocument();
    expect(screen.getByText("List of Group Members")).toBeInTheDocument();
    expect(screen.getByText("Mute Notifications")).toBeInTheDocument();
    expect(screen.getByText("Leave Group")).toBeInTheDocument();
  });

  it("does not offer an owner to leave the group", () => {
    render(<GroupDropDownMenu chatId={CHAT_ID} role="owner" />);
    expect(screen.getByText("Add Member")).toBeInTheDocument();
    expect(screen.queryByText("Leave Group")).not.toBeInTheDocument();
  });

  it("hides owner and admin actions from a member", () => {
    render(<GroupDropDownMenu chatId={CHAT_ID} role="member" />);
    expect(screen.queryByText(/add (member|subscriber)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/delete (group|channel)/i)).not.toBeInTheDocument();
  });

  it("shows member actions to a channel subscriber", () => {
    render(<GroupDropDownMenu chatId={CHAT_ID} role="subscriber" />);
    expect(screen.getByText(/list of (group )?(channel )?members/i)).toBeInTheDocument();
    expect(screen.queryByText(/add subscriber/i)).not.toBeInTheDocument();
  });

  it("does not offer self-join to a viewer with no role", () => {
    render(<GroupDropDownMenu chatId={CHAT_ID} role="none" />);
    expect(screen.queryByText(/join (group|channel)/i)).not.toBeInTheDocument();
    expect(mockAddMembers).not.toHaveBeenCalled();
    expect(mockLeaveChat).not.toHaveBeenCalled();
  });

  it("opens the self-destruct dialog for a member", async () => {
    const user = userEvent.setup();
    render(<GroupDropDownMenu chatId={CHAT_ID} role="member" />);

    expect(screen.getByTestId("self-destruct-dialog")).toHaveAttribute("data-open", "false");

    await user.click(screen.getByText("Self-destruct"));

    expect(screen.getByTestId("self-destruct-dialog")).toHaveAttribute("data-open", "true");
    expect(screen.getByTestId("self-destruct-dialog")).toHaveAttribute("data-chat-id", CHAT_ID);
  });
});
