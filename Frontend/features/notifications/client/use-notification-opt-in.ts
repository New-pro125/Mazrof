"use client";

import { useEffect, useState } from "react";

import { getCapabilitiesAction } from "@/features/notifications/actions/targets";
import {
  dismissWebPushPrompt,
  enableWebPush,
  getStoredWebPushTargetId,
  getWebPushPermission,
  isWebPushPromptDismissed,
  isWebPushSupported,
  shouldPromptForWebPush,
} from "@/features/notifications/client/web-push";
import type { NotificationCapabilities } from "@/features/notifications/domain/notifications";

export function useNotificationOptIn() {
  const [capabilities, setCapabilities] = useState<NotificationCapabilities | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const supported = isWebPushSupported();
      if (!supported) return;

      const result = await getCapabilitiesAction();
      if (cancelled || !result.ok) return;

      const shouldPrompt = shouldPromptForWebPush({
        supported,
        capabilities: result.data,
        permission: getWebPushPermission(),
        hasTarget: getStoredWebPushTargetId() !== null,
        dismissed: isWebPushPromptDismissed(),
      });

      if (shouldPrompt) {
        setCapabilities(result.data);
        setIsVisible(true);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (!capabilities) return;

    setError(null);
    setIsBusy(true);
    try {
      await enableWebPush(capabilities);
      setIsVisible(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Failed to enable notifications.");
    } finally {
      setIsBusy(false);
    }
  }

  function dismiss() {
    dismissWebPushPrompt();
    setIsVisible(false);
  }

  return { isVisible, isBusy, error, enable, dismiss };
}
