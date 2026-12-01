"use client";

import { useCallback, useEffect, useState } from "react";

import {
  createTargetAction,
  getCapabilitiesAction,
  revokeTargetAction,
  type NotificationCapabilities,
} from "@/features/notifications";
import type { ActionError, ActionResult } from "@/shared/lib/action-result";
import { Button } from "@/shared/ui/button";

const WEB_PUSH_TARGET_STORAGE_KEY = "web-push-target-id";

function getStoredWebPushTargetId(): string | null {
  if (typeof window === "undefined") return null;
  // eslint-disable-next-line no-restricted-globals -- browser push target id is local device state
  return localStorage.getItem(WEB_PUSH_TARGET_STORAGE_KEY);
}

function storeWebPushTargetId(targetId: string): void {
  // eslint-disable-next-line no-restricted-globals -- browser push target id is local device state
  localStorage.setItem(WEB_PUSH_TARGET_STORAGE_KEY, targetId);
}

function clearStoredWebPushTargetId(): void {
  // eslint-disable-next-line no-restricted-globals -- browser push target id is local device state
  localStorage.removeItem(WEB_PUSH_TARGET_STORAGE_KEY);
}

function isActionError<T>(result: ActionResult<T>): result is { ok: false; error: ActionError } {
  return !result.ok;
}

function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

function urlBase64ToUint8Array(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

type WebPushStatus =
  "loading" | "unsupported" | "unavailable" | "denied" | "enabled" | "disabled" | "error";

/** Browser push notification settings for the current device. */
export function WebPushPanel() {
  const [status, setStatus] = useState<WebPushStatus>("loading");
  const [capabilities, setCapabilities] = useState<NotificationCapabilities | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const load = useCallback(async () => {
    if (!isPushSupported()) {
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
      setStatus(Notification.permission === "granted" ? "disabled" : "disabled");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function enable() {
    if (!capabilities?.webPush) return;
    setError(null);
    setIsBusy(true);
    try {
      const permission =
        Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("denied");
        setError("Notification permission was not granted.");
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      const readyRegistration = await navigator.serviceWorker.ready;
      const activeRegistration = readyRegistration || registration;
      const existing = await activeRegistration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await activeRegistration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(
            capabilities.webPush.vapidPublicKey,
          ) as BufferSource,
        }));

      const json = subscription.toJSON();
      const endpoint = subscription.endpoint || json.endpoint;
      const p256dh = json.keys?.p256dh;
      const auth = json.keys?.auth;
      if (!endpoint || !p256dh || !auth) {
        setError("Browser did not provide a valid push subscription.");
        setStatus("error");
        return;
      }

      const result = await createTargetAction({
        platform: "web",
        subscription: { endpoint, p256dh, auth },
      });
      if (isActionError(result)) {
        setError(result.error.message);
        setStatus("error");
        return;
      }

      storeWebPushTargetId(result.data.id);
      setStatus("enabled");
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
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      await subscription?.unsubscribe();

      const targetId = getStoredWebPushTargetId();
      if (targetId) {
        const result = await revokeTargetAction({ targetId });
        if (isActionError(result)) {
          setError(result.error.message);
          setStatus("error");
          return;
        }
        clearStoredWebPushTargetId();
      }

      setStatus("disabled");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to disable notifications.");
      setStatus("error");
    } finally {
      setIsBusy(false);
    }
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
    </section>
  );
}
