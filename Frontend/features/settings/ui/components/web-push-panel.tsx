"use client";

import { useCallback, useEffect, useState } from "react";

import {
  disableWebPush,
  enableWebPush,
  getCapabilitiesAction,
  getStoredWebPushTargetId,
  type NotificationCapabilities,
  isWebPushSupported,
  useNotificationTargetActions,
  useNotificationTargets,
} from "@/features/notifications";
import type { ActionError, ActionResult } from "@/shared/lib/action-result";
import { Button } from "@/shared/ui/button";

import { NotificationTargetsList } from "./notification-targets-list";

function isActionError<T>(result: ActionResult<T>): result is { ok: false; error: ActionError } {
  return !result.ok;
}

type WebPushStatus =
  "loading" | "unsupported" | "unavailable" | "denied" | "enabled" | "disabled" | "error";

/** Browser push notification settings for the current device. */
export function WebPushPanel() {
  const [status, setStatus] = useState<WebPushStatus>("loading");
  const [capabilities, setCapabilities] = useState<NotificationCapabilities | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [currentTargetId, setCurrentTargetId] = useState<string | null>(null);
  const [pendingTargetId, setPendingTargetId] = useState<string | null>(null);
  const [targetActionError, setTargetActionError] = useState<string | null>(null);
  const {
    targets,
    isLoading: isLoadingTargets,
    error: targetsError,
    fetchTargets,
  } = useNotificationTargets();
  const { revokeTarget } = useNotificationTargetActions();

  const load = useCallback(async () => {
    if (!isWebPushSupported()) {
      setStatus("unsupported");
      return;
    }

    const result = await getCapabilitiesAction();
    if (isActionError(result)) {
      setError(result.error.message);
      setStatus("error");
      return;
    }

    setCapabilities(result.data);
    if (!result.data.enabled || !result.data.webPush) {
      setStatus("unavailable");
      return;
    }

    if (Notification.permission === "denied") {
      setStatus("denied");
      return;
    }

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      const storedTargetId = getStoredWebPushTargetId();
      setStatus(subscription && storedTargetId ? "enabled" : "disabled");
    } catch {
      setStatus("disabled");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setCurrentTargetId(getStoredWebPushTargetId());
    void fetchTargets();
  }, [fetchTargets]);

  async function enable() {
    if (!capabilities) return;
    setError(null);
    setIsBusy(true);
    try {
      await enableWebPush(capabilities);
      setCurrentTargetId(getStoredWebPushTargetId());
      setStatus("enabled");
      await fetchTargets();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to enable notifications.");
      setStatus("error");
    } finally {
      setIsBusy(false);
    }
  }

  async function disable() {
    setError(null);
    setIsBusy(true);
    try {
      await disableWebPush();
      setCurrentTargetId(null);
      setStatus("disabled");
      await fetchTargets();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to disable notifications.");
      setStatus("error");
    } finally {
      setIsBusy(false);
    }
  }

  async function removeTarget(targetId: string) {
    setTargetActionError(null);
    setPendingTargetId(targetId);
    try {
      const result = await revokeTarget(targetId);
      if ("error" in result) {
        setTargetActionError(result.error.message);
        return;
      }
      await fetchTargets();
    } finally {
      setPendingTargetId(null);
    }
  }

  function retryTargets() {
    setTargetActionError(null);
    void fetchTargets();
  }

  const statusText: Record<WebPushStatus, string> = {
    loading: "Checking notification settings…",
    unsupported: "Push notifications are not supported in this browser",
    unavailable: "Push notifications are unavailable",
    denied: "Notification permission was denied",
    enabled: "Push notifications are enabled for this browser",
    disabled: "Push notifications are disabled for this browser",
    error: "Push notifications could not be configured",
  };

  const canEnable =
    !isBusy &&
    (status === "disabled" || status === "denied" || status === "error") &&
    capabilities?.webPush != null;
  const canDisable = !isBusy && status === "enabled";

  return (
    <section aria-label="Notifications" className="flex flex-col gap-4">
      <h2 className="font-medium">Notifications</h2>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        This setting applies to this browser only. Other devices are not affected.
      </p>
      <p data-testid="web-push-status">{statusText[status]}</p>
      {error ? (
        <p role="alert" data-testid="web-push-error" className="text-sm">
          {error}
        </p>
      ) : null}
      {status === "loading" ? null : (
        <div className="flex gap-2">
          {status !== "enabled" ? (
            <Button
              type="button"
              variant="outline"
              disabled={!canEnable}
              onClick={() => void enable()}
            >
              Enable notifications
            </Button>
          ) : null}
          {status === "enabled" ? (
            <Button
              type="button"
              variant="outline"
              disabled={!canDisable}
              onClick={() => void disable()}
            >
              Disable notifications
            </Button>
          ) : null}
        </div>
      )}
      {status === "denied" ? (
        <p className="text-sm">Allow notifications in your browser settings, then try again.</p>
      ) : null}
      <NotificationTargetsList
        targets={targets}
        currentTargetId={currentTargetId}
        isLoading={isLoadingTargets}
        error={targetActionError ?? targetsError}
        pendingTargetId={pendingTargetId}
        onRevoke={(targetId) => void removeTarget(targetId)}
        onRetry={retryTargets}
      />
    </section>
  );
}
