import { render, screen, fireEvent, waitFor } from "@testing-library/react";

import {
  SetDarkMode,
  SetShowContacts,
  ShowContacts,
  SetShowGlobalSearch,
  ShowGlobalSearch,
} from "@/shared/lib/shell-props";

import { ChatsSearchBar } from "../../ui/components/chats-search-bar";

describe("ChatsSearchBar", () => {
  const mockSetDarkMode: SetDarkMode = jest.fn();
  const mockSetShowContacts: SetShowContacts = jest.fn();
  const mockSetShowGlobalSearch: SetShowGlobalSearch = jest.fn();
  const mockNavigate = jest.fn();
  const mockPersistDarkMode = jest.fn();
  const mockOnShowMentions = jest.fn();

  const sideBarProps = {
    setDarkMode: mockSetDarkMode,
    showContacts: false as ShowContacts,
    setShowContacts: mockSetShowContacts,
    showGlobalSearch: false as ShowGlobalSearch,
    setShowGlobalSearch: mockSetShowGlobalSearch,
    initialDarkMode: false,
    navigate: mockNavigate,
    persistDarkMode: mockPersistDarkMode,
    onShowMentions: mockOnShowMentions,
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("renders ChatsSearchBar with logo and title", () => {
    render(<ChatsSearchBar {...sideBarProps} />);

    expect(screen.getByAltText("App Logo")).toBeInTheDocument();
    expect(screen.getByText("Mazrof")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Search")).toHaveAttribute("data-test", "sidebar-searchbar");
    expect(screen.getByRole("button")).toHaveAttribute("data-test", "sidebar-menuButton");
  });

  test("opens and closes menu", async () => {
    render(<ChatsSearchBar {...sideBarProps} />);

    // Open menu
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("Settings")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toHaveAttribute("data-test", "sidebar-settings");

    // Close menu by clicking again
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => {
      expect(screen.queryByText("Settings")).not.toBeInTheDocument();
    });
  });

  test("opens the mentions view when Mentions option is clicked", () => {
    render(<ChatsSearchBar {...sideBarProps} />);

    fireEvent.click(screen.getByRole("button"));
    fireEvent.click(screen.getByText("Mentions"));

    expect(mockOnShowMentions).toHaveBeenCalledTimes(1);
  });

  test("navigates to 'Stories' page when Stories option is clicked", () => {
    render(<ChatsSearchBar {...sideBarProps} />);

    // Open menu
    fireEvent.click(screen.getByRole("button"));

    const storiesItem = screen.getByText("Stories");

    // Click on the Stories menu item
    fireEvent.click(storiesItem);

    expect(mockNavigate).toHaveBeenCalledWith("/stories");
  });

  test("toggles contacts visibility when Contacts option is clicked", () => {
    render(<ChatsSearchBar {...sideBarProps} />);

    // Open menu
    fireEvent.click(screen.getByRole("button"));

    const contactsItem = screen.getByText("Contacts");

    // Click on Contacts menu item
    fireEvent.click(contactsItem);

    // Expect the mock function to be called with a function that toggles the value
    expect(mockSetShowContacts).toHaveBeenCalled();
  });

  test("toggles global search visibility when Global Search option is clicked", () => {
    render(<ChatsSearchBar {...sideBarProps} />);

    // Open menu
    fireEvent.click(screen.getByRole("button"));

    const globalSearchItem = screen.getByText("Global Search");

    // Click on Global Search menu item
    fireEvent.click(globalSearchItem);

    // Expect the mock function to be called with a function that toggles the value
    expect(mockSetShowGlobalSearch).toHaveBeenCalled();
  });
});
