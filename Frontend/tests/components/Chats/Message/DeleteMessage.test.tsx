import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import DeleteMessage from "@/components/Chats/Message/DeleteMessage";

const mockDeleteMessage = jest.fn();

jest.mock("@/features/chat", () => ({
    useChatActions: () => ({
        deleteMessage: (...args: unknown[]) => mockDeleteMessage(...args),
    }),
}));

jest.mock("@/provider/MessageProvider/MessageProvider", () => ({
    useMessageContext: () => ({
        id: "msg-1",
        chatId: "chat-1",
        text: "Hello",
        type: "text",
    }),
}));

// Mock the dialog components to handle state properly in tests
jest.mock("@/shared/ui/dialog", () => {
    const React = jest.requireActual<typeof import("react")>("react");
    const OpenContext = React.createContext<{ open: boolean; setOpen: (open: boolean) => void }>({
        open: false,
        setOpen: () => {},
    });

    return {
        Dialog: ({
            children,
            open,
            onOpenChange,
        }: {
            children: React.ReactNode;
            open?: boolean;
            onOpenChange?: (open: boolean) => void;
        }) => (
            <OpenContext.Provider
                value={{ open: Boolean(open), setOpen: onOpenChange ?? (() => {}) }}
            >
                <div data-testid="dialog" data-state={open ? "open" : "closed"}>
                    {children}
                </div>
            </OpenContext.Provider>
        ),
        DialogTrigger: ({ children }: { children: React.ReactNode }) => {
            const { setOpen } = React.useContext(OpenContext);
            return (
                <div data-testid="dialog-trigger" onClick={() => setOpen(true)}>
                    {children}
                </div>
            );
        },
        DialogContent: ({ children }: { children: React.ReactNode }) => {
            const { open } = React.useContext(OpenContext);
            return open ? (
                <div data-testid="dialog-content" role="dialog">
                    {children}
                </div>
            ) : null;
        },
        DialogHeader: ({ children }: { children: React.ReactNode }) => (
            <div data-testid="dialog-header">{children}</div>
        ),
        DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
        DialogFooter: ({ children }: { children: React.ReactNode }) => (
            <div data-testid="dialog-footer">{children}</div>
        ),
        DialogClose: ({ children }: { children: React.ReactNode }) => {
            const { setOpen } = React.useContext(OpenContext);
            return (
                <div data-testid="dialog-close" onClick={() => setOpen(false)}>
                    {children}
                </div>
            );
        },
    };
});

// Mock the Button component
jest.mock("@/shared/ui/button", () => ({
    Button: ({ children, onClick, disabled, type = "button", variant, className, "data-testid": dataTestId }: any) => (
        <button
            onClick={onClick}
            disabled={disabled}
            type={type}
            data-variant={variant}
            className={className}
            data-testid={dataTestId}
        >
            {children}
        </button>
    ),
}));

// Mock Loader2 component
jest.mock("lucide-react", () => ({
    Loader2: () => <div data-testid="loader" className="mr-2 h-4 w-4 animate-spin">Loading...</div>,
}));

describe("DeleteMessage", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(console, "log").mockImplementation(() => {});
        jest.spyOn(console, "error").mockImplementation(() => {});
    });

    it("renders delete button initially", () => {
        render(<DeleteMessage />);

        const deleteButton = screen.getByText("Delete");
        expect(deleteButton).toBeInTheDocument();
        expect(deleteButton).toHaveAttribute("data-variant", "ghost");
    });

    it("opens dialog when delete button is clicked", async () => {
        const user = userEvent.setup();
        render(<DeleteMessage />);

        await user.click(screen.getByText("Delete"));

        const dialog = screen.getByTestId("dialog-content");
        expect(dialog).toBeInTheDocument();
        expect(screen.getByText("Delete Message")).toBeInTheDocument();
        expect(screen.getByText("Are you sure you want to delete this message? This action cannot be undone.")).toBeInTheDocument();
    });

    it("displays loading state when deleting", async () => {
        const user = userEvent.setup();
        mockDeleteMessage.mockReturnValue(new Promise(() => {}));
        render(<DeleteMessage />);

        await user.click(screen.getByText("Delete"));
        const confirmButton = screen.getByTestId("delete-confirmButton");
        await user.click(confirmButton);

        expect(confirmButton).toBeDisabled();
        expect(screen.getByTestId("loader")).toBeInTheDocument();
        expect(screen.getByText("Deleting...")).toBeInTheDocument();
    });

    it("handles successful deletion", async () => {
        const user = userEvent.setup();
        mockDeleteMessage.mockResolvedValue({ ok: true, data: null });
        render(<DeleteMessage />);

        await user.click(screen.getByText("Delete"));
        await user.click(screen.getByTestId("delete-confirmButton"));

        await waitFor(() => {
            expect(mockDeleteMessage).toHaveBeenCalledWith("chat-1", "msg-1");
        });
        await waitFor(() => {
            expect(screen.getByTestId("dialog")).toHaveAttribute("data-state", "closed");
        });
    });

    it("handles deletion error", async () => {
        const user = userEvent.setup();
        mockDeleteMessage.mockResolvedValue({ ok: false, error: { code: "HTTP_ERROR", message: "Delete failed" } });
        render(<DeleteMessage />);

        await user.click(screen.getByText("Delete"));
        await user.click(screen.getByTestId("delete-confirmButton"));

        await waitFor(() => {
            expect(console.error).toHaveBeenCalledWith(
                "Failed to delete the message.",
                expect.any(Error)
            );
        });
    });

    it("closes dialog when cancel is clicked", async () => {
        const user = userEvent.setup();
        render(<DeleteMessage />);

        await user.click(screen.getByText("Delete"));
        expect(screen.getByRole("dialog")).toBeInTheDocument();

        const cancelButton = screen.getByTestId("delete-cancelButton");
        await user.click(cancelButton);

        expect(screen.getByTestId("dialog")).toHaveAttribute("data-state", "closed");
    });

    it("has correct ARIA attributes", async () => {
        const user = userEvent.setup();
        render(<DeleteMessage />);

        const deleteButton = screen.getByText("Delete");
        expect(deleteButton).toHaveAttribute("type", "button");

        await user.click(deleteButton);

        expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("maintains proper button states", async () => {
        const user = userEvent.setup();
        mockDeleteMessage.mockReturnValue(new Promise(() => {}));
        render(<DeleteMessage />);

        await user.click(screen.getByText("Delete"));

        const confirmButton = screen.getByTestId("delete-confirmButton");
        const cancelButton = screen.getByTestId("delete-cancelButton");

        expect(confirmButton).toBeEnabled();
        expect(cancelButton).toBeEnabled();

        await user.click(confirmButton);

        expect(confirmButton).toBeDisabled();
        expect(cancelButton).toBeDisabled();
        expect(screen.getByTestId("loader")).toBeInTheDocument();
        expect(screen.getByText("Deleting...")).toBeInTheDocument();
    });
});
