import { Button } from "@/shared/ui/button";

type NotificationOptInPromptProps = {
  isBusy: boolean;
  error: string | null;
  onEnable: () => void;
  onDismiss: () => void;
};

/** Offers first-run browser notifications without blocking the app. */
export function NotificationOptInPrompt({
  isBusy,
  error,
  onEnable,
  onDismiss,
}: NotificationOptInPromptProps) {
  return (
    <aside
      data-testid="notification-opt-in"
      role="region"
      aria-label="Notifications"
      className="fixed bottom-4 right-4 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-lg border border-gray-200 bg-white p-4 shadow-lg dark:border-gray-800 dark:bg-black"
    >
      <h2 className="text-sm font-semibold">Turn on notifications</h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        Get notified about new messages on this browser. You can turn this off any time in Settings.
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Button type="button" disabled={isBusy} onClick={onEnable}>
          {isBusy ? "Enabling…" : "Enable notifications"}
        </Button>
        <Button type="button" variant="ghost" disabled={isBusy} onClick={onDismiss}>
          Not now
        </Button>
      </div>
    </aside>
  );
}
