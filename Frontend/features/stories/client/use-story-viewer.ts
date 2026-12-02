"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";

import { listStoryFeedAction } from "../actions/feed";
import { resolveStoryMediaAction } from "../actions/media";
import type { ResolvedStoryMedia, Story, StoryFeedGroup, StoryOwner } from "../domain/stories";

export type StoryViewerMediaState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; media: ResolvedStoryMedia }
  | { status: "error"; message: string; retryable: boolean };

export type StoryViewerStatus = "loading" | "ready" | "empty" | "error" | "closing";

type State = {
  status: StoryViewerStatus;
  owner: StoryOwner | null;
  stories: Story[];
  index: number;
  progress: number;
  media: StoryViewerMediaState;
  error: string | null;
};

type Action =
  | { type: "load" }
  | { type: "loaded"; group: StoryFeedGroup | null; now: number }
  | { type: "loadError"; message: string }
  | { type: "mediaLoading" }
  | { type: "mediaReady"; media: ResolvedStoryMedia }
  | { type: "mediaError"; message: string; retryable: boolean }
  | { type: "mediaIdle" }
  | { type: "removeStory"; id: string; now: number }
  | { type: "next"; now: number }
  | { type: "previous"; now: number }
  | { type: "close" }
  | { type: "setProgress"; value: number };

const INITIAL_STATE: State = {
  status: "loading",
  owner: null,
  stories: [],
  index: 0,
  progress: 0,
  media: { status: "idle" },
  error: null,
};

const DEFAULT_IMAGE_DURATION_MS = 5000;

function pruneExpired(stories: Story[], now: number): Story[] {
  return stories.filter((story) => {
    const expiresAt = Date.parse(story.expiresAt);
    return Number.isNaN(expiresAt) || expiresAt > now;
  });
}

function closing(state: State): State {
  return {
    ...state,
    status: "closing",
    stories: [],
    index: 0,
    progress: 0,
    media: { status: "idle" },
  };
}

function positionOf(stories: Story[], index: number, currentId: string | undefined): number {
  if (currentId) {
    const found = stories.findIndex((story) => story.id === currentId);
    if (found !== -1) return found;
  }
  return Math.min(index, stories.length - 1);
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "load":
      return {
        ...INITIAL_STATE,
        status: "loading",
      };
    case "loaded": {
      const stories = action.group ? pruneExpired(action.group.stories, action.now) : [];
      return {
        ...state,
        status: stories.length > 0 ? "ready" : "empty",
        owner: action.group?.owner ?? null,
        stories,
        index: 0,
        progress: 0,
        media: { status: "idle" },
        error: null,
      };
    }
    case "loadError":
      return {
        ...state,
        status: "error",
        stories: [],
        index: 0,
        progress: 0,
        media: { status: "idle" },
        error: action.message,
      };
    case "mediaLoading":
      return { ...state, media: { status: "loading" } };
    case "mediaReady":
      return { ...state, media: { status: "ready", media: action.media }, progress: 0 };
    case "mediaError":
      return {
        ...state,
        media: { status: "error", message: action.message, retryable: action.retryable },
      };
    case "mediaIdle":
      return state.media.status === "idle" ? state : { ...state, media: { status: "idle" } };
    case "setProgress":
      return { ...state, progress: Math.min(Math.max(action.value, 0), 1) };
    case "removeStory": {
      const currentId = state.stories[state.index]?.id;
      const stories = pruneExpired(
        state.stories.filter((story) => story.id !== action.id),
        action.now,
      );
      if (stories.length === 0) return closing(state);
      return {
        ...state,
        status: "ready",
        stories,
        index: positionOf(stories, state.index, currentId),
        progress: 0,
        media: { status: "idle" },
      };
    }
    case "next": {
      const stories = pruneExpired(state.stories, action.now);
      if (stories.length === 0) return closing(state);
      const position = positionOf(stories, state.index, state.stories[state.index]?.id);
      if (position + 1 >= stories.length) return closing(state);
      return {
        ...state,
        status: "ready",
        stories,
        index: position + 1,
        progress: 0,
        media: { status: "idle" },
      };
    }
    case "previous": {
      const stories = pruneExpired(state.stories, action.now);
      if (stories.length === 0) return closing(state);
      const position = positionOf(stories, state.index, state.stories[state.index]?.id);
      if (position <= 0) return closing(state);
      return {
        ...state,
        status: "ready",
        stories,
        index: position - 1,
        progress: 0,
        media: { status: "idle" },
      };
    }
    case "close":
      return closing(state);
    default:
      return state;
  }
}

function mediaErrorMessage(code: string): string {
  switch (code) {
    case "UNAUTHORIZED":
      return "Sign in again to view this story.";
    case "FORBIDDEN":
      return "You do not have access to this story.";
    case "CONFLICT":
      return "This story's media is still processing.";
    default:
      return "This story's media could not be loaded.";
  }
}

type UseStoryViewerOptions = {
  ownerId: string | null;
  onClose: () => void;
  imageDurationMs?: number;
};

/**
 * Owns the viewer sequence: loading the owner's group, expiry pruning, navigation,
 * media resolution and progress timers. Rendering stays in `story-viewer.tsx`.
 */
export function useStoryViewer({
  ownerId,
  onClose,
  imageDurationMs = DEFAULT_IMAGE_DURATION_MS,
}: UseStoryViewerOptions) {
  const [state, dispatch] = useReducer(reducer, INITIAL_STATE);
  const [reloadKey, setReloadKey] = useState(0);
  const [mediaAttempt, setMediaAttempt] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const mediaCache = useRef(new Map<string, ResolvedStoryMedia>());
  const mediaElementRetries = useRef(new Set<string>());
  const onCloseRef = useRef(onClose);
  const closedRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closedRef.current = false;
    mediaElementRetries.current.clear();
    if (!ownerId) {
      dispatch({ type: "loaded", group: null, now: Date.now() });
      return;
    }

    let active = true;
    dispatch({ type: "load" });

    async function load() {
      try {
        const result = await listStoryFeedAction();
        if (!active) return;
        if (!result.ok) {
          dispatch({ type: "loadError", message: "Could not load stories." });
          return;
        }
        const group = result.data.find((candidate) => candidate.owner.id === ownerId) ?? null;
        dispatch({ type: "loaded", group, now: Date.now() });
      } catch {
        if (active) dispatch({ type: "loadError", message: "Could not load stories." });
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [ownerId, reloadKey]);

  useEffect(() => {
    if (state.status !== "closing" || closedRef.current) return;
    closedRef.current = true;
    onCloseRef.current();
  }, [state.status]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        dispatch({ type: "close" });
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        dispatch({ type: "next", now: Date.now() });
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        dispatch({ type: "previous", now: Date.now() });
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const current = state.status === "ready" ? (state.stories[state.index] ?? null) : null;
  const currentId = current?.id;
  const currentMediaKey = current?.mediaKey;
  const currentExpiresAt = current?.expiresAt;

  useEffect(() => {
    if (!currentId || !currentMediaKey) {
      dispatch({ type: "mediaIdle" });
      return;
    }

    const cached = mediaCache.current.get(currentMediaKey);
    if (cached) {
      const cachedExpiry = Date.parse(cached.expiresAt);
      if (Number.isNaN(cachedExpiry) || cachedExpiry <= Date.now()) {
        mediaCache.current.delete(currentMediaKey);
      } else {
        dispatch({ type: "mediaReady", media: cached });
        return;
      }
    }

    let active = true;
    dispatch({ type: "mediaLoading" });

    resolveStoryMediaAction({ objectKey: currentMediaKey })
      .then((result) => {
        if (!active) return;
        if (result.ok) {
          mediaCache.current.set(currentMediaKey, result.data);
          dispatch({ type: "mediaReady", media: result.data });
          return;
        }
        if (!("error" in result)) {
          dispatch({
            type: "mediaError",
            message: mediaErrorMessage("HTTP_ERROR"),
            retryable: true,
          });
          return;
        }
        if (result.error.code === "NOT_FOUND") {
          dispatch({ type: "removeStory", id: currentId, now: Date.now() });
          return;
        }
        dispatch({
          type: "mediaError",
          message: mediaErrorMessage(result.error.code),
          retryable: result.error.code !== "UNAUTHORIZED",
        });
      })
      .catch(() => {
        if (!active) return;
        dispatch({
          type: "mediaError",
          message: "This story's media could not be loaded.",
          retryable: true,
        });
      });

    return () => {
      active = false;
    };
  }, [currentId, currentMediaKey, mediaAttempt]);

  useEffect(() => {
    if (state.status !== "ready" || !currentId || !currentExpiresAt) return;
    const expiresAt = Date.parse(currentExpiresAt);
    if (Number.isNaN(expiresAt)) return;

    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      dispatch({ type: "removeStory", id: currentId, now: Date.now() });
      return;
    }

    const timer = window.setTimeout(() => {
      dispatch({ type: "removeStory", id: currentId, now: Date.now() });
    }, remaining);

    return () => window.clearTimeout(timer);
  }, [state.status, currentId, currentExpiresAt]);

  const mediaType = state.media.status === "ready" ? state.media.media.contentType : null;
  const isVideo = mediaType?.startsWith("video/") ?? false;
  const waitingForMedia = Boolean(currentMediaKey) && state.media.status !== "ready";
  const canAutoAdvance =
    state.status === "ready" &&
    Boolean(currentId) &&
    !reducedMotion &&
    !isVideo &&
    !waitingForMedia;

  useEffect(() => {
    if (!canAutoAdvance) return;
    const startedAt = Date.now();
    dispatch({ type: "setProgress", value: 0 });

    const timer = window.setInterval(() => {
      const value = Math.min((Date.now() - startedAt) / imageDurationMs, 1);
      dispatch({ type: "setProgress", value });
      if (value >= 1) {
        window.clearInterval(timer);
        dispatch({ type: "next", now: Date.now() });
      }
    }, 50);

    return () => window.clearInterval(timer);
  }, [canAutoAdvance, currentId, imageDurationMs]);

  const next = useCallback(() => dispatch({ type: "next", now: Date.now() }), []);
  const previous = useCallback(() => dispatch({ type: "previous", now: Date.now() }), []);
  const close = useCallback(() => dispatch({ type: "close" }), []);
  const retryMedia = useCallback(() => setMediaAttempt((attempt) => attempt + 1), []);
  const retryLoad = useCallback(() => setReloadKey((key) => key + 1), []);
  const setVideoProgress = useCallback((value: number) => {
    dispatch({ type: "setProgress", value: Number.isFinite(value) ? value : 0 });
  }, []);
  const mediaElementError = useCallback(() => {
    if (!currentId || !currentMediaKey) return;
    mediaCache.current.delete(currentMediaKey);

    if (!mediaElementRetries.current.has(currentMediaKey)) {
      mediaElementRetries.current.add(currentMediaKey);
      dispatch({ type: "mediaLoading" });
      setMediaAttempt((attempt) => attempt + 1);
      return;
    }

    mediaElementRetries.current.delete(currentMediaKey);
    dispatch({
      type: "mediaError",
      message: mediaErrorMessage("HTTP_ERROR"),
      retryable: true,
    });
  }, [currentId, currentMediaKey]);

  return {
    ...state,
    reducedMotion,
    next,
    previous,
    close,
    retryMedia,
    retryLoad,
    setVideoProgress,
    mediaElementError,
  };
}
