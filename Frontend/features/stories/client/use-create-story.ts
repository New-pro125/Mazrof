"use client";

import { useCallback, useRef, useState } from "react";

import { createMediaStoryAction, createStoryAction } from "../actions/create";
import {
  STORY_MEDIA_CONTENT_TYPES,
  STORY_MEDIA_MAX_BYTES,
  storyMediaContentType,
} from "../contract/inputs";

type CreateStatus = "idle" | "posting" | "uploading";

function validateMedia(file: File | null): string | null {
  if (!file) return null;

  const contentType = storyMediaContentType(file.type);
  if (!STORY_MEDIA_CONTENT_TYPES.some((allowed) => allowed === contentType)) {
    return "Stories support image or video files only.";
  }
  if (file.size < 1 || file.size > STORY_MEDIA_MAX_BYTES) {
    return "Story media must be 50 MB or less.";
  }
  return null;
}

/** Owns create-form state and one submit intent; each submit gets a fresh dedupe key. */
export function useCreateStory() {
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<CreateStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const attemptRef = useRef(0);

  const selectFile = useCallback((next: File | null) => {
    setFile(next);
    setError(validateMedia(next));
  }, []);

  const submit = useCallback(async (): Promise<boolean> => {
    if (submittingRef.current) return false;

    const mediaError = validateMedia(file);
    if (mediaError) {
      setError(mediaError);
      return false;
    }

    const trimmedCaption = caption.trim();
    if (!file && !trimmedCaption) {
      setError("Add a caption or choose a photo or video.");
      return false;
    }

    submittingRef.current = true;
    setStatus(file ? "uploading" : "posting");
    setError(null);
    attemptRef.current += 1;
    const clientId =
      globalThis.crypto?.randomUUID?.() ?? `story-${Date.now()}-${attemptRef.current}`;

    try {
      const result = file
        ? await createMediaStoryAction({ file, caption: trimmedCaption || null, clientId })
        : await createStoryAction({ caption: trimmedCaption });

      if ("error" in result) {
        setError(result.error.message);
        return false;
      }
      return true;
    } catch {
      setError("Could not post your story. Try again.");
      return false;
    } finally {
      submittingRef.current = false;
      setStatus("idle");
    }
  }, [caption, file]);

  return { caption, setCaption, file, selectFile, status, error, submit };
}
