import { GeneratedAvatar } from "@/shared/ui/generated-avatar";

import type { StoryFeedGroup } from "../../domain/stories";

export type StoryRingListProps = {
  groups: StoryFeedGroup[];
  onOpenOwner: (ownerId: string) => void;
};

/** Compact owner rings; each ring opens the viewer for that owner. */
export function StoryRingList({ groups, onOpenOwner }: StoryRingListProps) {
  return (
    <ul data-test="story-feed" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {groups.map((group) => {
        const name = group.owner.displayName ?? group.owner.username;
        return (
          <li key={group.owner.id}>
            <button
              type="button"
              data-test="story-ring"
              onClick={() => onOpenOwner(group.owner.id)}
              className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card/70 p-3 text-left transition hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="rounded-full bg-gradient-to-tr from-amber-400 via-rose-500 to-indigo-500 p-[2px]">
                <span className="block rounded-full bg-background p-[2px]">
                  <GeneratedAvatar name={name} />
                </span>
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium">{name}</span>
                <span className="block text-xs text-muted-foreground">
                  {group.stories.length} {group.stories.length === 1 ? "story" : "stories"}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
