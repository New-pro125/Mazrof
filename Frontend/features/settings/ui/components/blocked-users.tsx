"use client";

import { Button } from "@/shared/ui/button";

import type { BlockedUser } from "../../domain/settings";

export type BlockedUsersProps = {
  blockedUsers: BlockedUser[];
  onUnblock: (userId: string) => void | Promise<void>;
  pendingId?: string | null;
};

export function BlockedUsers({ blockedUsers, onUnblock, pendingId }: BlockedUsersProps) {
  return (
    <section aria-label="Blocked users" className="flex flex-col gap-4">
      <h2 className="font-medium">Blocked users</h2>
      {blockedUsers.length === 0 ? <p className="text-sm">No blocked users.</p> : null}
      {blockedUsers.map((user) => (
        <div
          key={user.id}
          className="flex items-center justify-between gap-4 hover:rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          <div className="flex flex-col items-start gap-1">
            <span className="text-base">{user.displayName}</span>
            <span className="text-sm">{user.username ? `@${user.username}` : user.id}</span>
            <time dateTime={user.blockedAt} className="text-sm">
              {user.blockedAt}
            </time>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={pendingId === user.id}
            onClick={() => void onUnblock(user.id)}
          >
            Unblock
          </Button>
        </div>
      ))}
    </section>
  );
}
