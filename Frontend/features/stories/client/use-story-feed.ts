"use client";

import { useCallback, useEffect, useState } from "react";

import { listStoryFeedAction, listMyStoriesAction } from "../actions/feed";
import type { Story, StoryFeedGroup } from "../domain/stories";

type StoryFeedState = {
  status: "loading" | "ready" | "error";
  groups: StoryFeedGroup[];
  myStories: Story[];
  error: string | null;
};

const initialState: StoryFeedState = {
  status: "loading",
  groups: [],
  myStories: [],
  error: null,
};

/**
 * Loads the viewable feed and the viewer's own active stories.
 * The own list is kept separate so the feed can still render when it fails.
 */
export function useStoryFeed() {
  const [state, setState] = useState<StoryFeedState>(initialState);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function load() {
      setState((previous) => ({ ...previous, status: "loading", error: null }));

      try {
        const [feed, mine] = await Promise.all([listStoryFeedAction(), listMyStoriesAction()]);
        if (!active) return;

        if (!feed.ok) {
          setState({
            status: "error",
            groups: [],
            myStories: mine.ok ? mine.data : [],
            error: "error" in feed ? feed.error.message : "Could not load stories.",
          });
          return;
        }

        setState({
          status: "ready",
          groups: feed.data,
          myStories: mine.ok ? mine.data : [],
          error: null,
        });
      } catch {
        if (!active) return;
        setState({
          status: "error",
          groups: [],
          myStories: [],
          error: "Could not load stories.",
        });
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  return { ...state, reload };
}
