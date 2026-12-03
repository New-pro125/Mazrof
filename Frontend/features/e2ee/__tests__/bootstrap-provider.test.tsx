import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { SessionUser } from "@/shared/lib/session";

import type { E2eeBootstrapDeps } from "../client/bootstrap";
import type { GeneratedE2eeKeyMaterial } from "../client/crypto";
import type { E2eeKeyStore, StoredE2eeKeyBundle } from "../client/key-store";
import { E2eeBootstrapProvider, useE2eeBootstrap } from "../client/use-e2ee-bootstrap";

jest.mock("../client/e2ee-dependencies", () => ({
  createDefaultE2eeDependencies: jest.fn(),
}));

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

const material: GeneratedE2eeKeyMaterial = {
  signingPrivateKey: {} as CryptoKey,
  identityPrivateKey: {} as CryptoKey,
  signingPublicKey: "S".repeat(43),
  identityPublicKey: "I".repeat(43),
  identitySignature: "C".repeat(86),
  signedPrekey: {
    id: 1,
    privateKey: {} as CryptoKey,
    publicKey: "P".repeat(43),
    signature: "D".repeat(86),
  },
  oneTimePrekeys: [{ id: 2, privateKey: {} as CryptoKey, publicKey: "O".repeat(43) }],
};

const device = {
  deviceId: "device-1",
  userId: "user-1",
  identityPublicKey: material.identityPublicKey,
  signingPublicKey: material.signingPublicKey,
  identitySignature: material.identitySignature,
  signedPrekeyId: 1,
  hasOneTimePreKeys: true,
  rotatedAt: null,
  createdAt: "2026-12-03T00:00:00.000Z",
};

class MemoryStore implements E2eeKeyStore {
  records = new Map<string, StoredE2eeKeyBundle>();
  async get(userId: string, deviceId: string) {
    return this.records.get(`${userId}:${deviceId}`) ?? null;
  }
  async createIfAbsent(record: StoredE2eeKeyBundle) {
    this.records.set(`${record.userId}:${record.deviceId}`, record);
    return record;
  }
  async put(record: StoredE2eeKeyBundle) {
    this.records.set(`${record.userId}:${record.deviceId}`, record);
  }
  async delete(userId: string, deviceId: string) {
    this.records.delete(`${userId}:${deviceId}`);
  }
}

function dependencies(getCurrentDevice: jest.Mock): E2eeBootstrapDeps {
  return {
    crypto: {
      isSupported: jest.fn(async () => true),
      createKeyMaterial: jest.fn(async () => material),
    },
    keyStore: new MemoryStore(),
    actions: {
      getCurrentDevice,
      register: jest.fn(),
      rotate: jest.fn(),
    },
  };
}

function Probe() {
  const value = useE2eeBootstrap();

  return (
    <div>
      <span data-testid="status">{value?.status ?? "no-context"}</span>
      <button type="button" onClick={value?.retry}>
        Retry setup
      </button>
    </div>
  );
}

describe("E2eeBootstrapProvider", () => {
  it("renders children immediately and stays idle without a verified session", async () => {
    const getCurrentDevice = jest.fn();
    render(
      <E2eeBootstrapProvider session={null} dependencies={dependencies(getCurrentDevice)}>
        <Probe />
      </E2eeBootstrapProvider>,
    );

    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    await waitFor(() => expect(getCurrentDevice).not.toHaveBeenCalled());
  });

  it("runs setup for a verified session and exposes the final status", async () => {
    const getCurrentDevice = jest.fn().mockResolvedValue({
      ok: true,
      data: { deviceId: "device-1", device: null },
    });
    const deps = dependencies(getCurrentDevice);
    deps.actions.register = jest.fn().mockResolvedValue({ ok: true, data: device });

    render(
      <E2eeBootstrapProvider session={session} dependencies={deps}>
        <Probe />
      </E2eeBootstrapProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("ready"));
  });

  it("retries after an error", async () => {
    const getCurrentDevice = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { code: "HTTP_ERROR", message: "offline" } })
      .mockResolvedValueOnce({ ok: true, data: { deviceId: "device-1", device } });
    const deps = dependencies(getCurrentDevice);
    deps.keyStore.createIfAbsent = jest.fn();
    deps.keyStore.get = jest.fn().mockResolvedValue({
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...material, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });

    render(
      <E2eeBootstrapProvider session={session} dependencies={deps}>
        <Probe />
      </E2eeBootstrapProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("error"));
    await userEvent.click(screen.getByRole("button", { name: "Retry setup" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("ready"));
  });
});
