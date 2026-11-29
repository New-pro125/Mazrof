import { render, screen } from "@testing-library/react";

import { DevicesList } from "../../ui/components/devices-list";

describe("DevicesList", () => {
  it("disables pending session actions and removes metadata only when absent", () => {
    render(
      <DevicesList
        sessions={[{ id: "s1", current: false, lastUsedAt: null, clientIp: null }]}
        onRevoke={jest.fn()}
        pendingId="s1"
      />,
    );
    expect(screen.getByRole("button", { name: /revoke/i })).toBeDisabled();
    expect(screen.queryByTestId("session-metadata")).not.toBeInTheDocument();
  });

  it("renders session metadata when present", () => {
    render(
      <DevicesList
        sessions={[{ id: "s2", current: false, lastUsedAt: "2026-11-29", clientIp: null }]}
        onRevoke={jest.fn()}
        pendingId={null}
      />,
    );
    expect(screen.getByTestId("session-metadata")).toHaveTextContent("2026-11-29");
  });
});
