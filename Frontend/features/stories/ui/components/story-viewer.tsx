import { Button } from "@/shared/ui/button";
import { GeneratedAvatar } from "@/shared/ui/generated-avatar";

import type { Story, StoryOwner } from "../../domain/stories";

import { StoryProgress } from "./story-progress";

export type StoryViewerMedia =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; downloadUrl: string; contentType: string }
  | { status: "error"; message: string; retryable: boolean };

export type StoryViewerProps = {
  owner: StoryOwner;
  stories: Story[];
  index: number;
  progress: number;
  media: StoryViewerMedia;
  reducedMotion: boolean;
  onNext: () => void;
  onPrevious: () => void;
  onClose: () => void;
  onRetryMedia: () => void;
  onVideoProgress: (value: number) => void;
  onMediaError: () => void;
};

/** Full-screen playback surface. All behavior arrives through callbacks. */
export function StoryViewer({
  owner,
  stories,
  index,
  progress,
  media,
  reducedMotion,
  onNext,
  onPrevious,
  onClose,
  onRetryMedia,
  onVideoProgress,
  onMediaError,
}: StoryViewerProps) {
  const current = stories[index];
  if (!current) return null;

  const ownerName = owner.displayName ?? owner.username;
  const waitingForMedia =
    Boolean(current.mediaKey) && (media.status === "idle" || media.status === "loading");
  const isVideo = media.status === "ready" && media.contentType.startsWith("video/");
  const isImage = media.status === "ready" && media.contentType.startsWith("image/");

  return (
    <div
      data-test="story-viewer"
      role="dialog"
      aria-modal="true"
      aria-label={`Stories from ${ownerName}`}
      className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-3 pb-4 pt-4 sm:px-4">
        <StoryProgress
          count={stories.length}
          index={index}
          progress={progress}
          ownerName={ownerName}
          reducedMotion={reducedMotion}
        />

        <header className="mt-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <GeneratedAvatar name={ownerName} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{ownerName}</p>
              <p className="text-xs text-white/60">Disappears in 24 hours</p>
            </div>
          </div>
          <button
            type="button"
            data-test="story-close"
            aria-label="Close stories"
            onClick={onClose}
            className="rounded-full border border-white/20 px-3 py-1.5 text-sm text-white/90 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            Close
          </button>
        </header>

        <div className="relative mt-3 flex flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/40">
          <button
            type="button"
            data-test="story-previous"
            aria-label="Previous story"
            onClick={onPrevious}
            className="absolute bottom-20 left-0 top-0 z-20 w-1/3 cursor-w-resize bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
          />
          <button
            type="button"
            data-test="story-next"
            aria-label="Next story"
            onClick={onNext}
            className="absolute bottom-20 right-0 top-0 z-20 w-1/3 cursor-e-resize bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
          />

          {waitingForMedia ? (
            <div data-test="story-media-loading" role="status" className="text-sm text-white/70">
              Loading story…
            </div>
          ) : null}

          {media.status === "error" ? (
            <div
              data-test="story-media-error"
              role="alert"
              className="relative z-30 mx-6 flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-white/15 bg-slate-900/90 p-5 text-center"
            >
              <p className="text-sm text-white/80">{media.message}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {media.retryable ? (
                  <Button type="button" size="sm" variant="secondary" onClick={onRetryMedia}>
                    Retry
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={onNext}
                  className="text-white hover:bg-white/10 hover:text-white"
                >
                  Skip
                </Button>
              </div>
            </div>
          ) : null}

          {isVideo && media.status === "ready" ? (
            <video
              data-test="story-video"
              src={media.downloadUrl}
              className="h-full w-full object-contain"
              playsInline
              controls
              autoPlay={!reducedMotion}
              onTimeUpdate={(event) => {
                const video = event.currentTarget;
                if (video.duration > 0) onVideoProgress(video.currentTime / video.duration);
              }}
              onEnded={onNext}
              onError={onMediaError}
            />
          ) : null}

          {isImage && media.status === "ready" ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed story URLs are short-lived
            <img
              src={media.downloadUrl}
              alt={current.caption ?? `Story from ${ownerName}`}
              data-test="story-image"
              className="h-full w-full object-contain"
              onError={onMediaError}
            />
          ) : null}

          {media.status === "idle" && !current.mediaKey ? (
            <div
              data-test="story-text"
              className="px-8 text-center text-3xl font-semibold leading-tight sm:text-4xl"
            >
              {current.caption ?? "This story has no content."}
            </div>
          ) : null}

          {current.mediaKey && current.caption ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 to-transparent p-4">
              <p className="text-sm text-white/95">{current.caption}</p>
            </div>
          ) : null}
        </div>

        <p className="mt-3 text-center text-xs text-white/50">
          Escape to close · Arrow keys move between stories
        </p>
      </div>
    </div>
  );
}
