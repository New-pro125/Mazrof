import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import AddAdmins from "@/components/Groups/AddMember";
import { useUsers } from "@/hooks/useUsers";
import { addMemberToGroup } from "@/services/Group";

// Mock the hooks and services
jest.mock("../../../hooks/useUsers");
jest.mock("../../../services/Group");

// Mock the Dialog components
jest.mock("../../../components/ui/dialog", () => {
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

jest.mock("../../../components/ui/button", () => ({
    Button: ({
        children,
        onClick,
        type,
        disabled,
    }: {
        children: React.ReactNode;
        onClick?: () => void;
        type?: "submit" | "button" | "reset";
        disabled?: boolean;
    }) => (
        <button data-testid="button" onClick={onClick} type={type} disabled={disabled}>
            {children}
        </button>
    ),
}));

describe("AddAdmins", () => {
    const mockUsers = [
        { id: 1, username: "John Doe" },
        { id: 2, username: "Jane Smith" },
    ];

    const defaultProps = {
        groupId: 123,
        isOpen: true,
        onClose: jest.fn(),
    };

    beforeEach(() => {
        jest.clearAllMocks();
        (useUsers as jest.Mock).mockReturnValue({
            users: mockUsers,
            isLoading: false,
            error: null,
        });
        (addMemberToGroup as jest.Mock).mockResolvedValue({ status: "success" });
    });

    it("renders loading state correctly", () => {
        (useUsers as jest.Mock).mockReturnValue({
            users: [],
            isLoading: true,
            error: null,
        });

        render(<AddAdmins {...defaultProps} />);
        expect(screen.getByText("Loading users...")).toBeInTheDocument();
    });

    it("renders error state correctly", () => {
        (useUsers as jest.Mock).mockReturnValue({
            users: [],
            isLoading: false,
            error: "Failed to load members",
        });

        render(<AddAdmins {...defaultProps} />);
        expect(screen.getByText("Failed to load members")).toBeInTheDocument();
    });

    it("renders member list correctly", () => {
        render(<AddAdmins {...defaultProps} />);

        mockUsers.forEach((member) => {
            expect(screen.getByText(member.username)).toBeInTheDocument();
            expect(screen.getByRole("radio", { name: member.username })).toBeInTheDocument();
        });
    });

    it("handles member selection correctly", async () => {
        render(<AddAdmins {...defaultProps} />);

        const user = screen.getByRole("radio", { name: "John Doe" });
        await userEvent.click(user);

        await userEvent.click(screen.getByText("Submit"));

        expect(addMemberToGroup).toHaveBeenCalledWith(
            {
                memberId: 1,
                role: "member",
                hasMessagePermissions: false,
                hasDownloadPermissions: false,
            },
            123
        );
    });

    it("shows validation error when no members selected", async () => {
        render(<AddAdmins {...defaultProps} />);

        await userEvent.click(screen.getByText("Submit"));

        await waitFor(() => {
            expect(screen.getByText("Required")).toBeInTheDocument();
        });
    });

    it("closes dialog on successful submission", async () => {
        render(<AddAdmins {...defaultProps} />);

        await userEvent.click(screen.getByRole("radio", { name: "John Doe" }));
        await userEvent.click(screen.getByText("Submit"));

        await waitFor(() => {
            expect(defaultProps.onClose).toHaveBeenCalled();
        });
    });

    it("handles API error correctly", async () => {
        const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        (addMemberToGroup as jest.Mock).mockRejectedValue(new Error("API Error"));

        render(<AddAdmins {...defaultProps} />);

        await userEvent.click(screen.getByRole("radio", { name: "John Doe" }));
        await userEvent.click(screen.getByText("Submit"));

        await waitFor(() => {
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                "Failed to add member:",
                expect.any(Error)
            );
        });

        consoleErrorSpy.mockRestore();
    });
});
