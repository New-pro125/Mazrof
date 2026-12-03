"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { ActionResult } from "@/shared/lib/action-result";

import {
  addMembersAction,
  createChannelAction,
  createGroupAction,
  deleteChatAction,
  getInviteAction,
  issueInviteAction,
  joinByInviteAction,
  leaveChatAction,
  listMembersAction,
  removeMemberAction,
  revokeInviteAction,
  searchMembersAction,
  setChatMuteAction,
  setChatSelfDestructAction,
  setMemberRoleAction,
  setVisibilityAction,
  subscribeChannelAction,
} from "../actions/managed-chats";
import type { Chat } from "../domain/chat";
import type { InviteIssue, InviteMeta, Member } from "../domain/managed-chat";

import { useChatStore } from "./chat-store";
import { handleChatUnauthorized, isUnauthorizedResult } from "./session-expiry";

function invalid<T>(message: string): ActionResult<T> {
  return { ok: false, error: { code: "VALIDATION", message } };
}

function replaceChat(chat: Chat) {
  const state = useChatStore.getState();
  const exists = state.chats.some((item) => item.id === chat.id);
  state.setChats(
    exists
      ? state.chats.map((item) => (item.id === chat.id ? chat : item))
      : [...state.chats, chat],
  );
}

function selectChat(chat: Chat) {
  replaceChat(chat);
  useChatStore.getState().setSelectedChat(chat);
}

export function useManagedChats(chatId?: string) {
  const [members, setMembers] = useState<Member[]>([]);
  const [invite, setInvite] = useState<InviteMeta | InviteIssue | null>(null);
  const [pending, setPending] = useState(false);
  const inFlightCount = useRef(0);

  const run = useCallback(
    async <T>(work: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
      inFlightCount.current += 1;
      setPending(true);
      try {
        const result = await work();
        if (isUnauthorizedResult(result)) void handleChatUnauthorized();
        return result;
      } finally {
        inFlightCount.current -= 1;
        setPending(inFlightCount.current > 0);
      }
    },
    [],
  );

  const refreshMembers = useCallback(
    async (): Promise<ActionResult<Member[]>> =>
      run(async () => {
        if (!chatId) return invalid<Member[]>("No chat selected");
        const result = await listMembersAction({ chatId });
        if (result.ok) setMembers(result.data);
        return result;
      }),
    [chatId, run],
  );

  const refreshInvite = useCallback(
    async (): Promise<ActionResult<InviteMeta | null>> =>
      run(async () => {
        if (!chatId) return invalid<InviteMeta>("No chat selected");
        const result = await getInviteAction({ chatId });
        if (result.ok) setInvite(result.data);
        return result;
      }),
    [chatId, run],
  );

  useEffect(() => {
    setMembers([]);
    setInvite(null);
    if (chatId) void refreshMembers();
  }, [chatId, refreshMembers]);

  const createGroup = useCallback(
    (input: { title: string; members: string[] }) =>
      run(async () => {
        const result = await createGroupAction(input);
        if (result.ok) selectChat(result.data);
        return result;
      }),
    [run],
  );

  const createChannel = useCallback(
    (input: { title: string; description?: string }) =>
      run(async () => {
        const result = await createChannelAction(input);
        if (result.ok) selectChat(result.data);
        return result;
      }),
    [run],
  );

  const subscribeChannel = useCallback(
    (id: string) =>
      run(async () => {
        const result = await subscribeChannelAction({ chatId: id });
        if (result.ok) selectChat(result.data);
        return result;
      }),
    [run],
  );

  const setVisibility = useCallback(
    (id: string, visibility: "private" | "public") =>
      run(async () => {
        const result = await setVisibilityAction({ chatId: id, visibility });
        if (result.ok) replaceChat(result.data);
        return result;
      }),
    [run],
  );

  const issueInvite = useCallback(
    (id: string) =>
      run(async () => {
        const result = await issueInviteAction({ chatId: id });
        if (result.ok) setInvite(result.data);
        return result;
      }),
    [run],
  );

  const revokeInvite = useCallback(
    (id: string) =>
      run(async () => {
        const result = await revokeInviteAction({ chatId: id });
        if (result.ok) setInvite(null);
        return result;
      }),
    [run],
  );

  const joinByInvite = useCallback(
    (token: string) =>
      run(async () => {
        const result = await joinByInviteAction({ token });
        if (result.ok) selectChat(result.data);
        return result;
      }),
    [run],
  );

  const addMembers = useCallback(
    (id: string, refs: string[]) =>
      run(async () => {
        const result = await addMembersAction({ chatId: id, members: refs });
        if (result.ok) setMembers(result.data);
        return result;
      }),
    [run],
  );

  const removeMember = useCallback(
    (id: string, userId: string) =>
      run(async () => {
        const result = await removeMemberAction({ chatId: id, userId });
        if (result.ok)
          setMembers((current) => current.filter((member) => member.userId !== userId));
        return result;
      }),
    [run],
  );

  const setMemberRole = useCallback(
    (id: string, userId: string, promote: boolean) =>
      run(async () => {
        const result = await setMemberRoleAction({ chatId: id, userId, promote });
        if (result.ok) {
          setMembers((current) =>
            current.map((member) => (member.userId === userId ? result.data : member)),
          );
        }
        return result;
      }),
    [run],
  );

  const leaveChat = useCallback(
    (id: string) =>
      run(async () => {
        const result = await leaveChatAction({ chatId: id });
        if (result.ok) useChatStore.getState().removeChat(id);
        return result;
      }),
    [run],
  );

  const deleteChat = useCallback(
    (id: string) =>
      run(async () => {
        const result = await deleteChatAction({ chatId: id });
        if (result.ok) useChatStore.getState().removeChat(id);
        return result;
      }),
    [run],
  );

  const setMute = useCallback(
    (id: string, preset: "8h" | "7d" | "forever" | null) =>
      run(async () => {
        const result = await setChatMuteAction({ chatId: id, preset });
        const current = useChatStore.getState().getChat(id);
        if (result.ok && current) {
          replaceChat({
            ...current,
            muted: result.data.muted,
            muteExpiresAt: result.data.muteExpiresAt,
          });
        }
        return result;
      }),
    [run],
  );

  const setSelfDestruct = useCallback(
    (id: string, preset: "24h" | "7d" | "90d" | null) =>
      run(async () => {
        const result = await setChatSelfDestructAction({ chatId: id, preset });
        const current = useChatStore.getState().getChat(id);
        if (result.ok && current) {
          replaceChat({ ...current, selfDestructPreset: result.data.preset });
        }
        return result;
      }),
    [run],
  );

  const searchMemberRefs = useCallback(
    (id: string, query: string) => run(() => searchMembersAction({ chatId: id, query })),
    [run],
  );

  return {
    members,
    invite,
    pending,
    refreshMembers,
    refreshInvite,
    createGroup,
    createChannel,
    subscribeChannel,
    setVisibility,
    issueInvite,
    revokeInvite,
    joinByInvite,
    addMembers,
    removeMember,
    setMemberRole,
    leaveChat,
    deleteChat,
    setMute,
    setSelfDestruct,
    searchMemberRefs,
  };
}
