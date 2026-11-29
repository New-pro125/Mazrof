import type { ReactNode } from "react";

import { render, screen } from "@testing-library/react";

import { useChatStore } from "../../client/chat-store";
import { ChatRoom } from "../../ui/containers/chat-room";

type Room = { id: string; type: "direct" | "group" | "channel" };
type SlotProps = { chatId: string; role: string };

jest.mock("../../client/chat-store", () => {
  const state: { selectedChatRoom: Room | null } = { selectedChatRoom: null };
  return {
    useChatStore: Object.assign((selector: (s: unknown) => unknown) => selector(state), {
      getState: () => ({ getMessages: () => [] }),
      __setSelected: (room: Room | null) => {
        state.selectedChatRoom = room;
      },
    }),
  };
});
jest.mock("../../client/hooks", () => ({ useChatActions: () => ({ markRead: jest.fn() }) }));
jest.mock("../../ui/containers/managed-chat-room", () => ({
  ManagedChatRoom: ({
    chatType,
    groupMenu,
    channelMenu,
  }: {
    chatType: string;
    groupMenu?: (props: SlotProps) => ReactNode;
    channelMenu?: (props: SlotProps) => ReactNode;
  }) => (
    <div data-testid="managed-room">
      {chatType}
      {groupMenu?.({ chatId: "c1", role: "owner" })}
      {channelMenu?.({ chatId: "c1", role: "owner" })}
    </div>
  ),
}));

const setSelected = (useChatStore as unknown as { __setSelected: (room: Room | null) => void })
  .__setSelected;

const slots = {
  directRoom: <div>direct room</div>,
  groupMenu: ({ chatId }: SlotProps) => <div>group menu {chatId}</div>,
  channelMenu: ({ chatId }: SlotProps) => <div>channel menu {chatId}</div>,
};

it("renders the direct slot and no managed room", () => {
  setSelected({ id: "d1", type: "direct" });
  render(<ChatRoom {...slots} />);
  expect(screen.getByText("direct room")).toBeInTheDocument();
  expect(screen.queryByTestId("managed-room")).not.toBeInTheDocument();
});

it("renders only the group menu for a group room", () => {
  setSelected({ id: "c1", type: "group" });
  render(<ChatRoom {...slots} />);
  expect(screen.getByText("group menu c1")).toBeInTheDocument();
  expect(screen.queryByText("channel menu c1")).not.toBeInTheDocument();
  expect(screen.queryByText("direct room")).not.toBeInTheDocument();
});

it("renders only the channel menu for a channel room", () => {
  setSelected({ id: "h1", type: "channel" });
  render(<ChatRoom {...slots} />);
  expect(screen.getByText("channel menu c1")).toBeInTheDocument();
  expect(screen.queryByText("group menu c1")).not.toBeInTheDocument();
});
