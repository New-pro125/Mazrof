import { render, screen } from "@testing-library/react";

import ChannelChats from "@/components/Channels/ChannelChats/ChannelChats";
import ContactsList from "@/components/Contacts/ContactsList";
import GlobalSearchContactsList from "@/components/GlobalSearch/ContactsList";
import GroupChats from "@/components/Groups/GroupChats/GroupChats";

jest.mock("@/features/chat", () => ({
  ...jest.requireActual("@/features/chat"),
  ManagedChatRoom: ({ chatType }: { chatType: string }) => (
    <div data-testid="managed-chat-room">{chatType}</div>
  ),
}));

describe("deferred chat views", () => {
  it("renders contacts as an empty state without legacy services", () => {
    render(<ContactsList />);
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });

  it("renders global search results as an empty state", () => {
    render(
      <GlobalSearchContactsList
        groupedContacts={{ users: [], groups: [], channels: [] }}
        setShowGlobalSearch={jest.fn()}
        showGlobalSearch={true}
      />,
    );
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });

  it("renders group and channel rooms through ManagedChatRoom", () => {
    render(
      <>
        <GroupChats />
        <ChannelChats />
      </>,
    );
    const rooms = screen.getAllByTestId("managed-chat-room");
    expect(rooms).toHaveLength(2);
    expect(rooms[0]).toHaveTextContent("group");
    expect(rooms[1]).toHaveTextContent("channel");
  });
});
