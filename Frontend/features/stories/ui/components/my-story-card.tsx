import { Button } from "@/shared/ui/button";
import { GeneratedAvatar } from "@/shared/ui/generated-avatar";

import type { Story } from "../../domain/stories";

export type MyStoryCardProps = {
  stories: Story[];
  onCreate: () => void;
  onViewOwn: () => void;
  onManage: () => void;
};

/** The viewer's own story entry: always offers create, adds view/manage when stories exist. */
export function MyStoryCard({ stories, onCreate, onViewOwn, onManage }: MyStoryCardProps) {
  const hasStories = stories.length > 0;

  return (
    <section
      aria-label="Your story"
      className="rounded-2xl border border-border/60 bg-card/80 p-4 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <div className="rounded-full border-2 border-dashed border-primary/60 p-[3px]">
          <GeneratedAvatar name="You" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Your story</p>
          <p className="text-sm text-muted-foreground">
            {hasStories
              ? `${stories.length} active ${stories.length === 1 ? "story" : "stories"}`
              : "Share a moment that disappears in 24 hours."}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {hasStories ? (
          <>
            <Button type="button" variant="outline" data-test="story-view" onClick={onViewOwn}>
              View your story
            </Button>
            <Button type="button" variant="ghost" data-test="story-manage" onClick={onManage}>
              Manage
            </Button>
          </>
        ) : null}
        <Button type="button" data-test="story-create" onClick={onCreate}>
          {hasStories ? "Add to story" : "Create story"}
        </Button>
      </div>
    </section>
  );
}
