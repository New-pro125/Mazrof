"use client";

import { useState } from "react";

import type { NotificationTarget } from "@/features/notifications";
import { Button } from "@/shared/ui/button";

const platformLabels: Record<NotificationTarget["platform"], string> = {
  web: "Browser",
  ios: "iOS",
  android: "Android",
  custom: "Custom device",
};

export type NotificationTargetsListProps = {
  targets: NotificationTarget[];
  currentTargetId: string | null;
  isLoading: boolean;
  error: string | null;
  pendingTargetId: string | null;
  onRevoke: (targetId: string) => void;
  onRetry: () => void;
};

/** Lists every notification target so users can stop notifications on other devices. */
export function NotificationTargetsList({
  targets,
  currentTargetId,
  isLoading,
  error,
  pendingTargetId,
  onRevoke,
  onRetry,
}: NotificationTargetsListProps) {
  const [confirmTargetId, setConfirmTargetId] = useState<string | null>(null);

  return (
    <section aria-label="Registered notification devices" className="flex flex-col gap-3">
      <h3 className="font-medium">Registered devices</h3>
      <p className="text-sm text-gray-600 dark:text-gray-400">
        Browsers and devices that can receive notifications for your account. Remove a device to
        stop notifications there.
      </p>
      {isLoading ? (
        <p data-testid="notification-targets-loading" className="text-sm">
          Loading devices…
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="flex flex-col items-start gap-2 text-sm text-red-600">
          <p>{error}</p>
          <Button type="button" variant="outline" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : null}
      {!isLoading && !error && targets.length === 0 ? (
        <p data-testid="notification-targets-empty" className="text-sm">
          No notification devices are registered.
        </p>
      ) : null}
      {targets.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {targets.map((target) => {
            const title = target.label ?? platformLabels[target.platform];
            const isCurrent = target.id === currentTargetId;
            const isPending = target.id === pendingTargetId;
            const isConfirming = target.id === confirmTargetId;

            return (
              <li
                key={target.id}
                className="flex items-center justify-between gap-4 rounded-md px-2 py-2 hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <div className="flex flex-col items-start gap-1">
                  <span className="text-base">{title}</span>
                  <span data-testid="notification-target-metadata" className="text-sm">
                    Added {target.createdAt.slice(0, 10)}
                  </span>
                  {isCurrent ? <span className="text-sm">This browser</span> : null}
                </div>
                {isConfirming ? (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      aria-label={`Confirm removing ${title}`}
                      disabled={isPending}
                      onClick={() => {
                        setConfirmTargetId(null);
                        onRevoke(target.id);
                      }}
                    >
                      Confirm remove
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Cancel removing ${title}`}
                      disabled={isPending}
                      onClick={() => setConfirmTargetId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Remove ${title}`}
                    disabled={isCurrent || isPending}
                    onClick={() => setConfirmTargetId(target.id)}
                  >
                    Remove
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
