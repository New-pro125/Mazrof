/** Shown when there are no viewable stories; the create entry lives in MyStoryCard. */
export function StoriesEmptyState() {
  return (
    <div
      data-test="story-empty"
      className="rounded-2xl border border-dashed border-border/70 bg-muted/30 px-6 py-10 text-center"
    >
      <p className="font-medium">No stories to watch yet</p>
      <p className="mt-1 text-sm text-muted-foreground">
        Stories from people you can view will appear here. Use the create button above to share
        yours.
      </p>
    </div>
  );
}
