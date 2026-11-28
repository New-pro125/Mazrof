import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import GroupDialog from "@/components/Groups/GroupDialog";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
    const createGroup = jest.fn();
    const createChannel = jest.fn();
    return {
        __mockCreateGroup: createGroup,
        __mockCreateChannel: createChannel,
        useManagedChats: () => ({ createGroup, createChannel }),
    };
});

const { __mockCreateGroup: mockCreateGroup, __mockCreateChannel: mockCreateChannel } =
    jest.requireMock("@/features/chat");

// Mock ResizeObserver
class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
}

// Add ResizeObserver to window
window.ResizeObserver = ResizeObserver;

// Mock the UI components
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
                <div data-testid="dialog">{children}</div>
            </DialogContext.Provider>
        ),
        DialogTrigger: ({ children }: { children: React.ReactNode }) => {
            const { onOpenChange } = React.useContext(DialogContext);
            return (
                <div data-testid="dialog-trigger" onClick={() => onOpenChange(true)}>
                    {children}
                </div>
            );
        },
        DialogContent: ({ children }: { children: React.ReactNode }) => {
            const { open } = React.useContext(DialogContext);
            return open ? <div data-testid="dialog-content">{children}</div> : null;
        },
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
    Button: (props) => (
        <button data-testid="button" {...props}>
            {props.children}
        </button>
    ),
}));

jest.mock("@/shared/ui/input", () => {
    const React = require("react") as typeof import("react");
    const Input = React.forwardRef<
        HTMLInputElement,
        React.InputHTMLAttributes<HTMLInputElement> & { "data-test"?: string }
    >(({ "data-test": dataTest, ...props }, ref) => (
        <input ref={ref} data-testid="input-name" data-test={dataTest} {...props} />
    ));
    Input.displayName = "Input";
    return { Input };
});

jest.mock("@/shared/ui/label", () => ({
    Label: (props) => (
        <label data-testid={`label-${props.htmlFor}`} {...props}>
            {props.children}
        </label>
    ),
}));

jest.mock("@/shared/ui/radio-group", () => ({
    RadioGroup: ({ children, onValueChange, value }) => (
        <div data-testid="radio-group" data-value={value}>
            {children}
        </div>
    ),
    RadioGroupItem: (props) => <input type="radio" {...props} />,
}));

describe("GroupDialog", () => {
    it("renders the trigger", () => {
        render(<GroupDialog />);
        expect(screen.getByText("New Group")).toBeInTheDocument();
    });

    it("validates the name", async () => {
        const user = userEvent.setup();
        render(<GroupDialog />);
        await user.click(screen.getByText("New Group"));
        await user.click(screen.getByRole("button", { name: "Create Group" }));
        expect(screen.getByText("Group name must be at least 3 characters")).toBeInTheDocument();
    });

    it("creates a group with normalized member refs", async () => {
        const user = userEvent.setup();
        mockCreateGroup.mockResolvedValueOnce({ ok: true, data: { id: CHAT_ID } });
        render(<GroupDialog />);
        await user.click(screen.getByText("New Group"));
        await user.type(screen.getByLabelText("Group Name"), "Test Group");
        await user.type(screen.getByLabelText("Members (optional)"), "@alice01");
        await user.click(screen.getByRole("button", { name: "Create Group" }));
        expect(mockCreateGroup).toHaveBeenCalledWith({
            title: "Test Group",
            members: ["alice01"],
        });
    });

    it("shows the action error", async () => {
        const user = userEvent.setup();
        mockCreateGroup.mockResolvedValueOnce({
            ok: false,
            error: { code: "FORBIDDEN", message: "Error creating group" },
        });
        render(<GroupDialog />);
        await user.click(screen.getByText("New Group"));
        await user.type(screen.getByLabelText("Group Name"), "Test Group");
        await user.click(screen.getByRole("button", { name: "Create Group" }));
        expect(await screen.findByTestId("root-error")).toHaveTextContent("Error creating group");
    });
});
