import { Button } from "@/shared/ui/button";

import type { Story } from "../../domain/stories";

export type MyStoriesListProps = {
  stories: Story[];
  confirmingId: string | null;
  busy: boolean;
  error: string | null;
  onAskDelete: (id: string) => void;
  onCancelDelete: () => void;
  onConfirmDelete: (id: string) => void;
  onRefresh: () => void;
};

/** Own-stories management panel; delete confirmation stays presentational. */
export function MyStoriesList({
  stories,
  confirmingId,
  busy,
  error,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
  onRefresh,
}: MyStoriesListProps) {
  return (
    <section
      aria-label="My stories"
      data-test="my-stories-list"
      className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card/80 p-4 shadow-sm"
    >
      <header className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Your active stories</h2>
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRefresh}>
          Refresh
        </Button>
      </header>

      {error ? (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      ) : null}

      {stories.length === 0 ? (
        <p className="text-sm text-muted-foreground">No active stories right now.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {stories.map((story) => (
            <li
              key={story.id}
              data-test="my-story-item"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/40 p-3"
            >
              <span className="min-w-0 truncate text-sm">
                {story.caption ?? (story.mediaKey ? "Photo or video story" : "Story")}
              </span>
              {confirmingId === story.id ? (
                <div
                  role="group"
                  aria-label="Confirm delete"
                  className="flex flex-wrap items-center gap-2"
                >
                  <span className="text-sm text-muted-foreground">Delete this story?</span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    data-test="story-delete-confirm"
                    disabled={busy}
                    onClick={() => onConfirmDelete(story.id)}
                  >
                    Delete story
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-test="story-delete-cancel"
                    disabled={busy}
                    onClick={onCancelDelete}
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-test="story-delete"
                  disabled={busy}
                  onClick={() => onAskDelete(story.id)}
                >
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
