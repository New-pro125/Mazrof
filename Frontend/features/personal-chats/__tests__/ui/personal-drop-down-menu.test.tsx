import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PersonalDropDownMenu } from "@/features/personal-chats";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/groups", () => ({
  MuteNotification: ({ chatId, isOpen }: { chatId: string; isOpen: boolean }) => (
    <div data-testid="mute-notification" data-chat-id={chatId} data-open={String(isOpen)} />
  ),
}));

jest.mock("@/features/chat/ui/containers/self-destruct-dialog", () => ({
  SelfDestructDialog: ({ chatId, isOpen }: { chatId: string; isOpen: boolean }) => (
    <div data-testid="self-destruct-dialog" data-chat-id={chatId} data-open={String(isOpen)} />
  ),
}));

jest.mock("@/shared/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuItem: ({
    children,
    onClick,
  }: {
    children: React.ReactNode;
    onClick?: () => void;
  }) => <button onClick={onClick}>{children}</button>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
}));

jest.mock("@/shared/ui/icons", () => ({
  ThreeDotsIcon: () => <span>dots</span>,
}));

describe("PersonalDropDownMenu", () => {
  it("opens the mute dialog for the selected direct chat", async () => {
    const user = userEvent.setup();
    render(<PersonalDropDownMenu chatId={CHAT_ID} />);

    expect(screen.getByTestId("mute-notification")).toHaveAttribute("data-open", "false");

    await user.click(screen.getByRole("button", { name: "Mute Notifications" }));

    expect(screen.getByTestId("mute-notification")).toHaveAttribute("data-open", "true");
    expect(screen.getByTestId("mute-notification")).toHaveAttribute("data-chat-id", CHAT_ID);
  });

  it("opens the self-destruct dialog for the selected direct chat", async () => {
    const user = userEvent.setup();
    render(<PersonalDropDownMenu chatId={CHAT_ID} />);

    expect(screen.getByTestId("self-destruct-dialog")).toHaveAttribute("data-open", "false");

    await user.click(screen.getByRole("button", { name: "Self-destruct" }));

    expect(screen.getByTestId("self-destruct-dialog")).toHaveAttribute("data-open", "true");
    expect(screen.getByTestId("self-destruct-dialog")).toHaveAttribute("data-chat-id", CHAT_ID);
  });
});
