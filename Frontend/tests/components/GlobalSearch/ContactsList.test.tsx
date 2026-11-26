import { render, screen, fireEvent } from "@testing-library/react";

import ContactsList from "@/components/GlobalSearch/ContactsList"; // Adjust the import path
import { useSelectedChatRoom } from "@/store/user"; // Adjusted the import path
import { ChannelData } from "@/types/channel";
import { GroupData } from "@/types/group";
import { SecondUser } from "@/types/user";

jest.mock("../../../store/user", () => ({
  useSelectedChatRoom: jest.fn(() => ({ selectedChatRoom: null, setChatRoom: jest.fn() })),
  useMessagesStore: jest.fn(() => ({ chatMessages: [], setMessages: jest.fn() })),
  useWhoAmI: jest.fn(() => ({ user: null, setWhoAmI: jest.fn() })),
}));

describe("ContactsList", () => {
  const mockSetShowGlobalSearch = jest.fn();
  const mockSetChatRoom = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks(); // Clear previous mocks
    (useSelectedChatRoom as unknown as jest.Mock).mockReturnValue({
      setChatRoom: mockSetChatRoom,
    });
  });

  const users: SecondUser[] = [
    {
      id: 1,
      username: "User 1",
      phone: "1234567890",
      photo: "avatar1.png",
      publicKey: "key1",
      screenName: null,
    },
    {
      id: 2,
      username: "User 2",
      phone: "9876543210",
      photo: "avatar2.png",
      publicKey: "key2",
      screenName: null,
    },
  ];

  const groups: GroupData[] = [
    {
      id: 3,
      groupSize: 2,
      community: { name: "Group 1", privacy: false, imageURL: "group1.png" },
    },
    {
      id: 4,
      groupSize: 3,
      community: { name: "Group 2", privacy: false, imageURL: "group2.png" },
    },
  ];

  const channels: ChannelData[] = [
    {
      id: 5,
      invitationLink: "channel1-link",
      canAddComments: false,
      community: { name: "Channel 1", privacy: false, imageURL: "channel1.png" },
    },
    {
      id: 6,
      invitationLink: "channel2-link",
      canAddComments: false,
      community: { name: "Channel 2", privacy: false, imageURL: "channel2.png" },
    },
  ];

  const groupedContacts = { users, groups, channels };

  test("renders correctly with users, groups, and channels", () => {
    render(
      <ContactsList
        groupedContacts={groupedContacts}
        setShowGlobalSearch={mockSetShowGlobalSearch}
        showGlobalSearch={false}
      />
    );

    // Check if individual contacts (users, groups, channels) are rendered
    expect(screen.getByText(/User 1/i)).toBeInTheDocument();
    expect(screen.getByText(/User 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Group 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Group 2/i)).toBeInTheDocument();
    expect(screen.getByText(/Channel 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Channel 2/i)).toBeInTheDocument();
  });

  test("calls handleSelect when a contact is clicked", () => {
    render(
      <ContactsList
        groupedContacts={groupedContacts}
        setShowGlobalSearch={mockSetShowGlobalSearch}
        showGlobalSearch={false}
      />
    );

    // Simulate clicking on a user
    const userElement = screen.getByText(/User 1/i);
    fireEvent.click(userElement);

    // Ensure that setChatRoom was called with the selected personal chat
    expect(mockSetChatRoom).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "personalChat",
        secondUser: expect.objectContaining({ id: 1, username: "User 1" }),
      })
    );
  });

  test("displays 'No contacts found' when there are no users, groups, or channels", () => {
    render(
      <ContactsList
        groupedContacts={{ users: [], groups: [], channels: [] }}
        setShowGlobalSearch={mockSetShowGlobalSearch}
        showGlobalSearch={false}
      />
    );

    // Check if "No contacts found" message is rendered
    expect(screen.getByText(/No contacts found/i)).toBeInTheDocument();
  });

  test("calls setShowGlobalSearch when a contact is clicked", () => {
    render(
      <ContactsList
        groupedContacts={groupedContacts}
        setShowGlobalSearch={mockSetShowGlobalSearch}
        showGlobalSearch={false}
      />
    );

    // Simulate clicking a user and check if setShowGlobalSearch is toggled
    const userElement = screen.getByText(/User 1/i);
    fireEvent.click(userElement);

    // Check if setShowGlobalSearch was called with the opposite value
    expect(mockSetShowGlobalSearch).toHaveBeenCalledWith(true); // Adjust based on the toggle logic
  });
});
