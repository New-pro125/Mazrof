import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { requireAccessToken } from "@/shared/server/auth";
import { backendFetch } from "@/shared/server/http";

import { chatViewDtoSchema } from "../contract/chat.dto";
import { toChat } from "../contract/chat.mapper";
import {
  inviteIssueDtoSchema,
  inviteMetaDtoSchema,
  memberListDtoSchema,
  muteSettingDtoSchema,
  selfDestructSettingDtoSchema,
} from "../contract/managed-chat.dto";
import type {
  CreateChannelInput,
  CreateGroupInput,
  MuteInput,
  SelfDestructInput,
} from "../contract/managed-chat.inputs";
import {
  toInviteIssue,
  toInviteMeta,
  toMember,
  toMuteSetting,
  toSelfDestructSetting,
} from "../contract/managed-chat.mapper";
import type { Chat as ChatView } from "../domain/chat";
import type {
  InviteIssue,
  InviteMeta,
  Member,
  MuteSetting,
  SelfDestructSetting,
} from "../domain/managed-chat";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid managed chat API response", error);
  }
}

function request(method?: string, body?: unknown) {
  return {
    cache: "no-store" as const,
    token: requireAccessToken(),
    ...(method ? { method } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
}

function toChatView(raw: unknown): ChatView {
  return toChat(parse(chatViewDtoSchema, raw));
}

export async function postCreateGroup(input: CreateGroupInput): Promise<ChatView> {
  return toChatView(await backendFetch<unknown>("/api/chats/group", request("POST", input)));
}
export async function postCreateChannel(input: CreateChannelInput): Promise<ChatView> {
  return toChatView(await backendFetch<unknown>("/api/chats/channel", request("POST", input)));
}
export async function postSubscribe(chatId: string): Promise<ChatView> {
  return toChatView(await backendFetch<unknown>(`/api/chats/${chatId}/subscribe`, request("POST")));
}
export async function patchVisibility(
  chatId: string,
  visibility: "private" | "public",
): Promise<ChatView> {
  return toChatView(
    await backendFetch<unknown>(
      `/api/chats/${chatId}/visibility`,
      request("PATCH", { visibility }),
    ),
  );
}
export async function getInvite(chatId: string): Promise<InviteMeta> {
  const raw = await backendFetch<unknown>(`/api/chats/${chatId}/invite`, request());
  return toInviteMeta(parse(inviteMetaDtoSchema, raw));
}
export async function postIssueInvite(chatId: string): Promise<InviteIssue> {
  const raw = await backendFetch<unknown>(`/api/chats/${chatId}/invite`, request("POST"));
  return toInviteIssue(parse(inviteIssueDtoSchema, raw));
}
export async function deleteInvite(chatId: string): Promise<null> {
  return backendFetch<null>(`/api/chats/${chatId}/invite`, request("DELETE"));
}
export async function postJoinInvite(token: string): Promise<ChatView> {
  return toChatView(
    await backendFetch<unknown>(`/api/chats/invite/${token}/join`, request("POST")),
  );
}
export async function getMembers(chatId: string): Promise<Member[]> {
  const raw = await backendFetch<unknown>(`/api/chats/${chatId}/members`, request());
  return parse(memberListDtoSchema, raw).map(toMember);
}
export async function searchMembers(chatId: string, query: string): Promise<Member[]> {
  const qs = new URLSearchParams({ q: query, limit: "30" });
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/members/search?${qs.toString()}`,
    request(),
  );
  return parse(memberListDtoSchema, raw).map(toMember);
}
export async function postAddMembers(chatId: string, members: string[]): Promise<Member[]> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/members`,
    request("POST", { members }),
  );
  return parse(memberListDtoSchema, raw).map(toMember);
}
export async function deleteMember(chatId: string, userId: string): Promise<null> {
  return backendFetch<null>(`/api/chats/${chatId}/members/${userId}`, request("DELETE"));
}
export async function postPromoteAdmin(chatId: string, userId: string): Promise<Member> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/members/${userId}/admin`,
    request("POST"),
  );
  return toMember(parse(memberListDtoSchema, [raw])[0]);
}
export async function deleteAdmin(chatId: string, userId: string): Promise<Member> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/members/${userId}/admin`,
    request("DELETE"),
  );
  return toMember(parse(memberListDtoSchema, [raw])[0]);
}
export async function postLeave(chatId: string): Promise<null> {
  return backendFetch<null>(`/api/chats/${chatId}/leave`, request("POST"));
}
export async function deleteManagedChat(chatId: string): Promise<null> {
  return backendFetch<null>(`/api/chats/${chatId}`, request("DELETE"));
}
export async function patchMute(chatId: string, preset: MuteInput["preset"]): Promise<MuteSetting> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/mute`,
    request("PATCH", { preset }),
  );
  return toMuteSetting(parse(muteSettingDtoSchema, raw));
}

export async function patchSelfDestruct(
  chatId: string,
  preset: SelfDestructInput["preset"],
): Promise<SelfDestructSetting> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/self-destruct`,
    request("PATCH", { preset }),
  );
  return toSelfDestructSetting(parse(selfDestructSettingDtoSchema, raw));
}
