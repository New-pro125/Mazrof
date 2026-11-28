import { fireEvent, render, screen } from "@testing-library/react";

import InfoChatBar from "@/components/Chats/InfoChatBar";

jest.mock("next/image", () => ({
  __esModule: true,
  default: (props: { alt: string }) => <span>{props.alt}</span>,
}));
jest.mock("@/components/SideBar/Avatar", () => ({
  __esModule: true,
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));
jest.mock("@/components/Voicecalls/Voicecall", () => ({
  __esModule: true,
  default: () => <div>Voice call</div>,
}));
jest.mock("@/utils/icons", () => ({
  LeftArrowIcon: () => <span>left</span>,
  VoiceCallIcon: () => <span>voice</span>,
  VideoCallIcon: () => <span>video</span>,
}));
jest.mock("@/features/chat", () => ({
  useChatStore: (selector: (state: unknown) => unknown) => selector({ setSelectedChat: jest.fn() }),
}));
jest.mock("@/components/PersonalChats/PersonalDropDownMenu", () => ({
  __esModule: true,
  default: () => <div>menu</div>,
}));

describe("InfoChatBar search", () => {
  it("submits and closes through the search props", () => {
    const onChange = jest.fn();
    const onSubmit = jest.fn();
    const onClose = jest.fn();

    render(
      <InfoChatBar
        name="Bob"
        chatType="personalChat"
        search={{
          value: "hello",
          onChange,
          onSubmit,
          onClose,
          busy: false,
        }}
      />,
    );

    const input = screen.getByLabelText("Search messages");
    expect(input).toHaveValue("hello");
    fireEvent.change(input, { target: { value: "world" } });
    expect(onChange).toHaveBeenCalledWith("world");

    fireEvent.click(screen.getByRole("button", { name: "Submit search" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close search" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("disables the control and exposes the reason", () => {
    render(
      <InfoChatBar
        name="Secret"
        chatType="personalChat"
        search={{
          value: "",
          onChange: jest.fn(),
          onSubmit: jest.fn(),
          onClose: jest.fn(),
          busy: false,
          disabled: true,
          disabledReason: "Search is unavailable in secret chats",
        }}
      />,
    );

    expect(screen.getByLabelText("Search messages")).toBeDisabled();
    expect(screen.getByTitle("Search is unavailable in secret chats")).toBeInTheDocument();
  });
});
