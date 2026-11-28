import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import EditMember from "@/components/Groups/EditMember";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const OWNER_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
    const setMemberRole = jest.fn();
    const refreshMembers = jest.fn();
    const useManagedChats = jest.fn(() => ({ members: [], setMemberRole, refreshMembers }));
    return {
        __mockSetMemberRole: setMemberRole,
        __mockRefreshMembers: refreshMembers,
        __mockUseManagedChats: useManagedChats,
        useManagedChats,
    };
});

const {
    __mockSetMemberRole: mockSetMemberRole,
    __mockRefreshMembers: mockRefreshMembers,
    __mockUseManagedChats: mockUseManagedChats,
} = jest.requireMock("@/features/chat");

jest.mock("@/shared/ui/dialog", () => {
    const React = require("react") as typeof import("react");
    const DialogContext = React.createContext<{
        open: boolean;
        onOpenChange: (open: boolean) => void;
    }>({ open: false, onOpenChange: () => undefined });

    return {
        Dialog: ({
            children,
            open,
            onOpenChange,
        }: {
            children: React.ReactNode;
            open: boolean;
            onOpenChange: (open: boolean) => void;
        }) => (
            <DialogContext.Provider value={{ open, onOpenChange }}>
                <div data-testid="dialog">{open ? children : null}</div>
            </DialogContext.Provider>
        ),
        DialogContent: ({ children }: { children: React.ReactNode }) => (
            <div data-testid="dialog-content">{children}</div>
        ),
        DialogHeader: ({ children }: { children: React.ReactNode }) => (
            <div data-testid="dialog-header">{children}</div>
        ),
        DialogFooter: ({ children }: { children: React.ReactNode }) => (
            <div data-testid="dialog-footer">{children}</div>
        ),
        DialogClose: ({ children }: { children: React.ReactNode }) => {
            const { onOpenChange } = React.useContext(DialogContext);
            return (
                <div data-testid="dialog-close" onClick={() => onOpenChange(false)}>
                    {children}
                </div>
            );
        },
    };
});

jest.mock("@/shared/ui/button", () => ({
    Button: ({
        children,
        type,
        disabled,
    }: {
        children: React.ReactNode;
        onClick?: () => void;
        type?: "submit" | "button" | "reset";
        disabled?: boolean;
    }) => (
        <button type={type} disabled={disabled}>
            {children}
        </button>
    ),
}));

describe("EditMember owner guard", () => {
    const onClose = jest.fn();
    const editable = {
        userId: OWNER_ID,
        username: "alice01",
        displayName: "Alice",
        avatarKey: null,
        role: "member" as const,
        joinedAt: "2026-01-01T00:00:00.000Z",
    };
    const owner = { ...editable, displayName: "Owner", role: "owner" as const };

    beforeEach(() => {
        jest.clearAllMocks();
        mockSetMemberRole.mockResolvedValue({ ok: true, data: undefined });
        mockUseManagedChats.mockReturnValue({
            members: [editable],
            setMemberRole: mockSetMemberRole,
            refreshMembers: mockRefreshMembers,
        });
    });

    it("does not offer an owner as an editable member", () => {
        mockUseManagedChats.mockReturnValue({
            members: [owner],
            setMemberRole: mockSetMemberRole,
            refreshMembers: mockRefreshMembers,
        });
        render(<EditMember chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        expect(screen.queryByLabelText("Owner")).not.toBeInTheDocument();
        expect(screen.queryByRole("radio", { name: "Owner" })).not.toBeInTheDocument();
    });

    it("refuses to save a selected member whose role became owner", async () => {
        const user = userEvent.setup();
        const { rerender } = render(
            <EditMember chatId={CHAT_ID} isOpen={true} onClose={onClose} />,
        );
        await user.click(screen.getByLabelText("Alice"));

        mockUseManagedChats.mockReturnValue({
            members: [owner],
            setMemberRole: mockSetMemberRole,
            refreshMembers: mockRefreshMembers,
        });
        rerender(<EditMember chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        await user.click(screen.getByRole("button", { name: "Save" }));

        expect(mockSetMemberRole).not.toHaveBeenCalled();
        expect(screen.getByText(/owner/i)).toBeInTheDocument();
    });

    it("refreshes members when the dialog opens", () => {
        const { rerender } = render(
            <EditMember chatId={CHAT_ID} isOpen={false} onClose={onClose} />,
        );
        expect(mockRefreshMembers).not.toHaveBeenCalled();

        rerender(<EditMember chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        expect(mockRefreshMembers).toHaveBeenCalledTimes(1);
    });
});
