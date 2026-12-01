"use client";

import { useCallback, useState } from "react";

import {
  createTargetAction,
  listTargetsAction,
  revokeTargetAction,
} from "@/features/notifications/actions/targets";
import type { NotificationTarget } from "@/features/notifications/domain/notifications";
import type { ActionError, ActionResult } from "@/shared/lib/action-result";

type CreateTargetInput = {
  platform: "web" | "ios" | "android" | "custom";
  subscription?: {
    endpoint: string;
    p256dh: string;
    auth: string;
  };
  handle?: string;
  label?: string;
};

function isOk<T>(result: ActionResult<T>): result is { ok: true; data: T } {
  return result.ok === true;
}

function isErr<T>(result: ActionResult<T>): result is { ok: false; error: ActionError } {
  return result.ok === false;
}

export function useNotificationTargets() {
  const [targets, setTargets] = useState<NotificationTarget[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTargets = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await listTargetsAction();
      if (isOk(result)) {
        setTargets(result.data);
      } else if (isErr(result)) {
        setError(result.error.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch targets");
    } finally {
      setIsLoading(false);
    }
  }, []);

  return {
    targets,
    isLoading,
    error,
    fetchTargets,
    clearError: () => setError(null),
  };
}

export function useNotificationTargetActions() {
  const [isCreating, setIsCreating] = useState(false);
  const [isRevoking, setIsRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createTarget = useCallback(async (input: CreateTargetInput) => {
    setIsCreating(true);
    setError(null);
    try {
      const result = await createTargetAction(input);
      if (isOk(result)) {
        return { ok: true as const, data: result.data };
      }
      if (isErr(result)) {
        setError(result.error.message);
        return { ok: false as const, error: result.error };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create target";
      setError(message);
      return { ok: false as const, error: { code: "ERROR" as const, message } };
    } finally {
      setIsCreating(false);
    }
  }, []);

  const revokeTarget = useCallback(async (targetId: string) => {
    setIsRevoking(true);
    setError(null);
    try {
      const result = await revokeTargetAction({ targetId });
      if (isOk(result)) {
        return { ok: true as const };
      }
      if (isErr(result)) {
        setError(result.error.message);
        return { ok: false as const, error: result.error };
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to revoke target";
      setError(message);
      return { ok: false as const, error: { code: "ERROR" as const, message } };
    } finally {
      setIsRevoking(false);
    }
  }, []);

  return {
    createTarget,
    revokeTarget,
    isCreating,
    isRevoking,
    error,
    clearError: () => setError(null),
  };
}
