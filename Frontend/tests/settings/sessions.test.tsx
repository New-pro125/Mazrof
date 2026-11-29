import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { SessionItem } from "@/features/settings";
import { DevicesList } from "@/features/settings/ui/components/devices-list";

const sessions: SessionItem[] = [
  {
    id: "s-current",
    deviceName: "Chrome on macOS",
    deviceType: "desktop",
    clientIp: "192.168.1.1",
    userAgent: "Mozilla/5.0",
    createdAt: "2026-01-01T00:00:00.000Z",
    lastUsedAt: "2026-01-02T00:00:00.000Z",
    expiresAt: "2026-02-01T00:00:00.000Z",
    current: true,
  },
  {
    id: "s-other",
    deviceName: "Telegram on iPhone",
    deviceType: "mobile",
    clientIp: null,
    userAgent: null,
    createdAt: "2026-01-03T00:00:00.000Z",
    lastUsedAt: null,
    expiresAt: "2026-02-03T00:00:00.000Z",
    current: false,
  },
];

describe("devices list", () => {
  it("labels the current session as This device and disables its revoke button", () => {
    render(<DevicesList sessions={sessions} onRevoke={jest.fn()} />);

    expect(screen.getByText("This device")).toBeInTheDocument();
    const revokeButtons = screen.getAllByRole("button", { name: /revoke/i });
    expect(revokeButtons[0]).toBeDisabled();
    expect(revokeButtons[1]).toBeEnabled();
    expect(screen.getByText("Chrome on macOS")).toBeInTheDocument();
  });

  it("passes the session id to the revoke callback", async () => {
    const onRevoke = jest.fn();
    render(<DevicesList sessions={sessions} onRevoke={onRevoke} />);

    await userEvent.click(screen.getAllByRole("button", { name: /revoke/i })[1]);

    expect(onRevoke).toHaveBeenCalledWith("s-other");
  });
});
