import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { NotificationOptInPrompt } from "@/features/notifications";
import {
  createTargetAction,
  getCapabilitiesAction,
} from "@/features/notifications/actions/targets";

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

function mockBrowserPush(permission: NotificationPermission) {
  const subscription = {
    endpoint: "https://push.example.com/sub",
    toJSON: () => ({
      endpoint: "https://push.example.com/sub",
      keys: { p256dh: "cDI1NmRoLXZhbHVl", auth: "YXV0aC12YWx1ZQ" },
    }),
    unsubscribe: jest.fn().mockResolvedValue(true),
  };
  const subscribe = jest.fn().mockResolvedValue(subscription);
  const getSubscription = jest.fn().mockResolvedValue(null);
  const register = jest.fn().mockResolvedValue({
    pushManager: { subscribe, getSubscription },
  });

  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission, requestPermission: jest.fn().mockResolvedValue("granted") },
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register, ready: Promise.resolve({ pushManager: { subscribe, getSubscription } }) },
  });
  Object.defineProperty(window, "PushManager", {
    configurable: true,
    value: function PushManager() {},
  });

  return { subscribe };
}

describe("NotificationOptInPrompt", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    (getCapabilitiesAction as jest.Mock).mockResolvedValue({ ok: true, data: webPushCapabilities });
    (createTargetAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: {
        id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
        platform: "web",
        handleHash: "a".repeat(64),
        handleHint: "oint",
        label: null,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    });
  });

  it("offers to enable notifications when this browser has no target", async () => {
    mockBrowserPush("default");

    render(<NotificationOptInPrompt />);

    expect(
      await screen.findByRole("button", { name: /enable notifications/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/new messages on this browser/i)).toBeInTheDocument();
  });

  it("registers this browser and hides after enabling", async () => {
    const { subscribe } = mockBrowserPush("default");
    const user = userEvent.setup();

    render(<NotificationOptInPrompt />);
    await user.click(await screen.findByRole("button", { name: /enable notifications/i }));

    await waitFor(() =>
      expect(createTargetAction).toHaveBeenCalledWith({
        platform: "web",
        subscription: {
          endpoint: "https://push.example.com/sub",
          p256dh: "cDI1NmRoLXZhbHVl",
          auth: "YXV0aC12YWx1ZQ",
        },
      }),
    );
    expect(subscribe).toHaveBeenCalled();
    expect(localStorage.getItem("web-push-target-id")).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c");
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: /enable notifications/i }),
      ).not.toBeInTheDocument(),
    );
  });

  it("remembers when this browser chooses not now", async () => {
    mockBrowserPush("default");
    const user = userEvent.setup();

    render(<NotificationOptInPrompt />);
    await user.click(await screen.findByRole("button", { name: /not now/i }));

    expect(localStorage.getItem("web-push-prompt-dismissed")).toBe("true");
    expect(screen.queryByRole("button", { name: /enable notifications/i })).not.toBeInTheDocument();
  });
});
