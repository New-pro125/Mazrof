"use client";

import { useCallback, useEffect, useRef } from "react";

import { deleteDraftAction, getDraftAction, saveDraftAction } from "../actions/chats";

import { useChatStore } from "./chat-store";
import { useInputTextMessage } from "./input-message-store";

const DRAFT_SAVE_DELAY_MS = 700;

/** Backend drafts are limited to direct cloud chats. */
function isDraftEligibleChat(type: string | undefined): boolean {
  return type === "direct";
}

/** Loads and autosaves the current text composer draft per selected direct chat. */
export function useDraftSync() {
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const chatType = useChatStore((state) => state.selectedChatRoom?.type);
  const textMessage = useInputTextMessage((state) => state.textMessage);
  const setTextMessage = useInputTextMessage((state) => state.setTextMessage);

  // Only a successfully loaded draft is eligible for autosave. A rejected or
  // unsupported chat leaves activeChatIdRef null, so typing cannot trigger writes.
  // pendingChatIdRef tracks the in-flight load so fast chat switches still flush edits.
  const activeChatIdRef = useRef<string | null>(null);
  const pendingChatIdRef = useRef<string | null>(null);
  const baselineBodyRef = useRef<string>("");
  const textRef = useRef(textMessage);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveVersionRef = useRef(0);

  textRef.current = textMessage;

  const schedulePersist = useCallback((id: string, rawBody: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const version = ++saveVersionRef.current;
    const body = rawBody.trim();

    if (!body) {
      void deleteDraftAction({ chatId: id }).then((result) => {
        if (result.ok && activeChatIdRef.current === id && version === saveVersionRef.current) {
          baselineBodyRef.current = "";
        }
      });
      return;
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (activeChatIdRef.current !== id || version !== saveVersionRef.current) return;
      const currentBody = textRef.current.trim();
      if (!currentBody) return;
      void saveDraftAction({ chatId: id, body: currentBody }).then((result) => {
        if (result.ok && activeChatIdRef.current === id && version === saveVersionRef.current) {
          baselineBodyRef.current = currentBody;
        }
      });
    }, DRAFT_SAVE_DELAY_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const eligible = isDraftEligibleChat(chatType);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const previousChatId = activeChatIdRef.current ?? pendingChatIdRef.current;
    const previousBaseline = activeChatIdRef.current ? baselineBodyRef.current : "";
    const previousText = textRef.current.trim();
    activeChatIdRef.current = null;
    pendingChatIdRef.current = null;
    baselineBodyRef.current = "";
    saveVersionRef.current += 1;

    if (previousChatId && previousText !== previousBaseline) {
      if (previousText) void saveDraftAction({ chatId: previousChatId, body: previousText });
      else void deleteDraftAction({ chatId: previousChatId });
    }

    setTextMessage("");

    if (!chatId || !eligible) {
      return;
    }

    let cancelled = false;
    pendingChatIdRef.current = chatId;
    void (async () => {
      const result = await getDraftAction({ chatId });
      if (cancelled) return;
      pendingChatIdRef.current = null;
      if (!result.ok) {
        // Keep sync disabled for this chat so unsupported drafts cause no writes.
        return;
      }

      const body = result.data?.body ?? "";
      baselineBodyRef.current = body;
      activeChatIdRef.current = chatId;

      if (textRef.current.trim() === "") {
        setTextMessage(body);
        return;
      }

      // The user typed while the draft was loading; keep their text and persist it.
      schedulePersist(chatId, textRef.current);
    })();

    return () => {
      cancelled = true;
    };
  }, [chatId, eligible, schedulePersist, setTextMessage]);

  useEffect(() => {
    if (!chatId || !eligible || activeChatIdRef.current !== chatId) return;
    if (textMessage.trim() === baselineBodyRef.current) return;
    schedulePersist(chatId, textMessage);
  }, [chatId, eligible, schedulePersist, textMessage]);
}
