import { render, screen } from "@testing-library/react";

import Devices from "@/components/Settings/Devices";
import { useSettingsPageType } from "@/features/settings";

jest.mock("@/features/settings", () => ({
  useSettingsPageType: jest.fn(),
}));

jest.mock("../../../components/Settings/Nav", () => ({
  __esModule: true,
  default: function MockNav() {
    return <div data-testid="settings-nav" />;
  },
}));

describe("Devices", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("reads the page state from the public settings barrel and shows its panel", () => {
    (useSettingsPageType as unknown as jest.Mock).mockReturnValue({
      settingPageName: "Devices",
      setPageName: jest.fn(),
    });

    render(<Devices />);

    expect(useSettingsPageType).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("devices-panel")).not.toHaveClass("hidden");
  });
});
