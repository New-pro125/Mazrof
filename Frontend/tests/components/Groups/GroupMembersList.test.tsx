import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import GroupMembersDialog from "@/components/Groups/GroupMembersList";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
    const refreshMembers = jest.fn();
    const useManagedChats = jest.fn(() => ({ members: [], refreshMembers }));
    return {
        __mockRefreshMembers: refreshMembers,
        __mockUseManagedChats: useManagedChats,
        useManagedChats,
    };
});

const { __mockRefreshMembers: mockRefreshMembers, __mockUseManagedChats: mockUseManagedChats } =
    jest.requireMock("@/features/chat");

jest.mock("@/shared/ui/dialog", () => ({
    Dialog: ({
        children,
        open,
        onOpenChange,
    }: {
        children: React.ReactNode;
        open: boolean;
        onOpenChange: () => void;
    }) => (
        <div data-testid="dialog" data-open={open} onClick={onOpenChange}>
            {children}
        </div>
    ),
    DialogContent: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dialog-content">{children}</div>
    ),
    DialogHeader: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dialog-header">{children}</div>
    ),
    DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
    DialogFooter: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dialog-footer">{children}</div>
    ),
}));

describe("GroupMembersDialog", () => {
    const onClose = jest.fn();

    const alice = {
        userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
        username: "alice01",
        displayName: "Alice",
        avatarKey: null,
        role: "member" as const,
        joinedAt: "2026-01-01T00:00:00.000Z",
    };

    beforeEach(() => {
        jest.clearAllMocks();
        mockUseManagedChats.mockReturnValue({ members: [alice], refreshMembers: mockRefreshMembers });
    });

    it("renders managed chat members", () => {
        render(<GroupMembersDialog chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        expect(screen.getByText("Alice")).toBeInTheDocument();
        expect(mockUseManagedChats).toHaveBeenCalledWith(CHAT_ID);
    });

    it("renders an empty member list", () => {
        mockUseManagedChats.mockReturnValue({ members: [], refreshMembers: mockRefreshMembers });
        render(<GroupMembersDialog chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        expect(screen.getByRole("list")).toBeEmptyDOMElement();
    });

    it("refreshes members when the dialog opens", () => {
        const { rerender } = render(
            <GroupMembersDialog chatId={CHAT_ID} isOpen={false} onClose={onClose} />,
        );
        expect(mockRefreshMembers).not.toHaveBeenCalled();

        rerender(<GroupMembersDialog chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        expect(mockRefreshMembers).toHaveBeenCalledTimes(1);
    });

    it("closes the dialog", async () => {
        const user = userEvent.setup();
        render(<GroupMembersDialog chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        await user.click(screen.getByText("Close"));
        expect(onClose).toHaveBeenCalled();
    });
});
