"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { deleteStoryAction } from "../actions/delete";
import { listStoryFeedAction, listMyStoriesAction } from "../actions/feed";
import type { Story, StoryFeedGroup } from "../domain/stories";

type StoryFeedState = {
  status: "loading" | "ready" | "error";
  groups: StoryFeedGroup[];
  myStories: Story[];
  error: string | null;
  myStoriesError: string | null;
  deleteError: string | null;
  deletingId: string | null;
};

const initialState: StoryFeedState = {
  status: "loading",
  groups: [],
  myStories: [],
  error: null,
  myStoriesError: null,
  deleteError: null,
  deletingId: null,
};

/**
 * Loads the viewable feed and the viewer's own active stories.
 * The own list is kept separate so the feed can still render when it fails.
 */
export function useStoryFeed() {
  const [state, setState] = useState<StoryFeedState>(initialState);
  const [reloadKey, setReloadKey] = useState(0);
  const deletingRef = useRef(false);

  useEffect(() => {
    let active = true;

    async function load() {
      setState((previous) => ({
        ...previous,
        status: "loading",
        error: null,
        deleteError: null,
      }));

      try {
        const [feed, mine] = await Promise.all([listStoryFeedAction(), listMyStoriesAction()]);
        if (!active) return;

        if (!feed.ok) {
          setState({
            status: "error",
            groups: [],
            myStories: mine.ok ? mine.data : [],
            error: "error" in feed ? feed.error.message : "Could not load stories.",
            myStoriesError: "error" in mine ? mine.error.message : null,
            deleteError: null,
            deletingId: null,
          });
          return;
        }

        setState({
          status: "ready",
          groups: feed.data,
          myStories: mine.ok ? mine.data : [],
          error: null,
          myStoriesError: "error" in mine ? mine.error.message : null,
          deleteError: null,
          deletingId: null,
        });
      } catch {
        if (!active) return;
        setState({
          status: "error",
          groups: [],
          myStories: [],
          error: "Could not load stories.",
          myStoriesError: null,
          deleteError: null,
          deletingId: null,
        });
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const removeMyStory = useCallback(
    async (id: string): Promise<boolean> => {
      if (deletingRef.current) return false;

      const previous = state.myStories;
      deletingRef.current = true;
      setState((current) => ({
        ...current,
        myStories: current.myStories.filter((story) => story.id !== id),
        deleteError: null,
        deletingId: id,
      }));

      try {
        const result = await deleteStoryAction({ id });
        if ("error" in result) {
          setState((current) => ({
            ...current,
            myStories: previous,
            deleteError: result.error.message,
          }));
          return false;
        }
        reload();
        return true;
      } catch {
        setState((current) => ({
          ...current,
          myStories: previous,
          deleteError: "Could not delete story. Try again.",
        }));
        return false;
      } finally {
        deletingRef.current = false;
        setState((current) => ({ ...current, deletingId: null }));
      }
    },
    [reload, state.myStories],
  );

  return { ...state, reload, removeMyStory };
}
