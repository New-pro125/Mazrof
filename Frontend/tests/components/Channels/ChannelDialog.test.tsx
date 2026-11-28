import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ChannelDialog from "@/components/Channels/ChannelDialog";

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
        DialogContent: ({ children }: { children: React.ReactNode }) => {
            const { open } = React.useContext(DialogContext);
            return open ? (
                <div data-testid="dialog-content" role="dialog">
                    {children}
                </div>
            ) : null;
        },
        DialogHeader: ({ children }: { children: React.ReactNode }) => (
            <div data-testid="dialog-header">{children}</div>
        ),
        DialogFooter: ({ children }: { children: React.ReactNode }) => (
            <div data-testid="dialog-footer">{children}</div>
        ),
        DialogTrigger: ({ children }: { children: React.ReactNode }) => {
            const { onOpenChange } = React.useContext(DialogContext);
            return <div onClick={() => onOpenChange(true)}>{children}</div>;
        },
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
    Button: ({ children, onClick, type, disabled, variant, className, "data-test": dataTest }) => (
        <button
            onClick={onClick}
            type={type}
            disabled={disabled}
            data-variant={variant}
            className={className}
            data-testid={dataTest}
        >
            {children}
        </button>
    ),
}));

jest.mock("@/shared/ui/input", () => {
    const React = require("react") as typeof import("react");
    const Input = React.forwardRef<
        HTMLInputElement,
        React.InputHTMLAttributes<HTMLInputElement> & { "data-test"?: string }
    >(({ id, placeholder, className, "data-test": dataTest, ...props }, ref) => (
        <input
            ref={ref}
            id={id}
            placeholder={placeholder}
            className={className}
            data-testid={dataTest}
            {...props}
        />
    ));
    Input.displayName = "Input";
    return { Input };
});

jest.mock("@/shared/ui/radio-group", () => ({
    RadioGroup: ({ children, onValueChange, defaultValue }: {
        children: React.ReactNode;
        onValueChange: (value: string) => void;
        defaultValue?: string;
    }) => (
        <div
            data-testid="radio-group"
            data-default-value={defaultValue}
            onChange={(e) => onValueChange((e.target as HTMLInputElement).value)}
        >
            {children}
        </div>
    ),
    RadioGroupItem: ({ value, id, className, "data-test": dataTest }: {
        value: string;
        id?: string;
        className?: string;
        "data-test"?: string;
    }) => (
        <input type="radio" value={value} id={id} className={className} data-testid={dataTest} />
    ),
}));

jest.mock("@/shared/ui/checkbox", () => {
    const React = require("react") as typeof import("react");
    const Checkbox = React.forwardRef<
        HTMLInputElement,
        React.InputHTMLAttributes<HTMLInputElement> & { "data-test"?: string }
    >(({ id, className, "data-test": dataTest, value, ...props }, ref) => (
        <input
            ref={ref}
            type="checkbox"
            id={id}
            className={className}
            data-testid={dataTest}
            value={value}
            {...props}
        />
    ));
    Checkbox.displayName = "Checkbox";
    return { Checkbox };
});

jest.mock("@/shared/ui/label", () => ({
    Label: ({ children, htmlFor, className }) => (
        <label htmlFor={htmlFor} className={className}>
            {children}
        </label>
    ),
}));

describe("ChannelDialog", () => {
    it("renders the trigger", () => {
        render(<ChannelDialog />);
        expect(screen.getByRole("button", { name: "New Channel" })).toBeInTheDocument();
    });

    it("validates the name", async () => {
        const user = userEvent.setup();
        render(<ChannelDialog />);
        await user.click(screen.getByText("New Channel"));
        await user.click(screen.getByTestId("channel-createButton"));
        expect(
            await screen.findByText("Channel name must be at least 3 characters"),
        ).toBeInTheDocument();
    });

    it("creates a channel with its description", async () => {
        const user = userEvent.setup();
        mockCreateChannel.mockResolvedValueOnce({ ok: true, data: { id: CHAT_ID } });
        render(<ChannelDialog />);
        await user.click(screen.getByText("New Channel"));
        await user.type(screen.getByLabelText("Channel Name"), "Test Channel");
        await user.type(screen.getByLabelText("Description (optional)"), "Updates");
        await user.click(screen.getByRole("button", { name: "Create Channel" }));
        expect(mockCreateChannel).toHaveBeenCalledWith({
            title: "Test Channel",
            description: "Updates",
        });
    });

    it("shows the action error", async () => {
        const user = userEvent.setup();
        mockCreateChannel.mockResolvedValueOnce({
            ok: false,
            error: { code: "FORBIDDEN", message: "Failed to create channel" },
        });
        render(<ChannelDialog />);
        await user.click(screen.getByText("New Channel"));
        await user.type(screen.getByLabelText("Channel Name"), "Test Channel");
        await user.click(screen.getByRole("button", { name: "Create Channel" }));
        expect(await screen.findByTestId("root-error")).toHaveTextContent("Failed to create channel");
    });
});
