import { shouldPromptForWebPush } from "@/features/notifications/client/web-push";

const capabilities = {
  enabled: true,
  provider: "webpush" as const,
  webPush: { vapidPublicKey: "test-key" },
};

describe("shouldPromptForWebPush", () => {
  it("prompts when this browser is eligible and has no registered target", () => {
    expect(
      shouldPromptForWebPush({
        supported: true,
        capabilities,
        permission: "default",
        hasTarget: false,
        dismissed: false,
      }),
    ).toBe(true);
  });

  it("does not prompt once this browser already registered a target", () => {
    expect(
      shouldPromptForWebPush({
        supported: true,
        capabilities,
        permission: "granted",
        hasTarget: true,
        dismissed: false,
      }),
    ).toBe(false);
  });

  it("does not prompt after this browser dismissed it", () => {
    expect(
      shouldPromptForWebPush({
        supported: true,
        capabilities,
        permission: "default",
        hasTarget: false,
        dismissed: true,
      }),
    ).toBe(false);
  });

  it("does not prompt when notification permission is denied", () => {
    expect(
      shouldPromptForWebPush({
        supported: true,
        capabilities,
        permission: "denied",
        hasTarget: false,
        dismissed: false,
      }),
    ).toBe(false);
  });

  it("does not prompt when the backend has no web push provider", () => {
    expect(
      shouldPromptForWebPush({
        supported: true,
        capabilities: { enabled: true, provider: "logging", webPush: null },
        permission: "default",
        hasTarget: false,
        dismissed: false,
      }),
    ).toBe(false);
  });

  it("does not prompt when push is unsupported", () => {
    expect(
      shouldPromptForWebPush({
        supported: false,
        capabilities,
        permission: "default",
        hasTarget: false,
        dismissed: false,
      }),
    ).toBe(false);
  });
});
