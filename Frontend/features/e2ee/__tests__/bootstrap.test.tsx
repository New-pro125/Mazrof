import type { ActionResult } from "@/shared/lib/action-result";
import type { SessionUser } from "@/shared/lib/session";

import { createE2eeBootstrap } from "../client/bootstrap";
import type { E2eeBootstrapDeps } from "../client/bootstrap";
import type { GeneratedE2eeKeyMaterial } from "../client/crypto";
import type { E2eeKeyStore, StoredE2eeKeyBundle } from "../client/key-store";
import type { E2eeCurrentDevice, E2eeDevice } from "../domain/e2ee";

let materialCounter = 0;

function material(): GeneratedE2eeKeyMaterial {
  materialCounter += 1;
  const publicKey = (name: string) => `${name}${materialCounter}`.padEnd(43, "A");

  return {
    signingPrivateKey: {} as CryptoKey,
    identityPrivateKey: {} as CryptoKey,
    signingPublicKey: publicKey("S"),
    identityPublicKey: publicKey("I"),
    identitySignature: "C".repeat(86),
    signedPrekey: {
      id: materialCounter,
      privateKey: {} as CryptoKey,
      publicKey: publicKey("P"),
      signature: "D".repeat(86),
    },
    oneTimePrekeys: [
      {
        id: materialCounter + 100,
        privateKey: {} as CryptoKey,
        publicKey: publicKey("O"),
      },
    ],
  };
}

type PublicKeys = {
  identityPublicKey: string;
  signingPublicKey: string;
  identitySignature: string;
  signedPrekey: { id: number };
};

function deviceFor(value: PublicKeys, createdAt = "2026-12-03T00:00:00.000Z"): E2eeDevice {
  return {
    deviceId: "device-1",
    userId: "user-1",
    identityPublicKey: value.identityPublicKey,
    signingPublicKey: value.signingPublicKey,
    identitySignature: value.identitySignature,
    signedPrekeyId: value.signedPrekey.id,
    hasOneTimePreKeys: true,
    rotatedAt: null,
    createdAt,
  };
}

class MemoryStore implements E2eeKeyStore {
  records = new Map<string, StoredE2eeKeyBundle>();
  failGet = false;
  failPut = false;
  failCreate = false;

  async get(userId: string, deviceId: string) {
    if (this.failGet) throw new Error("storage failed");
    return this.records.get(`${userId}:${deviceId}`) ?? null;
  }

  async createIfAbsent(record: StoredE2eeKeyBundle) {
    if (this.failCreate) throw new Error("storage failed");
    const key = `${record.userId}:${record.deviceId}`;
    const existing = this.records.get(key);

    if (existing) return existing;

    this.records.set(key, record);
    return record;
  }

  async put(record: StoredE2eeKeyBundle) {
    if (this.failPut) throw new Error("storage failed");
    this.records.set(`${record.userId}:${record.deviceId}`, record);
  }

  async delete(userId: string, deviceId: string) {
    this.records.delete(`${userId}:${deviceId}`);
  }
}

const session: SessionUser = {
  id: "user-1",
  email: "user@example.com",
  displayName: "User",
  emailVerifiedAt: "2026-12-01T00:00:00.000Z",
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
};

function setup(overrides: Partial<E2eeBootstrapDeps> = {}) {
  const store = new MemoryStore();
  const actions = {
    getCurrentDevice: jest.fn<Promise<ActionResult<E2eeCurrentDevice>>, []>(),
    register: jest.fn<Promise<ActionResult<E2eeDevice>>, [unknown]>(),
    rotate: jest.fn<Promise<ActionResult<E2eeDevice>>, [unknown]>(),
  };
  const deps: E2eeBootstrapDeps = {
    crypto: {
      isSupported: jest.fn(async () => true),
      createKeyMaterial: jest.fn(async () => material()),
    },
    keyStore: store,
    actions,
    ...overrides,
  };
  const runner = createE2eeBootstrap(deps);
  const statuses: string[] = [];
  const emit = (state: { status: string }) => statuses.push(state.status);

  return { runner, store, actions, statuses, emit, deps };
}

function current(device: E2eeDevice | null): ActionResult<E2eeCurrentDevice> {
  return { ok: true, data: { deviceId: "device-1", device } };
}

describe("E2EE bootstrap", () => {
  it("does nothing without a verified session", async () => {
    const { runner, actions, emit, deps } = setup();

    await expect(runner.run(null, emit)).resolves.toMatchObject({ status: "idle" });
    await expect(
      runner.run({ ...session, emailVerifiedAt: null }, emit),
    ).resolves.toMatchObject({ status: "idle" });
    expect(deps.crypto.isSupported).not.toHaveBeenCalled();
    expect(actions.getCurrentDevice).not.toHaveBeenCalled();
  });

  it("reports unsupported cryptography before contacting the backend", async () => {
    const { runner, actions, deps } = setup({
      crypto: { isSupported: jest.fn(async () => false), createKeyMaterial: jest.fn() },
    });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "unsupported" });
    expect(actions.getCurrentDevice).not.toHaveBeenCalled();
  });

  it("reports storage_unavailable before registration when key creation cannot persist", async () => {
    const { runner, store, actions, deps } = setup();
    store.failCreate = true;
    actions.getCurrentDevice.mockResolvedValue(current(null));
    actions.register.mockResolvedValue({ ok: true, data: {} as E2eeDevice });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "storage_unavailable" });
    expect(actions.register).not.toHaveBeenCalled();
    expect(deps.crypto.createKeyMaterial).toHaveBeenCalledTimes(1);
  });

  it("generates, persists, and registers a fresh device without leaking private keys", async () => {
    const { runner, store, actions, statuses, emit } = setup();
    actions.getCurrentDevice.mockResolvedValue(current(null));
    actions.register.mockImplementation(async (input) => ({
      ok: true,
      data: deviceFor(input as PublicKeys),
    }));

    const state = await runner.run(session, emit);

    expect(statuses).toEqual(["checking", "generating", "registering", "ready"]);
    expect(state).toMatchObject({ status: "ready", deviceId: "device-1" });
    expect(typeof store.records.get("user-1:device-1")?.registeredAt).toBe("string");

    const registrationInput = actions.register.mock.calls[0][0] as Record<string, unknown>;
    expect(registrationInput).not.toHaveProperty("identityPrivateKey");
    expect(registrationInput).not.toHaveProperty("signingPrivateKey");
    expect(registrationInput).not.toHaveProperty("signedPrekey.privateKey");
    expect(registrationInput).toHaveProperty("oneTimePrekeys");
  });

  it("reuses a matching active bundle and reports ready", async () => {
    const { runner, actions, store } = setup();
    const value = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...value, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(value)));

    await expect(runner.run(session)).resolves.toMatchObject({ status: "ready" });
    expect(actions.register).not.toHaveBeenCalled();
  });

  it("reports keys_missing when the registered device has no local keys", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(material())));

    await expect(runner.run(session)).resolves.toMatchObject({ status: "keys_missing" });
    expect(actions.register).not.toHaveBeenCalled();
  });

  it("reports keys_missing when local and server public keys differ", async () => {
    const { runner, actions, store } = setup();
    const local = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...local, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(material())));

    await expect(runner.run(session)).resolves.toMatchObject({ status: "keys_missing" });
  });

  it("resolves a registration conflict when the server matches the local active bundle", async () => {
    const { runner, actions, store, deps } = setup();
    const value = material();
    deps.crypto.createKeyMaterial = jest.fn(async () => value);
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(null))
      .mockResolvedValueOnce(current(deviceFor(value)));
    actions.register.mockResolvedValue({
      ok: false,
      error: { code: "E2EE_DEVICE_CONFLICT", message: "already registered" },
    });

    const state = await runner.run(session);

    expect(state).toMatchObject({ status: "ready" });
    expect(typeof store.records.get("user-1:device-1")?.registeredAt).toBe("string");
  });

  it("reports keys_missing when a registration conflict does not match local keys", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(null))
      .mockResolvedValueOnce(current(deviceFor(material())));
    actions.register.mockResolvedValue({
      ok: false,
      error: { code: "E2EE_DEVICE_CONFLICT", message: "already registered" },
    });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "keys_missing" });
  });

  it("surfaces a network or backend error with the action message", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice.mockResolvedValue(current(null));
    actions.register.mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Backend unavailable" },
    });

    await expect(runner.run(session)).resolves.toMatchObject({
      status: "error",
      message: "Backend unavailable",
    });
  });

  it("succeeds on retry after an initial error", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(current(null));
    actions.register.mockResolvedValue({ ok: true, data: deviceFor(material()) });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "error" });
    await expect(runner.run(session)).resolves.toMatchObject({ status: "ready" });
  });

  it("promotes a leftover pending rotation when the server matches it", async () => {
    const { runner, actions, store } = setup();
    const active = material();
    const pending = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: { ...pending, createdAt: "2026-12-03T00:00:00.000Z" },
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(pending)));

    const state = await runner.run(session);

    expect(state).toMatchObject({ status: "ready" });
    const stored = store.records.get("user-1:device-1");
    expect(stored?.active?.identityPublicKey).toBe(pending.identityPublicKey);
    expect(stored?.pendingRotation).toBeNull();
  });

  it("clears a leftover pending rotation that the server does not match", async () => {
    const { runner, actions, store } = setup();
    const active = material();
    const pending = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: { ...pending, createdAt: "2026-12-03T00:00:00.000Z" },
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(active)));

    const state = await runner.run(session);

    expect(state).toMatchObject({ status: "ready" });
    const stored = store.records.get("user-1:device-1");
    expect(stored?.active?.identityPublicKey).toBe(active.identityPublicKey);
    expect(stored?.pendingRotation).toBeNull();
  });

  it("resets keys only through an explicit reset and promotes on a matching server response", async () => {
    const { runner, actions, store, deps } = setup();
    const active = material();
    const pending = material();
    deps.crypto.createKeyMaterial = jest.fn(async () => pending);
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(deviceFor(active)))
      .mockResolvedValueOnce(current(deviceFor(pending)));
    actions.rotate.mockResolvedValue({ ok: true, data: deviceFor(pending) });

    const state = await runner.reset(session);

    expect(state).toMatchObject({ status: "ready" });
    expect(actions.rotate).toHaveBeenCalledTimes(1);
    const stored = store.records.get("user-1:device-1");
    expect(stored?.pendingRotation).toBeNull();
    expect(stored?.active?.identityPublicKey).not.toBe(active.identityPublicKey);
  });

  it("keeps the pending rotation when the reset cannot be confirmed", async () => {
    const { runner, actions, store } = setup();
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(null))
      .mockResolvedValueOnce({ ok: false, error: { code: "HTTP_ERROR", message: "offline" } });
    actions.rotate.mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "offline" },
    });

    await expect(runner.reset(session)).resolves.toMatchObject({ status: "error" });
    expect(store.records.get("user-1:device-1")?.pendingRotation).not.toBeNull();
  });

  it("clears an unapplied reset and keeps the prior active material", async () => {
    const { runner, actions, store } = setup();
    const active = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(deviceFor(active)))
      .mockResolvedValueOnce(current(deviceFor(active)));
    actions.rotate.mockResolvedValue({
      ok: false,
      error: { code: "CONFLICT", message: "rotation rejected" },
    });

    const state = await runner.reset(session);

    expect(state).toMatchObject({ status: "error", message: "rotation rejected" });
    const stored = store.records.get("user-1:device-1");
    expect(stored?.active?.identityPublicKey).toBe(active.identityPublicKey);
    expect(stored?.pendingRotation).toBeNull();
  });
});
