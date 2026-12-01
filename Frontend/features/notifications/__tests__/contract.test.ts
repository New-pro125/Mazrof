import { createTargetInputSchema } from "../contract/inputs";

const webTarget = {
  platform: "web" as const,
  subscription: {
    endpoint: "https://push.example.com/subscribe/123",
    p256dh: "abc-def_123",
    auth: "XYZ_-987",
  },
};

describe("createTargetInputSchema", () => {
  it("accepts a valid HTTPS web push subscription", () => {
    expect(createTargetInputSchema.safeParse(webTarget).success).toBe(true);
  });

  it("rejects a non-HTTPS push endpoint", () => {
    const result = createTargetInputSchema.safeParse({
      ...webTarget,
      subscription: { ...webTarget.subscription, endpoint: "http://push.example.com/subscribe" },
    });

    expect(result.success).toBe(false);
  });

  it("rejects keys that are not base64url", () => {
    const result = createTargetInputSchema.safeParse({
      ...webTarget,
      subscription: { ...webTarget.subscription, p256dh: "not base64url!" },
    });

    expect(result.success).toBe(false);
  });

  it("rejects unknown fields in a web push subscription", () => {
    const result = createTargetInputSchema.safeParse({
      ...webTarget,
      subscription: { ...webTarget.subscription, unexpected: true },
    });

    expect(result.success).toBe(false);
  });

  it("rejects unknown fields on a target", () => {
    const result = createTargetInputSchema.safeParse({ ...webTarget, unexpected: true });

    expect(result.success).toBe(false);
  });
});
