import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { useChatStore } from "@/features/chat/client/chat-store";
import { SelfDestructDialog } from "@/features/chat/ui/containers/self-destruct-dialog";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

const setSelfDestruct = jest.fn();

jest.mock("@/features/chat/client/managed-chats", () => ({
  useManagedChats: () => ({ setSelfDestruct }),
}));

jest.mock("@/shared/ui/dialog", () => {
  const React = require("react") as typeof import("react");

  return {
    Dialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    DialogContent: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="dialog-content">{children}</div>
    ),
    DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
    DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    DialogTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  };
});

jest.mock("@/shared/ui/radio-group", () => ({
  RadioGroup: ({
    children,
    value,
    onValueChange,
  }: {
    children: React.ReactNode;
    value?: string;
    onValueChange?: (value: string) => void;
  }) => (
    <div
      data-testid="radio-group"
      data-value={value}
      onChange={(event) => onValueChange?.((event.target as unknown as { value: string }).value)}
    >
      {children}
    </div>
  ),
  RadioGroupItem: ({ id, value }: { id?: string; value: string }) => (
    <input type="radio" id={id} value={value} name="self-destruct-preset" />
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

describe("SelfDestructDialog", () => {
  const user = userEvent.setup();

  beforeEach(() => {
    setSelfDestruct.mockReset();
    useChatStore.setState({ chats: [], selectedChatRoom: null, messagesByChat: {} });
  });

  it("preselects the chat's current preset", () => {
    useChatStore.setState({
      chats: [
        {
          id: CHAT_ID,
          type: "direct",
          visibility: null,
          description: null,
          title: null,
          unreadCount: 0,
          participants: [],
          createdAt: "2026-12-03T10:00:00.000Z",
          updatedAt: "2026-12-03T10:00:00.000Z",
          selfDestructPreset: "7d",
        },
      ],
      selectedChatRoom: null,
      messagesByChat: {},
    });

    render(<SelfDestructDialog chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);

    expect(screen.getByTestId("radio-group")).toHaveAttribute("data-value", "7d");
  });

  it("saves the selected preset and closes", async () => {
    setSelfDestruct.mockResolvedValueOnce({ ok: true, data: { preset: "90d" } });
    const onClose = jest.fn();

    render(<SelfDestructDialog chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
    await user.click(screen.getByLabelText("90 days"));
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(setSelfDestruct).toHaveBeenCalledWith(CHAT_ID, "90d");
    expect(onClose).toHaveBeenCalled();
  });

  it("clears the preset when Off is selected", async () => {
    setSelfDestruct.mockResolvedValueOnce({ ok: true, data: { preset: null } });

    render(<SelfDestructDialog chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);
    await user.click(screen.getByLabelText("Off"));
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(setSelfDestruct).toHaveBeenCalledWith(CHAT_ID, null);
  });
});
