import { render, screen } from "@testing-library/react";

import ChannelChats from "@/components/Channels/ChannelChats/ChannelChats";
import ContactsList from "@/components/Contacts/ContactsList";
import GlobalSearchContactsList from "@/components/GlobalSearch/ContactsList";
import GroupChats from "@/components/Groups/GroupChats/GroupChats";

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

  it("renders group and channel rooms as unavailable", () => {
    render(
      <>
        <GroupChats />
        <ChannelChats />
      </>,
    );
    expect(screen.getAllByText("This chat type is not available yet.")).toHaveLength(2);
  });
});
