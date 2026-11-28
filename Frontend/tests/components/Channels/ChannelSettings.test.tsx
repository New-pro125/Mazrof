import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ChannelSettings from "@/components/Channels/ChannelSettings";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
    const setVisibility = jest.fn();
    const setMute = jest.fn();
    return {
        __mockSetVisibility: setVisibility,
        __mockSetMute: setMute,
        useManagedChats: () => ({ setVisibility, setMute }),
    };
});

const { __mockSetVisibility: mockSetVisibility, __mockSetMute: mockSetMute } =
    jest.requireMock("@/features/chat");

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
                <div data-testid="dialog" data-open={open}>
                    {children}
                </div>
            </DialogContext.Provider>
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
        DialogClose: ({ children }: { children: React.ReactNode }) => {
            const { onOpenChange } = React.useContext(DialogContext);
            return (
                <div data-testid="dialog-close" onClick={() => onOpenChange(false)}>
                    {children}
                </div>
            );
        },
        DialogTrigger: ({ children }: { children: React.ReactNode }) => {
            const { open } = React.useContext(DialogContext);
            return (
                <div data-testid="dialog-trigger" aria-hidden={open}>
                    {children}
                </div>
            );
        },
    };
});

jest.mock("@/shared/ui/radio-group", () => ({
    RadioGroup: ({
        children,
        onValueChange,
    }: {
        children: React.ReactNode;
        onValueChange?: (value: string) => void;
    }) => (
        <div
            data-testid="radio-group"
            onChange={(event: any) => onValueChange?.(event.target.value)}
        >
            {children}
        </div>
    ),
    RadioGroupItem: ({ id, value }: { id?: string; value: string }) => (
        <input type="radio" id={id} value={value} name="channel-visibility" />
    ),
}));

jest.mock("@/shared/ui/button", () => ({
    Button: ({
        children,
        onClick,
        type,
        disabled,
    }: {
        children: React.ReactNode;
        onClick?: () => void;
        type?: "button" | "submit" | "reset";
        disabled?: boolean;
    }) => (
        <button onClick={onClick} type={type} disabled={disabled}>
            {children}
        </button>
    ),
}));

jest.mock("@/shared/ui/label", () => ({
    Label: ({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) => (
        <label htmlFor={htmlFor}>{children}</label>
    ),
}));

describe("ChannelSettings", () => {
    const user = userEvent.setup();

    beforeEach(() => {
        mockSetVisibility.mockReset();
        mockSetMute.mockReset();
    });

    it("renders the settings dialog", () => {
        render(<ChannelSettings chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);
        expect(screen.getByRole("button", { name: /Settings/i })).toBeInTheDocument();
    });

    it("saves visibility through the managed chat hook", async () => {
        mockSetVisibility.mockResolvedValueOnce({ ok: true, data: null });
        const onClose = jest.fn();
        render(<ChannelSettings chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        await user.click(screen.getByRole("button", { name: "Save Settings" }));
        expect(mockSetVisibility).toHaveBeenCalledWith(CHAT_ID, "private");
        expect(onClose).toHaveBeenCalled();
    });

    it("shows a failed visibility save", async () => {
        mockSetVisibility.mockResolvedValueOnce({
            ok: false,
            error: { code: "FORBIDDEN", message: "Failed to update settings" },
        });
        render(<ChannelSettings chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);
        await user.click(screen.getByRole("button", { name: "Save Settings" }));
        expect(await screen.findByText("Failed to update settings")).toBeInTheDocument();
    });
});
