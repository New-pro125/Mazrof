"use client";

import { Button } from "@/shared/ui/button";

import type { SessionItem } from "../../domain/settings";

type DeviceRow = Pick<SessionItem, "id" | "current"> &
  Partial<Pick<SessionItem, "deviceName" | "deviceType" | "lastUsedAt" | "clientIp">>;

export type DevicesListProps = {
  sessions: DeviceRow[];
  onRevoke: (sessionId: string) => void | Promise<void>;
  pendingId?: string | null;
};

export function DevicesList({ sessions, onRevoke, pendingId }: DevicesListProps) {
  return (
    <section aria-label="Devices" className="flex flex-col gap-4">
      <h2 className="font-medium">Active sessions</h2>
      {sessions.length === 0 ? <p className="text-sm">No active sessions.</p> : null}
      {sessions.map((session) => {
        const metadata = session.lastUsedAt || session.clientIp;
        const isPending = pendingId === session.id;
        return (
          <div
            key={session.id}
            className="flex items-center justify-between gap-4 hover:rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <div className="flex flex-col items-start gap-1">
              <span className="text-base">
                {session.deviceName ?? session.deviceType ?? session.id}
              </span>
              {metadata ? (
                <span data-testid="session-metadata" className="text-sm">
                  {session.lastUsedAt ? `Last used ${session.lastUsedAt}` : session.clientIp}
                </span>
              ) : null}
              {session.current ? <span className="text-sm">This device</span> : null}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={session.current || isPending}
              onClick={() => void onRevoke(session.id)}
            >
              Revoke
            </Button>
          </div>
        );
      })}
    </section>
  );
}
