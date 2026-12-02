import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PinMessage, useMessageContext } from "@/features/chat";

const mockPinMessage = jest.fn();
const mockUnpinMessage = jest.fn();

jest.mock("@/features/chat/client/hooks", () => ({
  useChatActions: () => ({
    pinMessage: (...args: unknown[]) => mockPinMessage(...args),
    unpinMessage: (...args: unknown[]) => mockUnpinMessage(...args),
  }),
}));

jest.mock("@/features/chat/client/message-provider", () => ({
  useMessageContext: jest.fn(),
}));

jest.mock("@/shared/ui/dialog", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const DialogState = React.createContext<{
    open: boolean;
    setOpen: (open: boolean) => void;
  }>({ open: false, setOpen: () => {} });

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
      <DialogState.Provider value={{ open: Boolean(open), setOpen: onOpenChange ?? (() => {}) }}>
        <div>{children}</div>
      </DialogState.Provider>
    ),
    DialogTrigger: ({ children }: { children: React.ReactNode }) => {
      const { setOpen } = React.useContext(DialogState);
      return (
        <div data-testid="pin-dialog-trigger" onClick={() => setOpen(true)}>
          {children}
        </div>
      );
    },
    DialogContent: ({ children }: { children: React.ReactNode }) => {
      const { open } = React.useContext(DialogState);
      return open ? <div role="dialog">{children}</div> : null;
    },
    DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
    DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    DialogClose: ({ children }: { children: React.ReactNode }) => {
      const { setOpen } = React.useContext(DialogState);
      return (
        <div data-testid="pin-dialog-close" onClick={() => setOpen(false)}>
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
    disabled,
    type = "button",
    className,
    "data-testid": dataTestId,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    type?: "button" | "submit";
    className?: string;
    "data-testid"?: string;
  }) => (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={className}
      data-testid={dataTestId}
    >
      {children}
    </button>
  ),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const FUTURE = new Date(Date.now() + 3_600_000).toISOString();
const PAST = new Date(Date.now() - 3_600_000).toISOString();

function messageContext(overrides: Record<string, unknown> = {}) {
  return {
    id: MESSAGE_ID,
    chatId: CHAT_ID,
    type: "text",
    text: "A message",
    pinnedAt: null,
    pinExpiresAt: null,
    ...overrides,
  };
}

describe("PinMessage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useMessageContext as jest.Mock).mockImplementation(() => messageContext());
  });

  it("pins for seven days by default", async () => {
    const user = userEvent.setup();
    mockPinMessage.mockResolvedValue({
      ok: true,
      data: { messageId: MESSAGE_ID, pinnedAt: new Date().toISOString(), expiresAt: FUTURE },
    });

    render(<PinMessage />);

    await user.click(screen.getByTestId("pin-dialog-trigger"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Pin this message for 7 days?");

    await user.click(screen.getByTestId("pin-confirm"));

    await waitFor(() => {
      expect(mockPinMessage).toHaveBeenCalledWith(CHAT_ID, MESSAGE_ID, 604800);
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("unpins a message that is still pinned", async () => {
    const user = userEvent.setup();
    (useMessageContext as jest.Mock).mockImplementation(() =>
      messageContext({ pinnedAt: new Date().toISOString(), pinExpiresAt: FUTURE }),
    );
    mockUnpinMessage.mockResolvedValue({ ok: true, data: undefined });

    render(<PinMessage />);

    expect(screen.getByTestId("pin-dialog-trigger")).toHaveTextContent("Unpin");
    await user.click(screen.getByTestId("pin-dialog-trigger"));
    expect(screen.getByRole("dialog")).toHaveTextContent("Remove this pinned message?");

    await user.click(screen.getByTestId("pin-confirm"));

    await waitFor(() => {
      expect(mockUnpinMessage).toHaveBeenCalledWith(CHAT_ID, MESSAGE_ID);
    });
    expect(mockPinMessage).not.toHaveBeenCalled();
  });

  it("treats an expired pin as unpinned", () => {
    (useMessageContext as jest.Mock).mockImplementation(() =>
      messageContext({ pinnedAt: PAST, pinExpiresAt: PAST }),
    );

    render(<PinMessage />);

    expect(screen.getByTestId("pin-dialog-trigger")).toHaveTextContent("Pin");
  });

  it("keeps the dialog open and shows a conflict message", async () => {
    const user = userEvent.setup();
    mockPinMessage.mockResolvedValue({
      ok: false,
      error: { code: "CONFLICT", message: "Pin limit reached for this chat" },
    });

    render(<PinMessage />);

    await user.click(screen.getByTestId("pin-dialog-trigger"));
    await user.click(screen.getByTestId("pin-confirm"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Pin limit reached for this chat");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
