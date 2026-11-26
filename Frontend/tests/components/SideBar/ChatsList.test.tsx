import { fireEvent, render, screen } from "@testing-library/react";

import ChatList from "@/components/SideBar/ChatsList"; // Adjust path if necessary
import { useMessagesStore, useSelectedChatRoom } from "@/store/user";

// Mocking the chat-room store hooks (ChatList renders the messages store)
jest.mock("../../../store/user", () => ({
    useSelectedChatRoom: jest.fn(() => ({ selectedChatRoom: null, setChatRoom: jest.fn() })),
    useMessagesStore: jest.fn(() => ({ chatMessages: [], getChat: jest.fn() })),
    useWhoAmI: jest.fn(() => ({ user: null, setWhoAmI: jest.fn() })),
}));

// Mocking the Avatar component
jest.mock("../../../components/SideBar/Avatar", () => {
    return jest.fn(({ name }) => <div data-testid={`avatar-mock-${name}`}>Avatar</div>);
});

describe("ChatList", () => {
    const mockSetChatRoom = jest.fn();

    beforeEach(() => {
        (useSelectedChatRoom as unknown as jest.Mock).mockReturnValue({
            setChatRoom: mockSetChatRoom,
        });
        (useMessagesStore as unknown as jest.Mock).mockReturnValue({
            chatMessages: chatsList,
            getChat: (id: number) => chatsList.find((chat) => chat.id === id),
        });
    });

    const chatsList = [
        {
            id: 1,
            secondUser: {
                username: "John Doe",
                photo: "https://example.com/avatar1.jpg",
            },
            lastMessage: {
                content: JSON.stringify({ type: "message", text: "Hey, how are you?" }),
                createdAt: "10:30 AM",
            },
            messagesCount: 2,
        },
        {
            id: 2,
            secondUser: {
                username: "Jane Smith",
                photo: "",
            },
            lastMessage: {
                content: JSON.stringify({ type: "message", text: "Let's catch up soon!" }),
                createdAt: "9:00 AM",
            },
            messagesCount: 0,
        },
    ];

    test("renders chat list correctly", () => {
        render(<ChatList />);

        // Check if chat names are rendered
        expect(screen.getByText("John Doe")).toBeInTheDocument();
        expect(screen.getByText("Jane Smith")).toBeInTheDocument();

        // Check if chat times are rendered
        expect(screen.getByText("10:30 AM")).toBeInTheDocument();
        expect(screen.getByText("9:00 AM")).toBeInTheDocument();

        // Check if the last messages are rendered
        expect(screen.getByText("Hey, how are you?")).toBeInTheDocument();
        expect(screen.getByText("Let's catch up soon!")).toBeInTheDocument();
    });

    test("renders unread count badge when unreadCount is greater than 0", () => {
        render(<ChatList/>);

        // Check if the unread count badge is displayed for John Doe
        expect(screen.getByText("2")).toBeInTheDocument();
    });

    test("renders image avatar for chats with avatar", () => {
        render(<ChatList/>);

        // Ensure the avatar mock is rendered for John Doe
        expect(screen.getByTestId("avatar-mock-John Doe")).toBeInTheDocument();
    });

    test("calls setChatRoom when a chat item is clicked", () => {
        render(<ChatList />);

        // Click on the first chat (John Doe)
        fireEvent.click(screen.getByText("John Doe"));

        // Check if the selected chat room is set from the messages store
        expect(mockSetChatRoom).toHaveBeenCalledWith(chatsList[0]);
    });
});
