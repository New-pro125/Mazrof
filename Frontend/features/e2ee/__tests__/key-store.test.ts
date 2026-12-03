/** @jest-environment node */
import { IDBFactory } from "fake-indexeddb";

import { E2eeStorageError, IndexedDbE2eeKeyStore } from "../client/key-store";
import type { StoredE2eeKeyBundle } from "../client/key-store";

const subtle = globalThis.crypto.subtle;

async function privateKey(): Promise<CryptoKey> {
  const pair = (await subtle.generateKey({ name: "X25519" }, false, [
    "deriveBits",
  ])) as CryptoKeyPair;
  return pair.privateKey;
}

async function record(
  userId: string,
  deviceId: string,
  overrides: Partial<StoredE2eeKeyBundle> = {},
): Promise<StoredE2eeKeyBundle> {
  const key = await privateKey();
  const now = "2026-12-03T00:00:00.000Z";

  return {
    id: `${userId}:${deviceId}`,
    version: 1,
    userId,
    deviceId,
    createdAt: now,
    registeredAt: null,
    active: {
      signingPrivateKey: key,
      identityPrivateKey: key,
      signingPublicKey: "B".repeat(43),
      identityPublicKey: "A".repeat(43),
      identitySignature: "C".repeat(86),
      signedPrekey: {
        id: 1,
        privateKey: key,
        publicKey: "D".repeat(43),
        signature: "E".repeat(86),
      },
      oneTimePrekeys: [{ id: 2, privateKey: key, publicKey: "F".repeat(43) }],
      createdAt: now,
    },
    pendingRotation: null,
    ...overrides,
  };
}

function newStore(): IndexedDbE2eeKeyStore {
  return new IndexedDbE2eeKeyStore(new IDBFactory() as unknown as IDBFactory);
}

describe("IndexedDbE2eeKeyStore", () => {
  it("keys records by user and device", async () => {
    const store = newStore();
    const first = await record("user-1", "device-1");
    const second = await record("user-1", "device-2");

    await store.createIfAbsent(first);
    await store.createIfAbsent(second);

    await expect(store.get("user-1", "device-1")).resolves.toMatchObject({
      id: "user-1:device-1",
    });
    await expect(store.get("user-1", "device-2")).resolves.toMatchObject({
      id: "user-1:device-2",
    });
    await expect(store.get("user-2", "device-1")).resolves.toBeNull();
  });

  it("returns the existing record when createIfAbsent loses a race", async () => {
    const store = newStore();
    const original = await record("user-1", "device-1", {
      registeredAt: "2026-12-03T01:00:00.000Z",
    });
    await store.createIfAbsent(original);

    const raced = await record("user-1", "device-1", {
      active: { ...original.active!, identityPublicKey: "G".repeat(43) },
    });
    const result = await store.createIfAbsent(raced);

    expect(result.registeredAt).toBe("2026-12-03T01:00:00.000Z");
    expect(result.active?.identityPublicKey).toBe("A".repeat(43));
  });

  it("round-trips a non-extractable CryptoKey", async () => {
    const store = newStore();
    const stored = await record("user-1", "device-1");
    const publicKey = (await subtle.generateKey({ name: "X25519" }, false, [
      "deriveBits",
    ])) as CryptoKeyPair;
    stored.active!.signedPrekey.privateKey = stored.active!.identityPrivateKey;

    await store.createIfAbsent(stored);
    const loaded = await store.get("user-1", "device-1");

    expect(loaded?.active?.identityPrivateKey).toBeInstanceOf(CryptoKey);
    expect(loaded?.active?.identityPrivateKey.extractable).toBe(false);
    expect(loaded?.active?.identityPrivateKey.algorithm.name).toBe("X25519");
    await expect(
      subtle.deriveBits(
        { name: "X25519", public: publicKey.publicKey },
        loaded!.active!.identityPrivateKey,
        256,
      ),
    ).resolves.toBeInstanceOf(ArrayBuffer);
  });

  it("persists an active bundle and a pending rotation", async () => {
    const store = newStore();
    const active = await record("user-1", "device-1");
    const pending = await record("user-1", "device-1");
    const combined: StoredE2eeKeyBundle = {
      ...active,
      pendingRotation: pending.active,
    };

    await store.put(combined);

    const loaded = await store.get("user-1", "device-1");
    expect(loaded?.active?.identityPublicKey).toBe("A".repeat(43));
    expect(loaded?.pendingRotation?.identityPublicKey).toBe("A".repeat(43));
  });

  it("deletes a record", async () => {
    const store = newStore();
    await store.createIfAbsent(await record("user-1", "device-1"));

    await store.delete("user-1", "device-1");

    await expect(store.get("user-1", "device-1")).resolves.toBeNull();
  });

  it("reports an open failure as E2eeStorageError", async () => {
    const store = new IndexedDbE2eeKeyStore({
      open: () => {
        throw new Error("indexedDB unavailable");
      },
    } as unknown as IDBFactory);

    await expect(store.get("user-1", "device-1")).rejects.toBeInstanceOf(E2eeStorageError);
  });
});
