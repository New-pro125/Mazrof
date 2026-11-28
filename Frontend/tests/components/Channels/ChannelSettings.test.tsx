import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ChannelSettings from "@/components/Channels/ChannelSettings";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
    const setVisibility = jest.fn();
    const setMute = jest.fn();
    const getChat = jest.fn();
    return {
        __mockSetVisibility: setVisibility,
        __mockSetMute: setMute,
        __mockGetChat: getChat,
        useManagedChats: () => ({ setVisibility, setMute }),
        useChatStore: { getState: () => ({ getChat }) },
    };
});

const {
    __mockSetVisibility: mockSetVisibility,
    __mockSetMute: mockSetMute,
    __mockGetChat: mockGetChat,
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

jest.mock("@/shared/ui/radio-group", () => {
    const React = require("react") as typeof import("react");
    const RadioContext = React.createContext<string | undefined>(undefined);

    return {
        RadioGroup: ({
            children,
            value,
            onValueChange,
        }: {
            children: React.ReactNode;
            value?: string;
            onValueChange?: (value: string) => void;
        }) => (
            <RadioContext.Provider value={value}>
                <div
                    data-testid="radio-group"
                    data-visibility={value}
                    onChange={(event: any) => onValueChange?.(event.target.value)}
                >
                    {children}
                </div>
            </RadioContext.Provider>
        ),
        RadioGroupItem: ({ id, value }: { id?: string; value: string }) => {
            const selectedValue = React.useContext(RadioContext);
            return (
                <input
                    type="radio"
                    id={id}
                    value={value}
                    name="channel-visibility"
                    checked={selectedValue === value}
                    readOnly
                />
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
        mockGetChat.mockReset();
        mockGetChat.mockReturnValue(undefined);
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

    it("shows and saves the current public visibility from the store", async () => {
        mockGetChat.mockReturnValue({ id: CHAT_ID, visibility: "public" });
        mockSetVisibility.mockResolvedValueOnce({ ok: true, data: null });
        const onClose = jest.fn();
        render(<ChannelSettings chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
        expect(screen.getByRole("radio", { name: "Public" })).toBeChecked();
        await user.click(screen.getByRole("button", { name: "Save Settings" }));
        expect(mockGetChat).toHaveBeenCalledWith(CHAT_ID);
        expect(mockSetVisibility).toHaveBeenCalledWith(CHAT_ID, "public");
        expect(onClose).toHaveBeenCalled();
    });

    it("resets the form when the stored visibility changes while the dialog is open", () => {
        mockGetChat.mockReturnValue({ id: CHAT_ID, visibility: "private" });
        const { rerender } = render(
            <ChannelSettings chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />,
        );
        expect(screen.getByRole("radio", { name: "Private" })).toBeChecked();
        mockGetChat.mockReturnValue({ id: CHAT_ID, visibility: "public" });
        rerender(<ChannelSettings chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);
        expect(screen.getByRole("radio", { name: "Public" })).toBeChecked();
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
