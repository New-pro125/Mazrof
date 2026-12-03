import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import {
  getCurrentDevice,
  listMyDevices,
  listUserDevices,
  registerDevice,
  replenishPrekeys,
  rotateDevice,
} from "../server/gateway";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));

const token = "access-token";
const userId = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const deviceId = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

const deviceDto = {
  deviceId,
  userId,
  identityPublicKey: "A".repeat(43),
  signingPublicKey: "B".repeat(43),
  identitySignature: "C".repeat(86),
  signedPrekeyId: 1,
  hasOneTimePreKeys: true,
  rotatedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const registrationInput = {
  signingPublicKey: "B".repeat(43),
  identityPublicKey: "A".repeat(43),
  identitySignature: "C".repeat(86),
  signedPrekey: {
    id: 1,
    publicKey: "D".repeat(43),
    signature: "E".repeat(86),
  },
  oneTimePrekeys: [{ id: 1, publicKey: "F".repeat(43) }],
};

const replenishmentInput = { oneTimePrekeys: [{ id: 2, publicKey: "G".repeat(43) }] };

describe("e2ee gateway", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("lists my devices from the data array and meta.pagination", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({
      data: [deviceDto],
      meta: { pagination: { nextCursor: "next-cursor", pageSize: 1 } },
    });

    const page = await listMyDevices(token, { limit: 1 });

    expect(page).toEqual({ items: [deviceDto], nextCursor: "next-cursor", pageSize: 1 });
    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/e2ee/devices?limit=1", {
      cache: "no-store",
      token,
    });
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it("lists another user's devices from the data array and meta.pagination", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({
      data: [deviceDto],
      meta: { pagination: { nextCursor: null, pageSize: 50 } },
    });

    const page = await listUserDevices(token, userId, { limit: 50 });

    expect(page).toEqual({ items: [deviceDto], nextCursor: null, pageSize: 50 });
    expect(backendFetchEnvelope).toHaveBeenCalledWith(
      `/api/e2ee/users/${userId}/devices?limit=50`,
      { cache: "no-store", token },
    );
  });

  it("maps a current device with no registration", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ deviceId, device: null });

    await expect(getCurrentDevice(token)).resolves.toEqual({ deviceId, device: null });
    expect(backendFetch).toHaveBeenCalledWith("/api/e2ee/devices/current", {
      cache: "no-store",
      token,
    });
  });

  it("maps a current registered device", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ deviceId, device: deviceDto });

    await expect(getCurrentDevice(token)).resolves.toEqual({ deviceId, device: deviceDto });
  });

  it("does not send a deviceId in register, rotate, or prekey bodies", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(deviceDto);

    await registerDevice(token, registrationInput);
    await rotateDevice(token, registrationInput);
    await replenishPrekeys(token, replenishmentInput);

    expect(backendFetch).toHaveBeenCalledWith("/api/e2ee/devices", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify(registrationInput),
    });
    expect(backendFetch).toHaveBeenCalledWith("/api/e2ee/devices/rotate", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify(registrationInput),
    });
    expect(backendFetch).toHaveBeenCalledWith("/api/e2ee/devices/prekeys", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify(replenishmentInput),
    });
  });
});
