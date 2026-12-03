import type { GeneratedE2eeKeyMaterial } from "./crypto";
import type { E2eeKeyMaterial, E2eeKeyStore, StoredE2eeKeyBundle } from "./key-store";
import type { DeviceRegistrationInput } from "../contract/inputs";
import type {
  E2eeBootstrapState,
  E2eeBootstrapStatus,
  E2eeCurrentDevice,
  E2eeDevice,
} from "../domain/e2ee";
import type { ActionResult } from "@/shared/lib/action-result";
import type { SessionUser } from "@/shared/lib/session";

export type E2eeBootstrapDeps = {
  crypto: {
    isSupported(): Promise<boolean>;
    createKeyMaterial(): Promise<GeneratedE2eeKeyMaterial>;
  };
  keyStore: E2eeKeyStore;
  actions: {
    getCurrentDevice(): Promise<ActionResult<E2eeCurrentDevice>>;
    register(input: DeviceRegistrationInput): Promise<ActionResult<E2eeDevice>>;
    rotate(input: DeviceRegistrationInput): Promise<ActionResult<E2eeDevice>>;
  };
};

type Emit = (state: E2eeBootstrapState) => void;

const IDLE: E2eeBootstrapState = {
  status: "idle",
  message: null,
  registeredAt: null,
  deviceId: null,
};

function state(
  status: E2eeBootstrapStatus,
  extra: Partial<E2eeBootstrapState> = {},
): E2eeBootstrapState {
  return { ...IDLE, status, ...extra };
}

function recordId(userId: string, deviceId: string): string {
  return `${userId}:${deviceId}`;
}

function storedMaterial(
  material: GeneratedE2eeKeyMaterial,
  createdAt: string,
): E2eeKeyMaterial {
  return { ...material, createdAt };
}

function emptyRecord(userId: string, deviceId: string): StoredE2eeKeyBundle {
  return {
    id: recordId(userId, deviceId),
    version: 1,
    userId,
    deviceId,
    createdAt: new Date().toISOString(),
    registeredAt: null,
    active: null,
    pendingRotation: null,
  };
}

export function publicMaterial(material: GeneratedE2eeKeyMaterial): DeviceRegistrationInput {
  return {
    signingPublicKey: material.signingPublicKey,
    identityPublicKey: material.identityPublicKey,
    identitySignature: material.identitySignature,
    signedPrekey: {
      id: material.signedPrekey.id,
      publicKey: material.signedPrekey.publicKey,
      signature: material.signedPrekey.signature,
    },
    oneTimePrekeys: material.oneTimePrekeys.map(({ id, publicKey }) => ({ id, publicKey })),
  };
}

function matches(device: E2eeDevice, material: GeneratedE2eeKeyMaterial): boolean {
  return (
    device.identityPublicKey === material.identityPublicKey &&
    device.signingPublicKey === material.signingPublicKey
  );
}

export function createE2eeBootstrap(deps: E2eeBootstrapDeps) {
  const inFlight = new Map<string, Promise<E2eeBootstrapState>>();

  async function emit(
    emitState: Emit | undefined,
    next: E2eeBootstrapState,
  ): Promise<E2eeBootstrapState> {
    emitState?.(next);
    return next;
  }

  async function supported(): Promise<boolean> {
    try {
      return await deps.crypto.isSupported();
    } catch {
      return false;
    }
  }

  async function setup(
    session: SessionUser,
    current: E2eeCurrentDevice,
    emitState: Emit | undefined,
  ): Promise<E2eeBootstrapState> {
    const userId = session.id;
    const deviceId = current.deviceId;
    let record: StoredE2eeKeyBundle | null;

    try {
      record = await deps.keyStore.get(userId, deviceId);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    if (record?.pendingRotation) {
      const pending = record.pendingRotation;

      if (current.device && matches(current.device, pending)) {
        const promoted: StoredE2eeKeyBundle = {
          ...record,
          active: pending,
          pendingRotation: null,
          registeredAt: record.registeredAt ?? new Date().toISOString(),
        };

        try {
          await deps.keyStore.put(promoted);
        } catch {
          return emit(emitState, state("storage_unavailable", { deviceId }));
        }

        return emit(
          emitState,
          state("ready", { registeredAt: promoted.registeredAt, deviceId }),
        );
      }

      const cleared: StoredE2eeKeyBundle = { ...record, pendingRotation: null };

      try {
        await deps.keyStore.put(cleared);
      } catch {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      record = cleared;
    }

    if (!current.device) {
      if (!record?.active) {
        await emit(emitState, state("generating", { deviceId }));

        let material: GeneratedE2eeKeyMaterial;

        try {
          material = await deps.crypto.createKeyMaterial();
        } catch {
          return emit(
            emitState,
            state("error", { message: "Encryption keys could not be created.", deviceId }),
          );
        }

        const fresh: StoredE2eeKeyBundle = {
          ...emptyRecord(userId, deviceId),
          active: storedMaterial(material, new Date().toISOString()),
        };

        try {
          record = await deps.keyStore.createIfAbsent(fresh);
        } catch {
          return emit(emitState, state("storage_unavailable", { deviceId }));
        }
      }

      const active = record?.active;

      if (!active) {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      await emit(emitState, state("registering", { deviceId }));
      const result = await deps.actions.register(publicMaterial(active));

      if (result.ok === false) {
        if (result.error.code === "E2EE_DEVICE_CONFLICT") {
          let refreshed: ActionResult<E2eeCurrentDevice>;

          try {
            refreshed = await deps.actions.getCurrentDevice();
          } catch {
            return emit(
              emitState,
              state("error", { message: "Encryption setup could not reach the server.", deviceId }),
            );
          }

          if (refreshed.ok === false) {
            return emit(emitState, state("keys_missing", { deviceId }));
          }

          if (refreshed.data.device && matches(refreshed.data.device, active)) {
            const registered: StoredE2eeKeyBundle = {
              ...(record ?? emptyRecord(userId, deviceId)),
              active,
              registeredAt: new Date().toISOString(),
            };

            try {
              await deps.keyStore.put(registered);
            } catch {
              return emit(emitState, state("storage_unavailable", { deviceId }));
            }

            return emit(
              emitState,
              state("ready", { registeredAt: registered.registeredAt, deviceId }),
            );
          }

          return emit(emitState, state("keys_missing", { deviceId }));
        }

        return emit(emitState, state("error", { message: result.error.message, deviceId }));
      }

      const registered: StoredE2eeKeyBundle = {
        ...(record ?? emptyRecord(userId, deviceId)),
        active,
        registeredAt: new Date().toISOString(),
      };

      try {
        await deps.keyStore.put(registered);
      } catch {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      return emit(
        emitState,
        state("ready", { registeredAt: registered.registeredAt, deviceId }),
      );
    }

    const active = record?.active;

    if (!active || !matches(current.device, active)) {
      return emit(emitState, state("keys_missing", { deviceId }));
    }

    let registeredAt = record?.registeredAt ?? current.device.createdAt;

    if (record && record.registeredAt === null) {
      const registered: StoredE2eeKeyBundle = { ...record, registeredAt };

      try {
        await deps.keyStore.put(registered);
      } catch {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      registeredAt = registered.registeredAt;
    }

    return emit(emitState, state("ready", { registeredAt, deviceId }));
  }

  async function run(
    session: SessionUser | null,
    emitState?: Emit,
  ): Promise<E2eeBootstrapState> {
    if (!session || !session.emailVerifiedAt) {
      return emit(emitState, state("idle"));
    }

    if (!(await supported())) {
      return emit(emitState, state("unsupported"));
    }

    const existing = inFlight.get(session.id);

    if (existing) {
      return existing;
    }

    const promise = (async () => {
      await emit(emitState, state("checking"));

      let current: ActionResult<E2eeCurrentDevice>;

      try {
        current = await deps.actions.getCurrentDevice();
      } catch {
        return emit(
          emitState,
          state("error", { message: "Encryption setup could not reach the server." }),
        );
      }

      if (current.ok === false) {
        return emit(emitState, state("error", { message: current.error.message }));
      }

      return setup(session, current.data, emitState);
    })().finally(() => {
      inFlight.delete(session.id);
    });

    inFlight.set(session.id, promise);
    return promise;
  }

  async function reset(
    session: SessionUser | null,
    emitState?: Emit,
  ): Promise<E2eeBootstrapState> {
    if (!session || !session.emailVerifiedAt) {
      return emit(emitState, state("idle"));
    }

    if (!(await supported())) {
      return emit(emitState, state("unsupported"));
    }

    await emit(emitState, state("checking"));

    let current: ActionResult<E2eeCurrentDevice>;

    try {
      current = await deps.actions.getCurrentDevice();
    } catch {
      return emit(
        emitState,
        state("error", { message: "Encryption setup could not reach the server." }),
      );
    }

    if (current.ok === false) {
      return emit(emitState, state("error", { message: current.error.message }));
    }

    const userId = session.id;
    const deviceId = current.data.deviceId;
    let record: StoredE2eeKeyBundle | null;

    try {
      record = await deps.keyStore.get(userId, deviceId);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    const base = record ?? emptyRecord(userId, deviceId);
    await emit(emitState, state("generating", { deviceId }));

    let pending: E2eeKeyMaterial;

    try {
      const material = await deps.crypto.createKeyMaterial();
      pending = storedMaterial(material, new Date().toISOString());
    } catch {
      return emit(
        emitState,
        state("error", { message: "Encryption keys could not be created.", deviceId }),
      );
    }

    try {
      record = { ...base, pendingRotation: pending };
      await deps.keyStore.put(record);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    await emit(emitState, state("registering", { deviceId }));

    let rotation: ActionResult<E2eeDevice>;

    try {
      rotation = await deps.actions.rotate(publicMaterial(pending));
    } catch {
      return emit(
        emitState,
        state("error", {
          message: "Encryption keys could not be rotated. Reload to finish.",
          deviceId,
        }),
      );
    }

    let refreshed: ActionResult<E2eeCurrentDevice>;

    try {
      refreshed = await deps.actions.getCurrentDevice();
    } catch {
      return emit(
        emitState,
        state("error", {
          message: "Could not confirm the encryption key reset. Reload to finish.",
          deviceId,
        }),
      );
    }

    if (refreshed.ok === false) {
      return emit(
        emitState,
        state("error", {
          message: "Could not confirm the encryption key reset. Reload to finish.",
          deviceId,
        }),
      );
    }

    if (refreshed.data.device && matches(refreshed.data.device, pending)) {
      const promoted: StoredE2eeKeyBundle = {
        ...record,
        active: pending,
        pendingRotation: null,
        registeredAt: new Date().toISOString(),
      };

      try {
        await deps.keyStore.put(promoted);
      } catch {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      return emit(
        emitState,
        state("ready", { registeredAt: promoted.registeredAt, deviceId }),
      );
    }

    const cleared: StoredE2eeKeyBundle = { ...record, pendingRotation: null };

    try {
      await deps.keyStore.put(cleared);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    return emit(
      emitState,
      state("error", {
        message: rotation.ok === false
          ? rotation.error.message
          : "Encryption key reset was not applied. Try again.",
        deviceId,
      }),
    );
  }

  return { run, reset };
}
