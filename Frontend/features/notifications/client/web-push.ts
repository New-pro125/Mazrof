"use client";

import { createTargetAction, revokeTargetAction } from "@/features/notifications/actions/targets";
import type { NotificationCapabilities } from "@/features/notifications/domain/notifications";

export const WEB_PUSH_TARGET_STORAGE_KEY = "web-push-target-id";
export const WEB_PUSH_PROMPT_DISMISSED_STORAGE_KEY = "web-push-prompt-dismissed";

export type WebPushPermission = NotificationPermission | "unsupported";

type ShouldPromptInput = {
  supported: boolean;
  capabilities: NotificationCapabilities | null;
  permission: WebPushPermission;
  hasTarget: boolean;
  dismissed: boolean;
};

export function shouldPromptForWebPush({
  supported,
  capabilities,
  permission,
  hasTarget,
  dismissed,
}: ShouldPromptInput): boolean {
  return (
    supported &&
    capabilities?.enabled === true &&
    capabilities.webPush !== null &&
    permission !== "denied" &&
    permission !== "unsupported" &&
    !hasTarget &&
    !dismissed
  );
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function getWebPushPermission(): WebPushPermission {
  return isWebPushSupported() ? Notification.permission : "unsupported";
}

export function getStoredWebPushTargetId(): string | null {
  if (typeof window === "undefined") return null;
  // eslint-disable-next-line no-restricted-globals -- browser push target id is local device state
  return localStorage.getItem(WEB_PUSH_TARGET_STORAGE_KEY);
}

export function storeWebPushTargetId(targetId: string): void {
  // eslint-disable-next-line no-restricted-globals -- browser push target id is local device state
  localStorage.setItem(WEB_PUSH_TARGET_STORAGE_KEY, targetId);
}

export function clearStoredWebPushTargetId(): void {
  // eslint-disable-next-line no-restricted-globals -- browser push target id is local device state
  localStorage.removeItem(WEB_PUSH_TARGET_STORAGE_KEY);
}

export function isWebPushPromptDismissed(): boolean {
  if (typeof window === "undefined") return false;
  // eslint-disable-next-line no-restricted-globals -- prompt dismissal is local device state
  return localStorage.getItem(WEB_PUSH_PROMPT_DISMISSED_STORAGE_KEY) === "true";
}

export function dismissWebPushPrompt(): void {
  // eslint-disable-next-line no-restricted-globals -- prompt dismissal is local device state
  localStorage.setItem(WEB_PUSH_PROMPT_DISMISSED_STORAGE_KEY, "true");
}

function urlBase64ToUint8Array(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

async function createSubscription(vapidPublicKey: string): Promise<PushSubscription> {
  const registration = await navigator.serviceWorker.register("/sw.js");
  const readyRegistration = await navigator.serviceWorker.ready;
  const activeRegistration = readyRegistration || registration;
  const existing = await activeRegistration.pushManager.getSubscription();

  return (
    existing ??
    activeRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
    })
  );
}

export async function enableWebPush(capabilities: NotificationCapabilities): Promise<void> {
  const vapidPublicKey = capabilities.webPush?.vapidPublicKey;

  if (!vapidPublicKey) {
    throw new Error("Push notifications are unavailable.");
  }

  const permission =
    Notification.permission === "granted" ? "granted" : await Notification.requestPermission();

  if (permission !== "granted") {
    throw new Error("Notification permission was not granted.");
  }

  const subscription = await createSubscription(vapidPublicKey);
  const json = subscription.toJSON();
  const endpoint = subscription.endpoint || json.endpoint;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    throw new Error("Browser did not provide a valid push subscription.");
  }

  const result = await createTargetAction({
    platform: "web",
    subscription: { endpoint, p256dh, auth },
  });

  if ("error" in result) {
    throw new Error(result.error.message);
  }

  storeWebPushTargetId(result.data.id);
}

export async function disableWebPush(): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  await subscription?.unsubscribe();

  const targetId = getStoredWebPushTargetId();

  if (!targetId) return;

  const result = await revokeTargetAction({ targetId });

  if ("error" in result) {
    throw new Error(result.error.message);
  }

  clearStoredWebPushTargetId();
}
