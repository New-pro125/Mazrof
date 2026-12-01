"use client";

import { useState, useCallback } from "react";

import {
  registerDeviceAction,
  listMyDevicesAction,
  listUserDevicesAction,
  rotateDeviceAction,
} from "@/features/e2ee/actions/devices";
import { replenishPrekeysAction, fetchBundleAction } from "@/features/e2ee/actions/prekeys";
import type { E2eeDevice, E2eeBundle } from "@/features/e2ee/domain/e2ee";
import type { ActionResult, ActionError } from "@/shared/lib/action-result";

type DeviceRegistrationInput = {
  signingPublicKey: string;
  identityPublicKey: string;
  identitySignature: string;
  signedPrekey: {
    id: number;
    publicKey: string;
    signature: string;
  };
  oneTimePrekeys: Array<{ id: number; publicKey: string }>;
};

type PrekeyReplenishmentInput = {
  oneTimePrekeys: Array<{ id: number; publicKey: string }>;
};

function isOk<T>(result: ActionResult<T>): result is { ok: true; data: T } {
  return result.ok === true;
}

function isErr<T>(result: ActionResult<T>): result is { ok: false; error: ActionError } {
  return result.ok === false;
}

export function useE2eeDevices() {
  const [devices, setDevices] = useState<E2eeDevice[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);

  const fetchMyDevices = useCallback(async (limit = 50, cursor?: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await listMyDevicesAction({ limit, cursor });
      if (isOk(result)) {
        if (cursor) {
          setDevices((prev) => [...prev, ...result.data.items]);
        } else {
          setDevices(result.data.items);
        }
        setNextCursor(result.data.nextCursor);
        setHasMore(result.data.nextCursor !== null);
      } else if (isErr(result)) {
        setError(result.error.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch devices");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchUserDevices = useCallback(async (userId: string, limit = 50, cursor?: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await listUserDevicesAction({ userId, limit, cursor });
      if (isOk(result)) {
        if (cursor) {
          setDevices((prev) => [...prev, ...result.data.items]);
        } else {
          setDevices(result.data.items);
        }
        setNextCursor(result.data.nextCursor);
        setHasMore(result.data.nextCursor !== null);
      } else if (isErr(result)) {
        setError(result.error.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch user devices");
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    devices,
    isLoading,
    error,
    nextCursor,
    hasMore,
    fetchMyDevices,
    fetchUserDevices,
    clearError: () => setError(null),
  };
}

export function useE2eeDeviceActions() {
  const [isRegistering, setIsRegistering] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [isReplenishing, setIsReplenishing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const registerDevice = useCallback(async (input: DeviceRegistrationInput) => {
    setIsRegistering(true);
    setError(null);
    try {
      const result = await registerDeviceAction(input);
      if (isOk(result)) {
        return { ok: true as const, data: result.data };
      }
      if (isErr(result)) {
        setError(result.error.message);
        return { ok: false as const, error: result.error };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Registration failed";
      setError(message);
      return { ok: false as const, error: { code: "ERROR" as const, message } };
    } finally {
      setIsRegistering(false);
    }
  }, []);

  const rotateDevice = useCallback(async (input: DeviceRegistrationInput) => {
    setIsRotating(true);
    setError(null);
    try {
      const result = await rotateDeviceAction(input);
      if (isOk(result)) {
        return { ok: true as const, data: result.data };
      }
      if (isErr(result)) {
        setError(result.error.message);
        return { ok: false as const, error: result.error };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Rotation failed";
      setError(message);
      return { ok: false as const, error: { code: "ERROR" as const, message } };
    } finally {
      setIsRotating(false);
    }
  }, []);

  const replenishPrekeys = useCallback(async (input: PrekeyReplenishmentInput) => {
    setIsReplenishing(true);
    setError(null);
    try {
      const result = await replenishPrekeysAction(input);
      if (isOk(result)) {
        return { ok: true as const };
      }
      if (isErr(result)) {
        setError(result.error.message);
        return { ok: false as const, error: result.error };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Replenishment failed";
      setError(message);
      return { ok: false as const, error: { code: "ERROR" as const, message } };
    } finally {
      setIsReplenishing(false);
    }
  }, []);

  return {
    registerDevice,
    rotateDevice,
    replenishPrekeys,
    isRegistering,
    isRotating,
    isReplenishing,
    error,
    clearError: () => setError(null),
  };
}

export function useE2eeBundle() {
  const [bundle, setBundle] = useState<E2eeBundle | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchBundle = useCallback(async (userId: string, deviceId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchBundleAction({ userId, deviceId });
      if (isOk(result)) {
        setBundle(result.data);
        return { ok: true as const, data: result.data };
      }
      if (isErr(result)) {
        setError(result.error.message);
        return { ok: false as const, error: result.error };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to fetch bundle";
      setError(message);
      return { ok: false as const, error: { code: "ERROR" as const, message } };
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    bundle,
    isLoading,
    error,
    fetchBundle,
    clearError: () => setError(null),
  };
}
