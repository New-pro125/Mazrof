import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ChannelDropDownMenu from "@/components/Channels/ChannelDropDownMenu";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
    const addMembers = jest.fn();
    const leaveChat = jest.fn();
    return {
        __mockAddMembers: addMembers,
        __mockLeaveChat: leaveChat,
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

jest.mock("../../../components/Channels/AddSubscriber", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? (
            <div data-testid="add-subscriber" role="dialog">
                Add Subscriber Dialog
            </div>
        ) : null,
}));

jest.mock("../../../components/Channels/ChannelSettings", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? <div role="dialog">Channel Settings Dialog</div> : null,
}));

jest.mock("../../../components/Channels/DeleteChannel", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? <div role="dialog">Delete Channel Dialog</div> : null,
}));

jest.mock("../../../components/Channels/EditMember", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? <div role="dialog">Edit Member Dialog</div> : null,
}));

jest.mock("../../../components/Channels/LeaveChannel", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? <div role="dialog">Leave Channel Dialog</div> : null,
}));

jest.mock("../../../components/Channels/DeleteMember", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? <div role="dialog">Delete Member Dialog</div> : null,
}));

jest.mock("@/components/Groups/GroupMembersList", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? <div role="dialog">Group Members Dialog</div> : null,
}));

jest.mock("@/components/Groups/MuteNotification", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean }) =>
        isOpen ? <div role="dialog">Mute Dialog</div> : null,
}));

jest.mock("../../../components/Channels/InviteLink", () => ({
    __esModule: true,
    default: ({ isOpen }: { chatId: string; isOpen: boolean; onClose: () => void }) =>
        isOpen ? <div role="dialog">Invite Link Dialog</div> : null,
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

describe("ChannelDropDownMenu", () => {
    beforeEach(() => jest.clearAllMocks());

    it("renders the dropdown trigger", () => {
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="admin" />);
        expect(screen.getByRole("button")).toBeInTheDocument();
    });

    it("opens management dialogs for an owner", async () => {
        const user = userEvent.setup();
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="owner" />);
        await user.click(screen.getByText(/add (member|subscriber)/i));
        expect(screen.getByTestId(/add-(member|subscriber)/i)).toBeInTheDocument();
    });

    it("hides management and invite actions from an admin while keeping member actions", () => {
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="admin" />);
        expect(screen.queryByText("Add Subscriber")).not.toBeInTheDocument();
        expect(screen.queryByText("Show Invite Link")).not.toBeInTheDocument();
        expect(screen.queryByText("Edit Member")).not.toBeInTheDocument();
        expect(screen.queryByText("Delete Member")).not.toBeInTheDocument();
        expect(screen.queryByText("Settings")).not.toBeInTheDocument();
        expect(screen.queryByText("DeleteChannel")).not.toBeInTheDocument();
        expect(screen.getByText("List of Channel Members")).toBeInTheDocument();
        expect(screen.getByText("Mute Notifications")).toBeInTheDocument();
        expect(screen.getByText("Leave Channel")).toBeInTheDocument();
    });

    it("does not offer an owner to leave the channel", () => {
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="owner" />);
        expect(screen.getByText("Add Subscriber")).toBeInTheDocument();
        expect(screen.queryByText("Leave Channel")).not.toBeInTheDocument();
    });

    it("hides owner and admin actions from a member", () => {
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="member" />);
        expect(screen.queryByText(/add (member|subscriber)/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/delete (group|channel)/i)).not.toBeInTheDocument();
    });

    it("shows member actions to a channel subscriber", () => {
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="subscriber" />);
        expect(screen.getByText(/list of (group )?(channel )?members/i)).toBeInTheDocument();
        expect(screen.queryByText(/add subscriber/i)).not.toBeInTheDocument();
    });

    it("does not offer self-join to a viewer with no role", () => {
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="none" />);
        expect(screen.queryByText(/join (group|channel)/i)).not.toBeInTheDocument();
        expect(mockAddMembers).not.toHaveBeenCalled();
        expect(mockLeaveChat).not.toHaveBeenCalled();
    });

    it("offers the invite link to an owner and opens its dialog", async () => {
        const user = userEvent.setup();
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="owner" />);
        await user.click(screen.getByText("Show Invite Link"));
        expect(screen.getByRole("dialog")).toHaveTextContent("Invite Link Dialog");
    });

    it("hides the invite link from a subscriber", () => {
        render(<ChannelDropDownMenu chatId={CHAT_ID} role="subscriber" />);
        expect(screen.queryByText("Show Invite Link")).not.toBeInTheDocument();
    });
});
