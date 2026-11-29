import { render, screen } from "@testing-library/react";

import { useSettingsPageType } from "../../client/ui-state";
import { Devices } from "../../ui/containers/devices";

jest.mock("../../client/ui-state", () => ({
  useSettingsPageType: jest.fn(),
}));

jest.mock("../../ui/containers/nav", () => ({
  Nav: function MockNav() {
    return <div data-testid="settings-nav" />;
  },
}));

describe("Devices", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("reads the page state from the ui-state store and shows its panel", () => {
    (useSettingsPageType as unknown as jest.Mock).mockReturnValue({
      settingPageName: "Devices",
      setPageName: jest.fn(),
    });

    render(<Devices />);

    expect(useSettingsPageType).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("devices-panel")).not.toHaveClass("hidden");
  });
});
