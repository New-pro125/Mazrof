"use client";

import { useNotificationOptIn } from "@/features/notifications/client/use-notification-opt-in";
import { NotificationOptInPrompt as NotificationOptInPromptView } from "@/features/notifications/ui/components/notification-opt-in-prompt";

/** Connects first-run browser notification state to the prompt UI. */
export function NotificationOptInPrompt() {
  const { isVisible, isBusy, error, enable, dismiss } = useNotificationOptIn();

  if (!isVisible) return null;

  return (
    <NotificationOptInPromptView
      isBusy={isBusy}
      error={error}
      onEnable={() => void enable()}
      onDismiss={dismiss}
    />
  );
}
