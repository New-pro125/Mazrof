import type { FormEvent } from "react";

import { Button } from "@/shared/ui/button";

export type CreateStoryFormProps = {
  caption: string;
  fileName: string | null;
  status: "idle" | "posting" | "uploading";
  error: string | null;
  onCaptionChange: (value: string) => void;
  onFileChange: (file: File | null) => void;
  onSubmit: () => void;
};

/** Presentational create form: all validation and submission come from props. */
export function CreateStoryForm({
  caption,
  fileName,
  status,
  error,
  onCaptionChange,
  onFileChange,
  onSubmit,
}: CreateStoryFormProps) {
  const submitting = status !== "idle";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(244,114,182,0.16),_transparent_45%)] px-4 py-8 sm:px-6">
      <form
        onSubmit={handleSubmit}
        className="mx-auto flex w-full max-w-xl flex-col gap-5 rounded-2xl border border-border/60 bg-card/80 p-6 shadow-sm"
      >
        <header>
          <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">24 hours</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">Create a story</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Share a moment. It disappears after a day.
          </p>
        </header>

        <div className="flex flex-col gap-2">
          <label htmlFor="story-caption" className="text-sm font-medium">
            Caption
          </label>
          <textarea
            id="story-caption"
            data-test="story-caption"
            value={caption}
            maxLength={700}
            rows={4}
            placeholder="Write something (optional when you add media)"
            onChange={(event) => onCaptionChange(event.target.value)}
            className="min-h-24 w-full resize-y rounded-xl border border-input bg-background p-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="story-media-input" className="text-sm font-medium">
              Photo or video
            </label>
            <input
              id="story-media-input"
              data-test="story-media-input"
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
              disabled={submitting}
              onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
              className="text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-foreground"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="story-capture-input" className="text-sm font-medium">
              Take a photo
            </label>
            <input
              id="story-capture-input"
              data-test="story-capture-input"
              type="file"
              accept="image/*"
              capture="environment"
              disabled={submitting}
              onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
              className="text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-foreground"
            />
          </div>
          {fileName ? (
            <p data-test="story-selected-file" className="text-sm text-muted-foreground">
              Selected: {fileName}
            </p>
          ) : null}
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 p-3"
          >
            <p className="text-sm text-destructive">{error}</p>
          </div>
        ) : null}

        {submitting ? (
          <p
            data-test="create-progress"
            role="status"
            className="text-sm font-medium text-muted-foreground"
          >
            {status === "uploading" ? "Uploading story…" : "Posting story…"}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={submitting || !fileName}
            onClick={() => onFileChange(null)}
          >
            Remove media
          </Button>
          <Button type="submit" data-test="story-submit" disabled={submitting}>
            {submitting ? "Sharing…" : "Share story"}
          </Button>
        </div>
      </form>
    </main>
  );
}
