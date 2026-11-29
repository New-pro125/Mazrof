import { screen, render } from "@testing-library/react";
import Image from "next/image";

import ShowProfileInfo from "@/components/Settings/ShowProfileInfo";

type AvatarProp = {
  prop: {
    url: string | undefined;
  };
};
const mockUseSettings = jest.fn();
jest.mock("@/features/settings", () => ({
  useSettings: (selector: (state: unknown) => unknown) => mockUseSettings(selector),
}));
jest.mock("../../../components/Settings/Avatar.tsx", () => ({
  __esModule: true, // This line is necessary for default exports
  default: jest.fn(
    ({ prop }: AvatarProp) =>
      prop.url && (
        <Image
          data-testid="mock-image"
          src={prop.url || ""}
          alt="mock-avatar"
          width={200}
          height={200}
        />
      ),
  ),
}));
describe("ShowProfileInfo Component", () => {
  beforeEach(() => {
    mockUseSettings.mockReset();
  });
  it("renders the profile photo", () => {
    mockUseSettings.mockImplementation((selector) =>
      selector({ viewer: { avatarUrl: "/images/Avatar-2.png", displayName: "User" } }),
    );

    render(<ShowProfileInfo />);
    expect(screen.getByTestId("mock-image")).toBeInTheDocument();
  });
  it("Not renders the profile photo", () => {
    mockUseSettings.mockImplementation((selector) =>
      selector({ viewer: { avatarUrl: null, displayName: "User" } }),
    );

    render(<ShowProfileInfo />);
    // Use queryByTestId to check for the absence of the image element
    expect(screen.queryByTestId("mock-image")).not.toBeInTheDocument();
  });

  it("renders the screen Name when provided", () => {
    mockUseSettings.mockImplementation((selector) =>
      selector({ viewer: { avatarUrl: null, displayName: "Nesma" } }),
    );

    render(<ShowProfileInfo />);
    const profilePhoto = screen.getByText("Nesma");
    expect(profilePhoto).toBeInTheDocument();
  });
});
