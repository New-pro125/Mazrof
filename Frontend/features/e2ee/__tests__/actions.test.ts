import { registerDeviceAction, rotateDeviceAction } from "../actions/devices";
import { replenishPrekeysAction } from "../actions/prekeys";
import {
  listMyDevicesCommand,
  listUserDevicesCommand,
  registerDeviceCommand,
  replenishPrekeysCommand,
  rotateDeviceCommand,
  fetchBundleCommand,
} from "../server/commands";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("../server/commands", () => ({
  listMyDevicesCommand: jest.fn(),
  listUserDevicesCommand: jest.fn(),
  registerDeviceCommand: jest.fn(),
  replenishPrekeysCommand: jest.fn(),
  rotateDeviceCommand: jest.fn(),
  fetchBundleCommand: jest.fn(),
}));

const deviceId = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const device = {
  deviceId,
  userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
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

describe("e2ee actions device-id boundary", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("does not forward a caller-supplied deviceId from registerDeviceAction", async () => {
    (registerDeviceCommand as jest.Mock).mockResolvedValue(device);

    await expect(registerDeviceAction({ ...registrationInput, deviceId })).resolves.toEqual({
      ok: true,
      data: device,
    });
    expect(registerDeviceCommand).toHaveBeenCalledWith(registrationInput);
  });

  it("does not forward a caller-supplied deviceId from rotateDeviceAction", async () => {
    (rotateDeviceCommand as jest.Mock).mockResolvedValue(device);

    await expect(rotateDeviceAction({ ...registrationInput, deviceId })).resolves.toEqual({
      ok: true,
      data: device,
    });
    expect(rotateDeviceCommand).toHaveBeenCalledWith(registrationInput);
  });

  it("does not forward a caller-supplied deviceId from replenishPrekeysAction", async () => {
    (replenishPrekeysCommand as jest.Mock).mockResolvedValue(undefined);

    await expect(replenishPrekeysAction({ ...replenishmentInput, deviceId })).resolves.toEqual({
      ok: true,
      data: undefined,
    });
    expect(replenishPrekeysCommand).toHaveBeenCalledWith(replenishmentInput);
  });
});
