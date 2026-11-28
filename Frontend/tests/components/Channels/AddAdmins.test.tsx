import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import AddSubscriber from "@/components/Channels/AddSubscriber";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
    const { memberRefSchema } = jest.requireActual("@/features/chat/contract/managed-chat.inputs");
    const addMembers = jest.fn();
    const refreshMembers = jest.fn();
    const useManagedChats = jest.fn(() => ({ members: [], addMembers, refreshMembers }));
    return {
        __mockAddMembers: addMembers,
        __mockRefreshMembers: refreshMembers,
        __mockUseManagedChats: useManagedChats,
        memberRefSchema,
        useManagedChats,
    };
});

const {
    __mockAddMembers: mockAddMembers,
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
        onClick,
        type,
        disabled,
    }: {
        children: React.ReactNode;
        onClick?: () => void;
        type?: "submit" | "button" | "reset";
        disabled?: boolean;
    }) => (
        <button onClick={onClick} type={type} disabled={disabled}>
            {children}
        </button>
    ),
}));

jest.mock("@/shared/ui/input", () => {
    const React = require("react") as typeof import("react");
    const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
        (props, ref) => <input ref={ref} {...props} />,
    );
    Input.displayName = "Input";
    return { Input };
});

jest.mock("@/shared/ui/label", () => ({
    Label: ({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) => (
        <label htmlFor={htmlFor}>{children}</label>
    ),
}));

describe("AddSubscriber", () => {
    const onClose = jest.fn();

    const alice = {
        userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
        username: "alice01",
        displayName: "Alice",
        avatarKey: null,
        role: "subscriber" as const,
        joinedAt: "2026-01-01T00:00:00.000Z",
    };

    beforeEach(() => {
        jest.clearAllMocks();
        mockAddMembers.mockResolvedValue({ ok: true, data: [] });
        mockUseManagedChats.mockReturnValue({ members: [], addMembers: mockAddMembers, refreshMembers: mockRefreshMembers });
    });

    it("renders existing subscribers from the managed hook", () => {
        mockUseManagedChats.mockReturnValue({ members: [alice], addMembers: mockAddMembers, refreshMembers: mockRefreshMembers });
        render(<AddSubscriber chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        expect(screen.getByText("Alice")).toBeInTheDocument();
    });

    it("adds a submitted member ref through the managed hook", async () => {
        const user = userEvent.setup();
        render(<AddSubscriber chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        await user.type(screen.getByLabelText("Members"), "@alice01");
        await user.click(screen.getByRole("button", { name: "Submit" }));
        expect(mockAddMembers).toHaveBeenCalledWith(CHAT_ID, ["alice01"]);
    });

    it("rejects two identical submitted refs locally", async () => {
        const user = userEvent.setup();
        render(<AddSubscriber chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        await user.type(screen.getByLabelText("Members"), "@alice01, @alice01");
        await user.click(screen.getByRole("button", { name: "Submit" }));
        expect(mockAddMembers).not.toHaveBeenCalled();
        expect(screen.getByText(/already a member/i)).toBeInTheDocument();
    });

    it("rejects a ref that is already in the chat", async () => {
        const user = userEvent.setup();
        mockUseManagedChats.mockReturnValue({ members: [alice], addMembers: mockAddMembers, refreshMembers: mockRefreshMembers });
        render(<AddSubscriber chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        await user.type(screen.getByLabelText("Members"), "@alice01");
        await user.click(screen.getByRole("button", { name: "Submit" }));
        expect(mockAddMembers).not.toHaveBeenCalled();
        expect(screen.getByText(/already a member/i)).toBeInTheDocument();
    });

    it("rejects an invalid ref locally", async () => {
        const user = userEvent.setup();
        render(<AddSubscriber chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        await user.type(screen.getByLabelText("Members"), "ab!");
        await user.click(screen.getByRole("button", { name: "Submit" }));
        expect(mockAddMembers).not.toHaveBeenCalled();
        expect(screen.getByText("Use a UUID or an @username")).toBeInTheDocument();
    });
});
