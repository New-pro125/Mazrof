import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { handleOnClick } from "../../client/navigation";
import { useSettingsPageType, useWhoCanAttributes } from "../../client/ui-state";
import { useSettings } from "../../client/use-settings";
import { PrivacySecurity } from "../../ui/containers/privacy-security";

jest.mock("../../client/navigation", () => ({
  handleOnClick: jest.fn(),
}));

jest.mock("../../client/use-settings", () => ({
  useSettings: jest.fn(),
}));

jest.mock("../../client/ui-state", () => ({
  useSettingsPageType: jest.fn(),
  useWhoCanAttributes: jest.fn(),
}));

describe("PrivacySecurity Component", () => {
  const mockSetPageName = jest.fn();
  const mockSetWhoCanAttributes = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock the provider-backed selectors
    (useSettings as unknown as jest.Mock).mockImplementation((selector) =>
      selector({
        privacy: {
          storiesVisibility: "everyone",
          profilePhotoVisibility: "nobody",
          lastSeenVisibility: "everyone",
          readReceiptsEnabled: true,
        },
      }),
    );

    (useSettingsPageType as unknown as jest.Mock).mockReturnValue({
      settingPageName: "Privacy Settings",
      setPageName: mockSetPageName,
    });

    (useWhoCanAttributes as unknown as jest.Mock).mockReturnValue({
      setWhoCanAttributes: mockSetWhoCanAttributes,
    });
  });

  test("renders privacy settings from the provider snapshot", () => {
    render(<PrivacySecurity />);

    expect(screen.getByText("Blocked Users")).toBeInTheDocument();
    expect(screen.getByText("Privacy")).toBeInTheDocument();
    expect(screen.getByText("Who can see my story?")).toBeInTheDocument();
    expect(screen.getAllByText("everyone")).toHaveLength(2);
    expect(screen.getByText("Who can see my profile photo?")).toBeInTheDocument();
    expect(screen.getByText("nobody")).toBeInTheDocument();
    expect(screen.getByText("Who can see my Last seen time?")).toBeInTheDocument();
    expect(screen.getByText("Who can see read receipts ?")).toBeInTheDocument();
    expect(screen.getByText("Enabled")).toBeInTheDocument();
  });

  test("calls handleOnClick when Blocked Users is clicked", async () => {
    render(<PrivacySecurity />);

    const blockedUsersButton = screen.getByText("Blocked Users");
    await userEvent.click(blockedUsersButton);

    expect(handleOnClick).toHaveBeenCalledWith(
      expect.any(Object), // The event object
      "Block",
      mockSetPageName,
    );
  });

  test("calls setWhoCanAttributes and navigates to Privacy page when Who Can buttons are clicked", async () => {
    render(<PrivacySecurity />);

    const storyButton = screen.getByText("Who can see my story?");
    await userEvent.click(storyButton);

    expect(mockSetWhoCanAttributes).toHaveBeenCalledWith({
      title: "Stories",
      privacyName: "storyVisibility",
      value: "everyone",
    });
    expect(mockSetPageName).toHaveBeenCalledWith("Privacy");

    const profilePhotoButton = screen.getByText("Who can see my profile photo?");
    await userEvent.click(profilePhotoButton);

    expect(mockSetWhoCanAttributes).toHaveBeenCalledWith({
      title: "Profile Photo",
      privacyName: "profilePicVisibility",
      value: "nobody",
    });
    expect(mockSetPageName).toHaveBeenCalledWith("Privacy");

    const lastSeenButton = screen.getByText("Who can see my Last seen time?");
    await userEvent.click(lastSeenButton);

    expect(mockSetWhoCanAttributes).toHaveBeenCalledWith({
      title: "Last Seen",
      privacyName: "lastSeenVisibility",
      value: "everyone",
    });
    expect(mockSetPageName).toHaveBeenCalledWith("Privacy");

    const readReceiptsButton = screen.getByText("Who can see read receipts ?");
    await userEvent.click(readReceiptsButton);

    expect(mockSetWhoCanAttributes).toHaveBeenCalledWith({
      title: "Read Receipts",
      privacyName: "readReceiptsEnabled",
      value: "everyone",
    });
    expect(mockSetPageName).toHaveBeenCalledWith("Privacy");
  });
});
