import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import GroupDropDownMenu from "@/components/Groups/GroupDropDownMenu";
import { addMemberToGroup } from "@/services/Group";
import { toast } from "@/shared/ui/use-toast";
import { useWhoAmI } from "@/store/user";

// Mock the services and hooks
jest.mock("../../../services/Group");
jest.mock("../../../shared/ui/use-toast");
jest.mock("../../../store/user", () => ({
    useWhoAmI: jest.fn(),
}));

// Mock the child components
jest.mock("../../../components/Groups/AddMember", () => ({
    __esModule: true,
    default: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => (
        <div data-testid="add-member" data-open={isOpen}>
            {isOpen && <button onClick={onClose}>Close</button>}
        </div>
    ),
}));

jest.mock("../../../components/Groups/GroupSettings", () => ({
    __esModule: true,
    default: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => (
        <div data-testid="group-settings" data-open={isOpen}>
            {isOpen && <button onClick={onClose}>Close</button>}
        </div>
    ),
}));

jest.mock("../../../components/Groups/GroupMembersList", () => ({
    __esModule: true,
    default: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => (
        <div data-testid="members-list" data-open={isOpen}>
            {isOpen && <button onClick={onClose}>Close</button>}
        </div>
    ),
}));

jest.mock("../../../components/Groups/MuteNotification", () => ({
    __esModule: true,
    default: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => (
        <div data-testid="mute-notification" data-open={isOpen}>
            {isOpen && <button onClick={onClose}>Close</button>}
        </div>
    ),
}));

jest.mock("../../../components/Groups/DeleteMember", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) => <div data-testid="delete-member" data-open={isOpen} />,
}));

jest.mock("../../../components/Groups/DeleteGroup", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) => <div data-testid="delete-group" data-open={isOpen} />,
}));

jest.mock("../../../components/Groups/EditMember", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) => <div data-testid="edit-member" data-open={isOpen} />,
}));

jest.mock("../../../components/Groups/LeaveGroup", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) => <div data-testid="leave-group" data-open={isOpen} />,
}));

// Mock the UI components
jest.mock("../../../components/ui/dropdown-menu", () => ({
    DropdownMenu: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dropdown-menu">{children}</div>
    ),
    DropdownMenuContent: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dropdown-content">{children}</div>
    ),
    DropdownMenuItem: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
        <button onClick={onClick} data-testid="dropdown-item">
            {children}
        </button>
    ),
    DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => (
        <button data-testid="dropdown-trigger">{children}</button>
    ),
}));

describe("GroupDropDownMenu", () => {
    const defaultProps = {
        myRole: "admin" as const,
        groupId: 123,
        groupSize: 10,
        privacy: false,
        name: "Test Group",
        imageURL: "/group.png",
    };

    const visitorProps = { ...defaultProps, myRole: "none" as const };

    beforeEach(() => {
        jest.clearAllMocks();
        (useWhoAmI as unknown as jest.Mock).mockReturnValue({ user: { user: { id: 42 } } });
        (addMemberToGroup as jest.Mock).mockResolvedValue({ status: "success" });
    });

    it("renders dropdown menu with trigger", () => {
        render(<GroupDropDownMenu {...defaultProps} />);
        expect(screen.getByTestId("dropdown-trigger")).toBeInTheDocument();
    });

    it("opens Add Member dialog when clicking add member option", async () => {
        const user = userEvent.setup();
        render(<GroupDropDownMenu {...defaultProps} />);

        await user.click(screen.getByText(/add member/i));
        expect(screen.getByTestId("add-member")).toHaveAttribute("data-open", "true");
    });

    it("opens GroupSettings dialog when clicking settings option", async () => {
        const user = userEvent.setup();
        render(<GroupDropDownMenu {...defaultProps} />);

        await user.click(screen.getByText(/settings/i));
        expect(screen.getByTestId("group-settings")).toHaveAttribute("data-open", "true");
    });

    it("opens GroupMembersList dialog when clicking members option", async () => {
        const user = userEvent.setup();
        render(<GroupDropDownMenu {...defaultProps} />);

        await user.click(screen.getByText(/list of group members/i));
        expect(screen.getByTestId("members-list")).toHaveAttribute("data-open", "true");
    });

    it("opens MuteNotification dialog when clicking mute notifications option", async () => {
        const user = userEvent.setup();
        render(<GroupDropDownMenu {...defaultProps} />);

        await user.click(screen.getByText(/mute notifications/i));
        expect(screen.getByTestId("mute-notification")).toHaveAttribute("data-open", "true");
    });

    it("handles successful group join", async () => {
        const user = userEvent.setup();
        render(<GroupDropDownMenu {...visitorProps} />);

        await user.click(screen.getByText(/join group/i));

        await waitFor(() => {
            expect(addMemberToGroup).toHaveBeenCalledWith(
                {
                    memberId: 42,
                    role: "member",
                    hasMessagePermissions: false,
                    hasDownloadPermissions: false,
                },
                defaultProps.groupId
            );
        });
        await waitFor(() => {
            expect(toast).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: "Joined Successfully",
                })
            );
        });
    });

    it("handles failed group join", async () => {
        const user = userEvent.setup();
        (addMemberToGroup as jest.Mock).mockResolvedValue({
            status: "fail",
            message: "Failed to join group",
        });

        render(<GroupDropDownMenu {...visitorProps} />);

        await user.click(screen.getByText(/join group/i));

        await waitFor(() => {
            expect(toast).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: "Error Joining Group",
                    description: "Failed to join group",
                })
            );
        });
    });

    it("handles unexpected error during group join", async () => {
        const user = userEvent.setup();
        (addMemberToGroup as jest.Mock).mockRejectedValue(new Error("Unexpected error"));

        render(<GroupDropDownMenu {...visitorProps} />);

        await user.click(screen.getByText(/join group/i));

        await waitFor(() => {
            expect(toast).toHaveBeenCalledWith(
                expect.objectContaining({
                    title: "Unexpected Error",
                })
            );
        });
    });

    it("closes dialogs when close button is clicked", async () => {
        const user = userEvent.setup();
        render(<GroupDropDownMenu {...defaultProps} />);

        await user.click(screen.getByText(/add member/i));
        await user.click(screen.getByText("Close"));
        expect(screen.getByTestId("add-member")).toHaveAttribute("data-open", "false");

        await user.click(screen.getByText(/settings/i));
        await user.click(screen.getByText("Close"));
        expect(screen.getByTestId("group-settings")).toHaveAttribute("data-open", "false");
    });
});
