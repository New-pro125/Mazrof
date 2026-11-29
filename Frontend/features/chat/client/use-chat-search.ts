"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { toast } from "@/shared/client/use-toast";

import { searchMessagesAction } from "../actions/chats";
import type { Message } from "../domain/chat";
import type { ChatSearchStatus } from "../domain/message-presentation";

import { useChatStore } from "./chat-store";
import { handleChatUnauthorized, isUnauthorizedResult } from "./session-expiry";

export type { ChatSearchStatus } from "../domain/message-presentation";

export type ChatSearchController = {
  isOpen: boolean;
  query: string;
  results: Message[];
  nextCursor: string | null;
  status: ChatSearchStatus;
  error: string | null;
  highlightedMessageId: string | null;
  outsideLoadedIds: string[];
  setQuery: (value: string) => void;
  open: () => void;
  close: () => void;
  submit: () => Promise<void>;
  loadMore: () => Promise<void>;
  jumpTo: (messageId: string) => void;
  clearHighlight: () => void;
};

const INITIAL_STATE = {
  isOpen: false,
  query: "",
  results: [] as Message[],
  nextCursor: null as string | null,
  status: "idle" as ChatSearchStatus,
  error: null as string | null,
  highlightedMessageId: null as string | null,
  outsideLoadedIds: [] as string[],
};

function searchErrorMessage(code: string | undefined): string {
  if (code === "NOT_CHAT_MEMBER" || code === "USER_BLOCKED" || code === "E2EE_NOT_ALLOWED") {
    return "Search is unavailable for this chat.";
  }
  if (code === "RATE_LIMITED" || code === "CONFLICT") {
    return "Search is temporarily unavailable. Please try again.";
  }
  return "Search failed. Please try again.";
}

function appendUnique(current: Message[], incoming: Message[]): Message[] {
  const seen = new Set(current.map((message) => message.id));
  return [...current, ...incoming.filter((message) => !seen.has(message.id))];
}

export function useChatSearch(chatId: string): ChatSearchController {
  const [state, setState] = useState(INITIAL_STATE);
  const sequence = useRef(0);
  const submittedQuery = useRef("");

  useEffect(() => {
    sequence.current += 1;
    submittedQuery.current = "";
    setState(INITIAL_STATE);
    return () => {
      sequence.current += 1;
    };
  }, [chatId]);

  const setQuery = useCallback((value: string) => {
    setState((current) => ({ ...current, query: value }));
  }, []);

  const open = useCallback(() => {
    setState((current) => (current.query.trim() ? { ...current, isOpen: true } : current));
  }, []);

  const close = useCallback(() => {
    sequence.current += 1;
    submittedQuery.current = "";
    setState((current) => ({
      ...current,
      isOpen: false,
      status: "idle",
      results: [],
      nextCursor: null,
      error: null,
      outsideLoadedIds: [],
    }));
  }, []);

  const submit = useCallback(async () => {
    const q = state.query.trim();
    if (!q) return;
    submittedQuery.current = q;
    const requested = ++sequence.current;
    setState((current) => ({
      ...current,
      isOpen: true,
      status: "loading",
      results: [],
      nextCursor: null,
      error: null,
      outsideLoadedIds: [],
    }));

    const result = await searchMessagesAction({ chatId, q });
    if (requested !== sequence.current) return;

    if (result.ok) {
      setState((current) => ({
        ...current,
        status: "ready",
        results: result.data.items,
        nextCursor: result.data.nextCursor,
      }));
      return;
    }

    if (isUnauthorizedResult(result)) void handleChatUnauthorized();
    const code = "error" in result ? result.error.code : undefined;
    const message = searchErrorMessage(code);
    setState((current) => ({ ...current, status: "error", error: message }));
    if (code === "CONFLICT") {
      toast({ title: "Search unavailable", description: message, variant: "destructive" });
    }
  }, [chatId, state.query]);

  const loadMore = useCallback(async () => {
    const cursor = state.nextCursor;
    if (!cursor) return;
    const requested = ++sequence.current;
    setState((current) => ({ ...current, status: "loading", error: null }));

    const result = await searchMessagesAction({ chatId, q: submittedQuery.current, cursor });
    if (requested !== sequence.current) return;

    if (result.ok) {
      setState((current) => ({
        ...current,
        status: "ready",
        results: appendUnique(current.results, result.data.items),
        nextCursor: result.data.nextCursor,
      }));
      return;
    }

    if (isUnauthorizedResult(result)) void handleChatUnauthorized();
    const code = "error" in result ? result.error.code : undefined;
    const message = searchErrorMessage(code);
    setState((current) => ({ ...current, status: "error", error: message }));
    if (code === "CONFLICT") {
      toast({ title: "Search unavailable", description: message, variant: "destructive" });
    }
  }, [chatId, state.nextCursor]);

  const jumpTo = useCallback(
    (messageId: string) => {
      const loaded = useChatStore
        .getState()
        .getMessages(chatId)
        .some((message) => message.id === messageId);
      if (!loaded) {
        setState((current) => ({
          ...current,
          outsideLoadedIds: [...new Set([...current.outsideLoadedIds, messageId])],
        }));
        return;
      }
      sequence.current += 1;
      submittedQuery.current = "";
      setState((current) => ({
        ...current,
        isOpen: false,
        status: "idle",
        highlightedMessageId: messageId,
        outsideLoadedIds: [],
      }));
    },
    [chatId],
  );

  const clearHighlight = useCallback(() => {
    setState((current) => ({ ...current, highlightedMessageId: null }));
  }, []);

  return {
    ...state,
    setQuery,
    open,
    close,
    submit,
    loadMore,
    jumpTo,
    clearHighlight,
  };
}
