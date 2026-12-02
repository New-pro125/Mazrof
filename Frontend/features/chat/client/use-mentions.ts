"use client";

import { useCallback, useEffect, useState } from "react";

import type { ActionResult } from "@/shared/lib/action-result";

import { listMentionsAction, readMentionAction, readMentionsAction } from "../actions/chats";
import type { MentionInboxItem, MentionReadResult } from "../domain/chat";

import { handleChatUnauthorized, isUnauthorizedResult } from "./session-expiry";

const PAGE_SIZE = 30;

export type MentionsStatus = "loading" | "ready" | "error";

export type MentionsController = {
  mentions: MentionInboxItem[];
  unreadCount: number;
  nextCursor: string | null;
  status: MentionsStatus;
  error: string | null;
  loadMore: () => Promise<void>;
  markOneRead: (mentionId: string) => Promise<ActionResult<MentionReadResult>>;
  markLoadedRead: () => Promise<ActionResult<number>>;
};

type MentionsState = Pick<
  MentionsController,
  "mentions" | "unreadCount" | "nextCursor" | "status" | "error"
>;

const INITIAL_STATE: MentionsState = {
  mentions: [],
  unreadCount: 0,
  nextCursor: null,
  status: "loading",
  error: null,
};

function mergeMentions(
  current: MentionInboxItem[],
  incoming: MentionInboxItem[],
): MentionInboxItem[] {
  const seen = new Set(current.map((mention) => mention.id));
  return [...current, ...incoming.filter((mention) => !seen.has(mention.id))];
}

export function useMentions(): MentionsController {
  const [state, setState] = useState<MentionsState>(INITIAL_STATE);

  useEffect(() => {
    let active = true;

    void listMentionsAction({ limit: PAGE_SIZE }).then((result) => {
      if (!active) return;
      if ("error" in result) {
        const errorMessage = result.error.message;
        setState((current) => ({
          ...current,
          status: "error",
          error: errorMessage,
        }));
        if (isUnauthorizedResult(result)) void handleChatUnauthorized();
        return;
      }
      setState({
        mentions: result.data.items,
        unreadCount: result.data.unreadCount,
        nextCursor: result.data.nextCursor,
        status: "ready",
        error: null,
      });
    });

    return () => {
      active = false;
    };
  }, []);

  const loadMore = useCallback(async () => {
    if (!state.nextCursor) return;
    const result = await listMentionsAction({
      limit: PAGE_SIZE,
      cursor: state.nextCursor,
    });
    if (result.ok) {
      setState((current) => ({
        mentions: mergeMentions(current.mentions, result.data.items),
        unreadCount: result.data.unreadCount,
        nextCursor: result.data.nextCursor,
        status: "ready",
        error: null,
      }));
    } else if (isUnauthorizedResult(result)) {
      void handleChatUnauthorized();
    }
  }, [state.nextCursor]);

  const markOneRead = useCallback(
    async (mentionId: string): Promise<ActionResult<MentionReadResult>> => {
      const result = await readMentionAction({ mentionId });
      if (result.ok) {
        setState((current) => {
          const target = current.mentions.find((mention) => mention.id === mentionId);
          return {
            ...current,
            mentions: current.mentions.map((mention) =>
              mention.id === mentionId ? { ...mention, readAt: result.data.readAt } : mention,
            ),
            unreadCount: Math.max(0, current.unreadCount - (target && !target.readAt ? 1 : 0)),
          };
        });
      } else if (isUnauthorizedResult(result)) {
        void handleChatUnauthorized();
      }
      return result;
    },
    [],
  );

  const markLoadedRead = useCallback(async (): Promise<ActionResult<number>> => {
    const mentionIds = state.mentions
      .filter((mention) => mention.readAt === null)
      .map((mention) => mention.id);
    if (mentionIds.length === 0) return { ok: true, data: 0 };

    const result = await readMentionsAction({ mentionIds });
    if (result.ok) {
      const readAt = new Date().toISOString();
      setState((current) => {
        const marked = new Set(mentionIds);
        return {
          ...current,
          mentions: current.mentions.map((mention) =>
            marked.has(mention.id) ? { ...mention, readAt } : mention,
          ),
          unreadCount: Math.max(0, current.unreadCount - result.data),
        };
      });
    } else if (isUnauthorizedResult(result)) {
      void handleChatUnauthorized();
    }
    return result;
  }, [state.mentions]);

  return { ...state, loadMore, markOneRead, markLoadedRead };
}
