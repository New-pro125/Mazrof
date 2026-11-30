"use client";

import { useCallback } from "react";

import { useRouter } from "next/navigation";

import { Button } from "@/shared/ui/button";

import { useStoryViewer } from "../../client/use-story-viewer";
import { StoryViewer, type StoryViewerMedia } from "../components/story-viewer";

export type StoryViewerPageProps = {
  ownerId: string | null;
};

function toViewerMedia(media: ReturnType<typeof useStoryViewer>["media"]): StoryViewerMedia {
  if (media.status === "ready") {
    return {
      status: "ready",
      downloadUrl: media.media.downloadUrl,
      contentType: media.media.contentType,
    };
  }
  if (media.status === "error") {
    return { status: "error", message: media.message, retryable: media.retryable };
  }
  return { status: media.status };
}

/** Client boundary for `/stories/view`: loads the group and wires playback actions. */
export function StoryViewerPage({ ownerId }: StoryViewerPageProps) {
  const router = useRouter();
  const close = useCallback(() => router.push("/stories"), [router]);
  const viewer = useStoryViewer({ ownerId, onClose: close });

  if (!ownerId) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-white">
        <div data-test="story-viewer-missing-owner" className="flex flex-col items-center gap-2">
          <h1 className="text-xl font-semibold">No story selected</h1>
          <p className="text-sm text-white/60">Choose someone from your stories feed to watch.</p>
        </div>
        <Button type="button" variant="secondary" onClick={close}>
          Back to stories
        </Button>
      </main>
    );
  }

  if (viewer.status === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <p role="status" className="text-sm text-white/70">
          Loading story…
        </p>
      </main>
    );
  }

  if (viewer.status === "error") {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-white">
        <div role="alert" className="flex flex-col items-center gap-2">
          <h1 className="text-xl font-semibold">Stories unavailable</h1>
          <p className="text-sm text-white/60">{viewer.error ?? "Could not load stories."}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="secondary" onClick={viewer.retryLoad}>
            Retry
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-white hover:bg-white/10 hover:text-white"
            onClick={close}
          >
            Back to stories
          </Button>
        </div>
      </main>
    );
  }

  if (viewer.status === "empty" || viewer.status === "closing" || !viewer.owner) {
    if (viewer.status === "closing") return null;
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 px-6 text-center text-white">
        <div data-test="story-viewer-empty" className="flex flex-col items-center gap-2">
          <h1 className="text-xl font-semibold">No stories to display</h1>
          <p className="text-sm text-white/60">This story may have expired or been deleted.</p>
        </div>
        <Button type="button" variant="secondary" onClick={close}>
          Back to stories
        </Button>
      </main>
    );
  }

  return (
    <StoryViewer
      owner={viewer.owner}
      stories={viewer.stories}
      index={viewer.index}
      progress={viewer.progress}
      media={toViewerMedia(viewer.media)}
      reducedMotion={viewer.reducedMotion}
      onNext={viewer.next}
      onPrevious={viewer.previous}
      onClose={close}
      onRetryMedia={viewer.retryMedia}
      onVideoProgress={viewer.setVideoProgress}
      onMediaError={viewer.mediaElementError}
    />
  );
}
