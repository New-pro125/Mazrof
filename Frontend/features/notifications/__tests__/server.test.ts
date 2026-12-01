import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import { createTarget, getCapabilities, listTargets, revokeTarget } from "../server/gateway";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));

const token = "access-token";
const targetId = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

const targetDto = {
  id: targetId,
  platform: "ios",
  handleHash: "a".repeat(64),
  handleHint: "abc",
  label: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("notifications gateway", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("lists targets from the plain data array without query parameters", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([targetDto]);

    const targets = await listTargets(token);

    expect(targets).toEqual([targetDto]);
    expect(backendFetch).toHaveBeenCalledWith("/api/notifications/targets", {
      cache: "no-store",
      token,
    });
    expect(backendFetchEnvelope).not.toHaveBeenCalled();
  });

  it("creates a target with a JSON POST body", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(targetDto);
    const input = { platform: "ios" as const, handle: "device-handle" };

    const target = await createTarget(token, input);

    expect(target).toEqual(targetDto);
    expect(backendFetch).toHaveBeenCalledWith("/api/notifications/targets", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify(input),
    });
  });

  it("revokes a target through the 204 envelope without parsing a body", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });

    await expect(revokeTarget(token, targetId)).resolves.toBeUndefined();

    expect(backendFetchEnvelope).toHaveBeenCalledWith(`/api/notifications/targets/${targetId}`, {
      cache: "no-store",
      token,
      method: "DELETE",
    });
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it("fetches notification capabilities", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({
      enabled: true,
      provider: "webpush",
      webPush: { vapidPublicKey: "BOrP6Q" },
    });

    await expect(getCapabilities(token)).resolves.toEqual({
      enabled: true,
      provider: "webpush",
      webPush: { vapidPublicKey: "BOrP6Q" },
    });

    expect(backendFetch).toHaveBeenCalledWith("/api/notifications/capabilities", {
      cache: "no-store",
      token,
    });
  });
});
