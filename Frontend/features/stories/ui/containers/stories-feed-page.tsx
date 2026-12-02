"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useSession } from "@/shared/client/session";
import { Button } from "@/shared/ui/button";
import { Skeleton } from "@/shared/ui/skeleton";

import { useStoryFeed } from "../../client/use-story-feed";
import { MyStoriesList } from "../components/my-stories-list";
import { MyStoryCard } from "../components/my-story-card";
import { StoriesEmptyState } from "../components/stories-empty-state";
import { StoryRingList } from "../components/story-ring-list";

/** Client boundary for the `/stories` feed: own entry, owner rings, and feed states. */
export function StoriesFeedPage() {
  const router = useRouter();
  const viewerId = useSession()?.id ?? null;
  const [managing, setManaging] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const {
    status,
    groups,
    myStories,
    error,
    myStoriesError,
    deleteError,
    deletingId,
    reload,
    removeMyStory,
  } = useStoryFeed();

  const otherGroups = viewerId ? groups.filter((group) => group.owner.id !== viewerId) : groups;

  function openOwner(ownerId: string) {
    router.push(`/stories/view?ownerId=${encodeURIComponent(ownerId)}`);
  }

  async function confirmDelete(id: string) {
    await removeMyStory(id);
    setConfirmingId(null);
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(244,114,182,0.16),_transparent_45%)] px-4 py-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <header>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">24 hours</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Stories</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Watch what people are sharing right now.
          </p>
        </header>

        {myStoriesError ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4"
          >
            <p className="text-sm text-destructive">{myStoriesError}</p>
            <Button type="button" variant="outline" onClick={reload}>
              Retry
            </Button>
          </div>
        ) : null}

        <MyStoryCard
          stories={myStories}
          onCreate={() => router.push("/stories/create")}
          onViewOwn={() => {
            if (viewerId) openOwner(viewerId);
          }}
          onManage={() => setManaging(true)}
        />

        {managing ? (
          <MyStoriesList
            stories={myStories}
            confirmingId={confirmingId}
            busy={deletingId !== null}
            error={deleteError}
            onAskDelete={setConfirmingId}
            onCancelDelete={() => setConfirmingId(null)}
            onConfirmDelete={(id) => {
              void confirmDelete(id);
            }}
            onRefresh={() => {
              setConfirmingId(null);
              reload();
            }}
          />
        ) : null}

        <section aria-label="Story feed" className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Recent stories
          </h2>

          {status === "loading" ? (
            <div role="status" className="space-y-3">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
              <span className="sr-only">Loading stories…</span>
            </div>
          ) : null}

          {status === "error" ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4"
            >
              <p className="text-sm text-destructive">{error ?? "Could not load stories."}</p>
              <Button type="button" variant="outline" onClick={reload}>
                Retry
              </Button>
            </div>
          ) : null}

          {status === "ready" ? (
            otherGroups.length > 0 ? (
              <StoryRingList groups={otherGroups} onOpenOwner={openOwner} />
            ) : (
              <StoriesEmptyState />
            )
          ) : null}
        </section>
      </div>
    </main>
  );
}
