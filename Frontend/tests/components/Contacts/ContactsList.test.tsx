/* eslint-disable testing-library/no-wait-for-multiple-assertions */
/* eslint-disable react/display-name */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import ContactsList from "@/components/Contacts/ContactsList";
import { getContactsList } from "@/services/Contacts/Contacts";
import { useSelectedChatRoom } from "@/store/user";

// Mock dependencies
jest.mock("../../../store/user", () => ({
  useSelectedChatRoom: jest.fn(() => ({ selectedChatRoom: null, setChatRoom: jest.fn() })),
  useMessagesStore: jest.fn(() => ({ chatMessages: [], setMessages: jest.fn() })),
  useWhoAmI: jest.fn(() => ({ user: null, setWhoAmI: jest.fn() })),
}));

jest.mock("../../../services/Contacts/Contacts", () => ({
  getContactsList: jest.fn(),
}));

jest.mock("../../../components/SideBar/Avatar", () => () => <div data-testid="avatar">Mock Avatar</div>);

describe("ContactsList Component", () => {
  const mockSetChatRoom = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useSelectedChatRoom as unknown as jest.Mock).mockReturnValue({
      setChatRoom: mockSetChatRoom,
    });
  });

  it("renders the list of contacts with valid avatars", async () => {
    (getContactsList as jest.Mock).mockResolvedValue([
      { id: "1", name: "Contact 1", avatar: "https://valid-url.com/avatar1.jpg" },
      { id: "2", name: "Contact 2", avatar: "https://valid-url.com/avatar2.jpg" },
    ]);

    render(<ContactsList />);

    await waitFor(() => {
      expect(screen.getByText("Contact 1")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText("Contact 2")).toBeInTheDocument();
    });

    // Check that the Image component is rendered for valid avatars
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });

  

  it("handles click events and calls setChatRoom with the correct ID", async () => {
    (getContactsList as jest.Mock).mockResolvedValue([
      { id: "1", name: "Contact 1", avatar: "https://valid-url.com/avatar1.jpg" },
    ]);

    render(<ContactsList />);

    const contact = await screen.findByText("Contact 1");
    fireEvent.click(contact);

    expect(mockSetChatRoom).toHaveBeenCalledWith(
      expect.objectContaining({ id: "1", name: "Contact 1", type: "personalChat" })
    );
  });

  it("renders a message when no contacts are found", async () => {
    (getContactsList as jest.Mock).mockResolvedValue([]);

    render(<ContactsList />);

    await waitFor(() => {
      expect(screen.getByText("No contacts found.")).toBeInTheDocument();
    });
  });
});
