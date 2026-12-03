"use server";

import { ZodError } from "zod";

import { toActionError, type ActionError, type ActionResult } from "@/shared/lib/action-result";

import {
  addMembersInputSchema,
  chatIdInputSchema,
  createChannelInputSchema,
  createGroupInputSchema,
  memberInputSchema,
  memberSearchInputSchema,
  muteInputSchema,
  selfDestructInputSchema,
  setRoleInputSchema,
  tokenInputSchema,
  visibilityInputSchema,
} from "../contract/managed-chat.inputs";
import type { Chat } from "../domain/chat";
import type {
  InviteIssue,
  InviteMeta,
  Member,
  MuteSetting,
  SelfDestructSetting,
} from "../domain/managed-chat";
import {
  deleteAdmin,
  deleteInvite,
  deleteManagedChat,
  deleteMember,
  getInvite,
  getMembers,
  patchMute,
  patchSelfDestruct,
  patchVisibility,
  postAddMembers,
  postCreateChannel,
  postCreateGroup,
  postIssueInvite,
  postJoinInvite,
  postLeave,
  postPromoteAdmin,
  postSubscribe,
  searchMembers,
} from "../server/managed-chats";

function fail(error: unknown): ActionError {
  if (error instanceof ZodError) return { code: "VALIDATION", message: "Invalid input" };
  return toActionError(error);
}

export async function createGroupAction(input: {
  title: string;
  members: string[];
}): Promise<ActionResult<Chat>> {
  try {
    return { ok: true, data: await postCreateGroup(createGroupInputSchema.parse(input)) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function createChannelAction(input: {
  title: string;
  description?: string;
}): Promise<ActionResult<Chat>> {
  try {
    return { ok: true, data: await postCreateChannel(createChannelInputSchema.parse(input)) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function subscribeChannelAction(input: {
  chatId: string;
}): Promise<ActionResult<Chat>> {
  try {
    return { ok: true, data: await postSubscribe(chatIdInputSchema.parse(input).chatId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function setVisibilityAction(input: {
  chatId: string;
  visibility: "private" | "public";
}): Promise<ActionResult<Chat>> {
  try {
    const parsed = visibilityInputSchema.parse(input);
    return { ok: true, data: await patchVisibility(parsed.chatId, parsed.visibility) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function getInviteAction(input: {
  chatId: string;
}): Promise<ActionResult<InviteMeta>> {
  try {
    return { ok: true, data: await getInvite(chatIdInputSchema.parse(input).chatId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function issueInviteAction(input: {
  chatId: string;
}): Promise<ActionResult<InviteIssue>> {
  try {
    return { ok: true, data: await postIssueInvite(chatIdInputSchema.parse(input).chatId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function revokeInviteAction(input: { chatId: string }): Promise<ActionResult<null>> {
  try {
    return { ok: true, data: await deleteInvite(chatIdInputSchema.parse(input).chatId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function joinByInviteAction(input: { token: string }): Promise<ActionResult<Chat>> {
  try {
    return { ok: true, data: await postJoinInvite(tokenInputSchema.parse(input).token) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function listMembersAction(input: {
  chatId: string;
}): Promise<ActionResult<Member[]>> {
  try {
    return { ok: true, data: await getMembers(chatIdInputSchema.parse(input).chatId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function searchMembersAction(input: {
  chatId: string;
  query: string;
}): Promise<ActionResult<Member[]>> {
  try {
    const parsed = memberSearchInputSchema.parse(input);
    return { ok: true, data: await searchMembers(parsed.chatId, parsed.query) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function addMembersAction(input: {
  chatId: string;
  members: string[];
}): Promise<ActionResult<Member[]>> {
  try {
    const parsed = addMembersInputSchema.parse(input);
    return { ok: true, data: await postAddMembers(parsed.chatId, parsed.members) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function removeMemberAction(input: {
  chatId: string;
  userId: string;
}): Promise<ActionResult<null>> {
  try {
    const parsed = memberInputSchema.parse(input);
    return { ok: true, data: await deleteMember(parsed.chatId, parsed.userId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function setMemberRoleAction(input: {
  chatId: string;
  userId: string;
  promote: boolean;
}): Promise<ActionResult<Member>> {
  try {
    const parsed = setRoleInputSchema.parse(input);
    return {
      ok: true,
      data: parsed.promote
        ? await postPromoteAdmin(parsed.chatId, parsed.userId)
        : await deleteAdmin(parsed.chatId, parsed.userId),
    };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function leaveChatAction(input: { chatId: string }): Promise<ActionResult<null>> {
  try {
    return { ok: true, data: await postLeave(chatIdInputSchema.parse(input).chatId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function deleteChatAction(input: { chatId: string }): Promise<ActionResult<null>> {
  try {
    return { ok: true, data: await deleteManagedChat(chatIdInputSchema.parse(input).chatId) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function setChatMuteAction(input: {
  chatId: string;
  preset: "8h" | "7d" | "forever" | null;
}): Promise<ActionResult<MuteSetting>> {
  try {
    const parsed = muteInputSchema.parse(input);
    return { ok: true, data: await patchMute(parsed.chatId, parsed.preset) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

export async function setChatSelfDestructAction(input: {
  chatId: string;
  preset: "24h" | "7d" | "90d" | null;
}): Promise<ActionResult<SelfDestructSetting>> {
  try {
    const parsed = selfDestructInputSchema.parse(input);
    return { ok: true, data: await patchSelfDestruct(parsed.chatId, parsed.preset) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}
