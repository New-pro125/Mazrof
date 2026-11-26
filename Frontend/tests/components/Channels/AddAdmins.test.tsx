import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import "@testing-library/jest-dom";

import { useUsers } from "@/hooks/useUsers";

import AddAdmins from "../../../components/Channels/AddSubscriber";
import { addMembersToChannel } from "../../../services/Channel";

// Mock the hooks and services
jest.mock("../../../hooks/useUsers");
jest.mock("../../../services/Channel");

// Mock the UI components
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
    const mockOnClose = jest.fn();
    const defaultProps = {
        channelId: 123,
        isOpen: true,
        onClose: mockOnClose,
    };

    const mockUsers = [
        { id: 1, username: "user1" },
        { id: 2, username: "user2" },
    ];

    beforeEach(() => {
        jest.clearAllMocks();
        (useUsers as jest.Mock).mockReturnValue({
            users: mockUsers,
            isLoading: false,
            error: null,
        });
        (addMembersToChannel as jest.Mock).mockResolvedValue({ status: "success" });
    });

    it("renders loading state correctly", () => {
        (useUsers as jest.Mock).mockReturnValue({
            users: [],
            isLoading: true,
            error: null,
        });

        render(<AddAdmins {...defaultProps} />);
        expect(screen.getByText("Loading members...")).toBeInTheDocument();
    });

    it("renders error state correctly", () => {
        const errorMessage = "Failed to load members";
        (useUsers as jest.Mock).mockReturnValue({
            users: [],
            isLoading: false,
            error: errorMessage,
        });

        render(<AddAdmins {...defaultProps} />);
        expect(screen.getByText(errorMessage)).toBeInTheDocument();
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

        const radio = screen.getByRole("radio", { name: "user1" });
        await userEvent.click(radio);

        expect(radio).toBeChecked();
    });

    it("submits the default member when no selection is made", async () => {
        render(<AddAdmins {...defaultProps} />);

        await userEvent.click(screen.getByText("Submit"));

        await waitFor(() => {
            expect(addMembersToChannel).toHaveBeenCalledWith(
                {
                    userId: 0,
                    hasDownloadPermissions: false,
                },
                123
            );
        });
    });

    it("submits form with selected members correctly", async () => {
        render(<AddAdmins {...defaultProps} />);

        await userEvent.click(screen.getByRole("radio", { name: "user1" }));
        await userEvent.click(screen.getByText("Submit"));

        await waitFor(() => {
            expect(addMembersToChannel).toHaveBeenCalledWith(
                {
                    userId: 1,
                    hasDownloadPermissions: false,
                },
                123
            );
        });

        expect(mockOnClose).toHaveBeenCalled();
    });

    it("handles form submission error correctly", async () => {
        const consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
        (addMembersToChannel as jest.Mock).mockRejectedValue(new Error("Submission failed"));

        render(<AddAdmins {...defaultProps} />);

        await userEvent.click(screen.getByRole("radio", { name: "user1" }));
        await userEvent.click(screen.getByText("Submit"));

        await waitFor(() => {
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                "Failed to add member:",
                expect.any(Error)
            );
        });

        consoleErrorSpy.mockRestore();
    });

    it("closes dialog when cancel button is clicked", async () => {
        render(<AddAdmins {...defaultProps} />);

        await userEvent.click(screen.getByText("Cancel"));

        expect(mockOnClose).toHaveBeenCalled();
    });
});
