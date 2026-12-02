import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  createTargetAction,
  getCapabilitiesAction,
  listTargetsAction,
  revokeTargetAction,
} from "@/features/notifications/actions/targets";
import { WebPushPanel } from "@/features/settings/ui/components/web-push-panel";

jest.mock("@/features/notifications/actions/targets", () => ({
  createTargetAction: jest.fn(),
  getCapabilitiesAction: jest.fn(),
  listTargetsAction: jest.fn(),
  revokeTargetAction: jest.fn(),
}));

const webPushCapabilities = {
  enabled: true,
  provider: "webpush" as const,
  webPush: { vapidPublicKey: "BOrP6Q-test-public-key" },
};

const currentTarget = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  platform: "web" as const,
  handleHash: "a".repeat(64),
  handleHint: "oint",
  label: "Work laptop",
  createdAt: "2026-11-30T12:00:00.000Z",
  updatedAt: "2026-11-30T12:00:00.000Z",
};

const otherTarget = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7d",
  platform: "web" as const,
  handleHash: "b".repeat(64),
  handleHint: "ouse",
  label: "Home browser",
  createdAt: "2026-11-29T12:00:00.000Z",
  updatedAt: "2026-11-29T12:00:00.000Z",
};

describe("WebPushPanel notification devices", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getCapabilitiesAction as jest.Mock).mockResolvedValue({ ok: true, data: webPushCapabilities });
    (createTargetAction as jest.Mock).mockResolvedValue({ ok: true, data: currentTarget });
    (listTargetsAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
    (revokeTargetAction as jest.Mock).mockResolvedValue({ ok: true, data: undefined });
    localStorage.clear();
  });

  it("lists registered devices, marks this browser, and disables its removal", async () => {
    localStorage.setItem("web-push-target-id", currentTarget.id);
    (listTargetsAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: [currentTarget, otherTarget],
    });

    render(<WebPushPanel />);

    expect(await screen.findByText("Work laptop")).toBeInTheDocument();
    expect(screen.getByText("This browser")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /remove work laptop/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /remove home browser/i })).toBeEnabled();
  });

  it("requires confirmation before removing another device and refreshes the list", async () => {
    localStorage.setItem("web-push-target-id", currentTarget.id);
    (listTargetsAction as jest.Mock)
      .mockResolvedValueOnce({ ok: true, data: [currentTarget, otherTarget] })
      .mockResolvedValueOnce({ ok: true, data: [currentTarget] });

    const user = userEvent.setup();
    render(<WebPushPanel />);

    await screen.findByText("Home browser");
    await user.click(screen.getByRole("button", { name: /remove home browser/i }));
    expect(revokeTargetAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /confirm removing home browser/i }));
    await waitFor(() =>
      expect(revokeTargetAction).toHaveBeenCalledWith({ targetId: otherTarget.id }),
    );
    await waitFor(() => expect(screen.queryByText("Home browser")).not.toBeInTheDocument());
    expect(listTargetsAction).toHaveBeenCalledTimes(2);
  });

  it("cancels removal without calling the action", async () => {
    (listTargetsAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: [currentTarget, otherTarget],
    });
    const user = userEvent.setup();
    render(<WebPushPanel />);

    await screen.findByText("Home browser");
    await user.click(screen.getByRole("button", { name: /remove home browser/i }));
    await user.click(screen.getByRole("button", { name: /cancel removing home browser/i }));

    expect(revokeTargetAction).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /remove home browser/i })).toBeInTheDocument();
  });

  it("shows an empty state when no devices are registered", async () => {
    render(<WebPushPanel />);

    expect(await screen.findByTestId("notification-targets-empty")).toHaveTextContent(
      /no notification devices/i,
    );
  });

  it("shows a list error and retries", async () => {
    (listTargetsAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "HTTP_ERROR", message: "Could not load devices" },
      })
      .mockResolvedValueOnce({ ok: true, data: [currentTarget] });

    const user = userEvent.setup();
    render(<WebPushPanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load devices/i);
    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText("Work laptop")).toBeInTheDocument();
  });

  it("keeps the device and shows an error when removal fails", async () => {
    (listTargetsAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: [currentTarget, otherTarget],
    });
    (revokeTargetAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Removal failed" },
    });

    const user = userEvent.setup();
    render(<WebPushPanel />);

    await screen.findByText("Home browser");
    await user.click(screen.getByRole("button", { name: /remove home browser/i }));
    await user.click(screen.getByRole("button", { name: /confirm removing home browser/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/removal failed/i);
    expect(screen.getByText("Home browser")).toBeInTheDocument();
  });
});
