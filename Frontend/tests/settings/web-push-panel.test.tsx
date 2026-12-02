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

function mockBrowserPush(subscription: {
  endpoint: string;
  toJSON: () => unknown;
  unsubscribe: () => Promise<boolean>;
}) {
  const subscribe = jest.fn().mockResolvedValue(subscription);
  const getSubscription = jest.fn().mockResolvedValue(null);
  const register = jest.fn().mockResolvedValue({
    pushManager: { subscribe, getSubscription },
  });

  Object.defineProperty(window, "Notification", {
    configurable: true,
    value: { permission: "default", requestPermission: jest.fn().mockResolvedValue("granted") },
  });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register, ready: Promise.resolve({ pushManager: { subscribe, getSubscription } }) },
  });
  Object.defineProperty(window, "PushManager", {
    configurable: true,
    value: function PushManager() {},
  });

  return { register, subscribe, getSubscription };
}

describe("WebPushPanel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getCapabilitiesAction as jest.Mock).mockResolvedValue({ ok: true, data: webPushCapabilities });
    (listTargetsAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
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
    (revokeTargetAction as jest.Mock).mockResolvedValue({ ok: true, data: undefined });
    localStorage.clear();
  });

  it("shows unsupported when push APIs are unavailable", async () => {
    delete (window as any).Notification;
    delete (navigator as any).serviceWorker;
    delete (window as any).PushManager;

    render(<WebPushPanel />);

    expect(await screen.findByTestId("web-push-status")).toHaveTextContent(/not supported/i);
  });

  it("shows unavailable when backend web push is not configured", async () => {
    (getCapabilitiesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { enabled: true, provider: "logging", webPush: null },
    });
    mockBrowserPush({
      endpoint: "https://push.example.com/sub",
      toJSON: () => ({
        endpoint: "https://push.example.com/sub",
        keys: { p256dh: "p", auth: "a" },
      }),
      unsubscribe: jest.fn().mockResolvedValue(true),
    });

    render(<WebPushPanel />);

    expect(await screen.findByTestId("web-push-status")).toHaveTextContent(/unavailable/i);
  });

  it("enables push for the current browser and creates a target", async () => {
    const subscription = {
      endpoint: "https://push.example.com/sub",
      toJSON: () => ({
        endpoint: "https://push.example.com/sub",
        keys: { p256dh: "cDI1NmRoLXZhbHVl", auth: "YXV0aC12YWx1ZQ" },
      }),
      unsubscribe: jest.fn().mockResolvedValue(true),
    };
    const { subscribe } = mockBrowserPush(subscription);
    const user = userEvent.setup();
    render(<WebPushPanel />);

    await screen.findByRole("button", { name: /enable notifications/i });
    await user.click(screen.getByRole("button", { name: /enable notifications/i }));

    await waitFor(() => expect(createTargetAction).toHaveBeenCalled());
    expect(subscribe).toHaveBeenCalled();
    expect(createTargetAction).toHaveBeenCalledWith({
      platform: "web",
      subscription: {
        endpoint: "https://push.example.com/sub",
        p256dh: "cDI1NmRoLXZhbHVl",
        auth: "YXV0aC12YWx1ZQ",
      },
    });
    expect(await screen.findByTestId("web-push-status")).toHaveTextContent(/enabled/i);
  });

  it("disables push by unsubscribing and revoking the stored target", async () => {
    const subscription = {
      endpoint: "https://push.example.com/sub",
      toJSON: () => ({
        endpoint: "https://push.example.com/sub",
        keys: { p256dh: "cDI1NmRoLXZhbHVl", auth: "YXV0aC12YWx1ZQ" },
      }),
      unsubscribe: jest.fn().mockResolvedValue(true),
    };
    const getSubscription = jest.fn().mockResolvedValue(subscription);
    const register = jest
      .fn()
      .mockResolvedValue({ pushManager: { getSubscription, subscribe: jest.fn() } });
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "granted", requestPermission: jest.fn().mockResolvedValue("granted") },
    });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        register,
        ready: Promise.resolve({ pushManager: { getSubscription, subscribe: jest.fn() } }),
      },
    });
    Object.defineProperty(window, "PushManager", {
      configurable: true,
      value: function PushManager() {},
    });
    localStorage.setItem("web-push-target-id", "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c");

    const user = userEvent.setup();
    render(<WebPushPanel />);

    await screen.findByRole("button", { name: /disable notifications/i });
    await user.click(screen.getByRole("button", { name: /disable notifications/i }));

    await waitFor(() =>
      expect(revokeTargetAction).toHaveBeenCalledWith({
        targetId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
      }),
    );
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });

  it("states that the setting applies to this browser only", async () => {
    mockBrowserPush({
      endpoint: "https://push.example.com/sub",
      toJSON: () => ({
        endpoint: "https://push.example.com/sub",
        keys: { p256dh: "p", auth: "a" },
      }),
      unsubscribe: jest.fn().mockResolvedValue(true),
    });
    render(<WebPushPanel />);

    expect(await screen.findByText(/other devices are not affected/i)).toBeInTheDocument();
  });

  it("shows an error when notification permission is denied", async () => {
    mockBrowserPush({
      endpoint: "https://push.example.com/sub",
      toJSON: () => ({
        endpoint: "https://push.example.com/sub",
        keys: { p256dh: "p", auth: "a" },
      }),
      unsubscribe: jest.fn().mockResolvedValue(true),
    });
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "denied", requestPermission: jest.fn().mockResolvedValue("denied") },
    });
    const user = userEvent.setup();
    render(<WebPushPanel />);

    await screen.findByRole("button", { name: /enable notifications/i });
    await user.click(screen.getByRole("button", { name: /enable notifications/i }));

    expect(await screen.findByTestId("web-push-error")).toHaveTextContent(/permission/i);
    expect(createTargetAction).not.toHaveBeenCalled();
  });
});
