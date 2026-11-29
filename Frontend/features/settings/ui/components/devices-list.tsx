"use client";

import { Button } from "@/shared/ui/button";

import type { SessionItem } from "../../domain/settings";

export type DevicesListProps = {
  sessions: SessionItem[];
  onRevoke: (sessionId: string) => void | Promise<void>;
};

export function DevicesList({ sessions, onRevoke }: DevicesListProps) {
  return (
    <section aria-label="Devices" className="flex flex-col gap-4">
      <h2 className="font-medium">Active sessions</h2>
      {sessions.length === 0 ? <p className="text-sm">No active sessions.</p> : null}
      {sessions.map((session) => (
        <div
          key={session.id}
          className="flex items-center justify-between gap-4 hover:rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          <div className="flex flex-col items-start gap-1">
            <span className="text-base">
              {session.deviceName ?? session.deviceType ?? session.id}
            </span>
            <span className="text-sm">
              {session.lastUsedAt ? `Last used ${session.lastUsedAt}` : session.clientIp}
            </span>
            {session.current ? <span className="text-sm">This device</span> : null}
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={session.current}
            onClick={() => void onRevoke(session.id)}
          >
            Revoke
          </Button>
        </div>
      ))}
    </section>
  );
}
