# Managed Chats (Groups & Channels) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace placeholder group/channel screens and legacy services with a real, backend-backed managed-chat subsystem covering messaging, membership, roles, visibility, invites, mute, leave, and delete.

**Architecture:** Extend `features/chat/` with managed-chat contracts, domain types, a `backendFetch` gateway, server actions, and client hooks; keep the existing chat store, `useMessages`, and polling transport as the only list/history/write pipeline. Rewire existing group/channel components to those hooks, add a shared managed-chat room and an invite-join page with safe login return-to, and delete the legacy group/channel services and member hooks.

**Tech Stack:** Next.js App Router, React 18, TypeScript, Zod, Zustand, existing `features/chat` patterns, Jest + Testing Library.

**Spec:** `Frontend/docs/superpowers/specs/2026-11-29-managed-chats-design.md`

## Global Constraints

- Frontend only; `backend/` is read-only. Do not run backend gates as frontend acceptance.
- No new dependencies and no new top-level folders. New code lives under existing `features/chat/`, `components/`, `app/`, and `tests/` trees.
- Raw `fetch` stays only in `shared/server/http.ts` and `shared/client/http.ts`. Every managed-chat backend call uses `backendFetch` with explicit `cache: "no-store"`.
- UUIDs remain typed end to end; no numeric IDs and no JSON-content shims. ISO timestamp strings are preserved as-is.
- Preserve existing component markup and `data-test` selectors wherever a real flow replaces a placeholder; rewrite assertions that encode legacy payloads.
- Final gates from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`.
- Commit only exact `Frontend/` paths. Never `git add -A` at the repo root; leave pre-existing dirty root/backend files and untracked scratch untouched. No push or PR without approval.

## Review Focus

These are the failure modes the spec implies but no single task's happy-path tests cover by default; each has a pinned test in the owning task.

1. A member reference like `12345` or `@AB` reaches an action and is sent to the backend — Task 1 tests rejection of numeric and malformed refs.
2. A managed-chat call silently uses a cached response — Task 2 asserts `cache: "no-store"` on every gateway call.
3. A failed lifecycle mutation optimistically removes a chat from the store — Task 4 tests that state is unchanged on failure.
4. A channel subscriber sees the normal post composer and can attempt a top-level post — Task 5 tests the reply-only composer.
5. `/login?next=https://evil.example` or a protocol-relative `next` redirects off-origin — Task 9 tests rejection and fallback to `/`.

---

### Task 1: Managed-chat domain and contracts

**Files:**

- Create: `Frontend/features/chat/domain/managed-chat.ts`
- Create: `Frontend/features/chat/contract/managed-chat.dto.ts`
- Create: `Frontend/features/chat/contract/managed-chat.inputs.ts`
- Create: `Frontend/features/chat/contract/managed-chat.mapper.ts`
- Modify: `Frontend/features/chat/domain/chat.ts`
- Modify: `Frontend/features/chat/contract/chat.dto.ts`
- Modify: `Frontend/features/chat/contract/chat.mapper.ts`
- Test: `Frontend/tests/chat/managed-contract.test.ts`

**Interfaces:**

- Consumes: `chatIdDtoSchema`, `chatViewDtoSchema`, and `toChat` from `features/chat/contract/`.
- Produces: `Member`, `MemberRole`, `InviteMeta`, `InviteIssue`, `MuteSetting`, `MemberRef`, `ManagedChatViewerRole`; `memberDtoSchema`, `inviteMetaDtoSchema`, `inviteIssueDtoSchema`, `muteSettingDtoSchema`; input schemas and their inferred types; `toMember`, `toInviteMeta`, `toInviteIssue`, `toMuteSetting`; optional `muted`/`muteExpiresAt` on `Chat`.

- [ ] **Step 1: Write the failing contract test**

```ts
// Frontend/tests/chat/managed-contract.test.ts
import {
  addMembersInputSchema,
  createGroupInputSchema,
  memberRefSchema,
  muteInputSchema,
} from "@/features/chat/contract/managed-chat.inputs";
import { chatViewDtoSchema } from "@/features/chat/contract/chat.dto";
import { toChat } from "@/features/chat/contract/chat.mapper";
import { memberDtoSchema } from "@/features/chat/contract/managed-chat.dto";
import { toMember } from "@/features/chat/contract/managed-chat.mapper";

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

describe("managed chat contracts", () => {
  it("accepts UUID and username refs but rejects numeric ids and malformed names", () => {
    expect(memberRefSchema.parse(ID)).toBe(ID);
    expect(memberRefSchema.parse("@Alice_01")).toBe("alice_01");
    expect(memberRefSchema.safeParse("12345").success).toBe(false);
    expect(memberRefSchema.safeParse("@AB").success).toBe(false);
  });

  it("enforces create-group bounds", () => {
    expect(createGroupInputSchema.parse({ title: "Team", members: ["@alice01"] })).toEqual({
      title: "Team",
      members: ["alice01"],
    });
    expect(createGroupInputSchema.safeParse({ title: "", members: [] }).success).toBe(false);
    expect(
      createGroupInputSchema.safeParse({ title: "Team", members: Array(257).fill("@alice01") })
        .success,
    ).toBe(false);
  });

  it("enforces add-member and mute input bounds", () => {
    expect(addMembersInputSchema.safeParse({ chatId: ID, members: [] }).success).toBe(false);
    expect(muteInputSchema.safeParse({ chatId: ID, preset: "8h" }).success).toBe(true);
    expect(muteInputSchema.safeParse({ chatId: ID, preset: "30d" }).success).toBe(false);
  });

  it("maps member DTOs without converting timestamps or inventing values", () => {
    const dto = memberDtoSchema.parse({
      userId: ID,
      username: null,
      displayName: "Alice",
      avatarKey: null,
      role: "admin",
      joinedAt: "2026-11-28T10:00:00.000Z",
    });
    expect(toMember(dto)).toEqual({
      userId: ID,
      username: null,
      displayName: "Alice",
      avatarKey: null,
      role: "admin",
      joinedAt: "2026-11-28T10:00:00.000Z",
    });
  });

  it("preserves optional viewer mute fields on the shared Chat DTO", () => {
    const dto = chatViewDtoSchema.parse({
      id: ID,
      type: "group",
      visibility: "private",
      description: null,
      title: "Team",
      unreadCount: 0,
      muted: true,
      muteExpiresAt: "2026-11-29T10:00:00.000Z",
      participants: [],
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-11-28T10:00:00.000Z",
    });
    expect(toChat(dto)).toMatchObject({
      id: ID,
      muted: true,
      muteExpiresAt: "2026-11-29T10:00:00.000Z",
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd Frontend && npm test -- tests/chat/managed-contract.test.ts --runInBand`
Expected: FAIL because the modules do not exist.

- [ ] **Step 3: Create the domain types**

```ts
// Frontend/features/chat/domain/managed-chat.ts
export type MemberRole = "member" | "admin" | "owner" | "subscriber";
export type ManagedChatViewerRole = "none" | MemberRole;

export type Member = {
  userId: string;
  username: string | null;
  displayName: string;
  avatarKey: string | null;
  role: MemberRole;
  joinedAt: string;
};

export type InviteMeta = { tokenHint: string; createdAt: string; updatedAt: string };
export type InviteIssue = InviteMeta & { token: string; url: string; rotated: boolean };
export type MuteSetting = { chatId: string; muted: boolean; muteExpiresAt: string | null };
export type MemberRef = string;
```

In `Frontend/features/chat/domain/chat.ts`, add these optional fields to `Chat` after `updatedAt`:

```ts
  muted?: boolean;
  muteExpiresAt?: string | null;
```

Optional fields keep existing fixtures valid while the backend `ChatView` supplies both values in production.

- [ ] **Step 4: Create the DTO schemas**

```ts
// Frontend/features/chat/contract/managed-chat.dto.ts
import { z } from "zod";
import { chatIdDtoSchema } from "./chat.dto";

export const memberDtoSchema = z
  .object({
    userId: chatIdDtoSchema,
    username: z.string().nullable(),
    displayName: z.string(),
    avatarKey: z.string().nullable(),
    role: z.enum(["member", "admin", "owner", "subscriber"]),
    joinedAt: z.string(),
  })
  .passthrough();

export const memberListDtoSchema = z.array(memberDtoSchema);

export const inviteMetaDtoSchema = z
  .object({ tokenHint: z.string().length(4), createdAt: z.string(), updatedAt: z.string() })
  .passthrough();

export const inviteIssueDtoSchema = inviteMetaDtoSchema.extend({
  token: z.string().min(1).max(128),
  url: z.string(),
  rotated: z.boolean(),
});

export const muteSettingDtoSchema = z
  .object({ chatId: chatIdDtoSchema, muted: z.boolean(), muteExpiresAt: z.string().nullable() })
  .passthrough();
```

In `Frontend/features/chat/contract/chat.dto.ts`, add these fields to `chatViewDtoSchema` before `participants`:

```ts
    muted: z.boolean().optional(),
    muteExpiresAt: z.string().nullable().optional(),
```

- [ ] **Step 5: Create the input schemas**

```ts
// Frontend/features/chat/contract/managed-chat.inputs.ts
import { z } from "zod";
import { chatIdDtoSchema } from "./chat.dto";

export const memberRefSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^@/, "").toLowerCase())
  .refine(
    (value) => chatIdDtoSchema.safeParse(value).success || /^[a-z][a-z0-9_]{4,31}$/.test(value),
    "Use a UUID or an @username",
  );

export const createGroupInputSchema = z.object({
  title: z.string().trim().min(1).max(128),
  members: z.array(memberRefSchema).max(256).default([]),
});
export const createChannelInputSchema = z.object({
  title: z.string().trim().min(1).max(128),
  description: z.string().trim().max(280).optional(),
});
export const chatIdInputSchema = z.object({ chatId: chatIdDtoSchema });
export const tokenInputSchema = z.object({ token: z.string().trim().min(1).max(128) });
export const visibilityInputSchema = z.object({
  chatId: chatIdDtoSchema,
  visibility: z.enum(["private", "public"]),
});
export const memberSearchInputSchema = z.object({
  chatId: chatIdDtoSchema,
  query: z.string().trim().min(1).max(100),
});
export const addMembersInputSchema = z.object({
  chatId: chatIdDtoSchema,
  members: z.array(memberRefSchema).min(1).max(256),
});
export const memberInputSchema = z.object({
  chatId: chatIdDtoSchema,
  userId: chatIdDtoSchema,
});
export const setRoleInputSchema = memberInputSchema.extend({ promote: z.boolean() });
export const muteInputSchema = z.object({
  chatId: chatIdDtoSchema,
  preset: z.enum(["8h", "7d", "forever"]).nullable(),
});

export type CreateGroupInput = z.infer<typeof createGroupInputSchema>;
export type CreateChannelInput = z.infer<typeof createChannelInputSchema>;
export type AddMembersInput = z.infer<typeof addMembersInputSchema>;
export type MuteInput = z.infer<typeof muteInputSchema>;
```

- [ ] **Step 6: Create the mapper**

```ts
// Frontend/features/chat/contract/managed-chat.mapper.ts
import type { InviteIssue, InviteMeta, Member, MuteSetting } from "../domain/managed-chat";
import type {
  inviteIssueDtoSchema,
  inviteMetaDtoSchema,
  memberDtoSchema,
  muteSettingDtoSchema,
} from "./managed-chat.dto";

export function toMember(dto: ReturnType<typeof memberDtoSchema.parse>): Member {
  return {
    userId: dto.userId,
    username: dto.username,
    displayName: dto.displayName,
    avatarKey: dto.avatarKey,
    role: dto.role,
    joinedAt: dto.joinedAt,
  };
}
export function toInviteMeta(dto: ReturnType<typeof inviteMetaDtoSchema.parse>): InviteMeta {
  return { tokenHint: dto.tokenHint, createdAt: dto.createdAt, updatedAt: dto.updatedAt };
}
export function toInviteIssue(dto: ReturnType<typeof inviteIssueDtoSchema.parse>): InviteIssue {
  return { ...toInviteMeta(dto), token: dto.token, url: dto.url, rotated: dto.rotated };
}
export function toMuteSetting(dto: ReturnType<typeof muteSettingDtoSchema.parse>): MuteSetting {
  return { chatId: dto.chatId, muted: dto.muted, muteExpiresAt: dto.muteExpiresAt };
}
```

In `Frontend/features/chat/contract/chat.mapper.ts`, extend the object returned by `toChat` with:

```ts
    ...(dto.muted !== undefined ? { muted: dto.muted } : {}),
    ...(dto.muteExpiresAt !== undefined ? { muteExpiresAt: dto.muteExpiresAt } : {}),
```

Do not default missing values; the backend always sends them and legacy fixtures may omit them.

- [ ] **Step 7: Run the test to verify it passes**

Run: `cd Frontend && npm test -- tests/chat/managed-contract.test.ts --runInBand`
Expected: PASS (5 tests).

- [ ] **Step 8: Commit**

```bash
git add Frontend/features/chat/domain/managed-chat.ts Frontend/features/chat/domain/chat.ts Frontend/features/chat/contract/managed-chat.dto.ts Frontend/features/chat/contract/managed-chat.inputs.ts Frontend/features/chat/contract/managed-chat.mapper.ts Frontend/features/chat/contract/chat.dto.ts Frontend/features/chat/contract/chat.mapper.ts Frontend/tests/chat/managed-contract.test.ts
git commit -m "feat(chat): add managed chat contracts and domain"
```

---

### Task 2: Managed-chat server gateway

**Files:**

- Create: `Frontend/features/chat/server/managed-chats.ts`
- Test: `Frontend/tests/chat/managed-server.test.ts`

**Interfaces:**

- Consumes: schemas from Task 1; `chatViewDtoSchema` and `toChat` from `features/chat/contract/`; `backendFetch` from `shared/server/http`; `requireAccessToken` from `shared/server/auth`.
- Produces: `postCreateGroup`, `postCreateChannel`, `postSubscribe`, `patchVisibility`, `getInvite`, `postIssueInvite`, `deleteInvite`, `postJoinInvite`, `getMembers`, `searchMembers`, `postAddMembers`, `deleteMember`, `postPromoteAdmin`, `deleteAdmin`, `postLeave`, `deleteManagedChat`, `patchMute`. All return domain types from Task 1 or `Chat`.

- [ ] **Step 1: Write the failing gateway test**

```ts
// Frontend/tests/chat/managed-server.test.ts
import {
  deleteManagedChat,
  getInvite,
  getMembers,
  patchMute,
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
} from "@/features/chat/server/managed-chats";
import { backendFetch } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({ backendFetch: jest.fn() }));
jest.mock("@/shared/server/auth", () => ({ requireAccessToken: jest.fn(() => "access") }));

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const USER = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const chatDto = {
  id: ID,
  type: "group",
  visibility: "private",
  description: null,
  title: "Team",
  unreadCount: 0,
  participants: [],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:00:00.000Z",
};
const memberDto = {
  userId: USER,
  username: "alice01",
  displayName: "Alice",
  avatarKey: null,
  role: "admin",
  joinedAt: "2026-11-28T10:00:00.000Z",
};
const inviteDto = {
  tokenHint: "abcd",
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:00:00.000Z",
};

function expectCall(path: string, method?: string, body?: unknown) {
  expect(backendFetch).toHaveBeenCalledWith(path, {
    cache: "no-store",
    token: "access",
    ...(method ? { method } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("managed chat gateway", () => {
  beforeEach(() => jest.clearAllMocks());

  it("creates a group with refs and no-store", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(chatDto);
    const chat = await postCreateGroup({ title: "Team", members: ["alice01"] });
    expect(chat.id).toBe(ID);
    expectCall("/api/chats/group", "POST", { title: "Team", members: ["alice01"] });
  });

  it("creates a channel and subscribes", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(chatDto);
    await postCreateChannel({ title: "News", description: "Updates" });
    expectCall("/api/chats/channel", "POST", { title: "News", description: "Updates" });
    await postSubscribe(ID);
    expectCall(`/api/chats/${ID}/subscribe`, "POST");
  });

  it("reads and rotates invites", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce(inviteDto);
    await getInvite(ID);
    expectCall(`/api/chats/${ID}/invite`);
    (backendFetch as jest.Mock).mockResolvedValueOnce({
      ...inviteDto,
      token: "tok",
      url: "https://app/invite/tok",
      rotated: true,
    });
    await postIssueInvite(ID);
    expectCall(`/api/chats/${ID}/invite`, "POST");
  });

  it("joins by token and lists/searches members", async () => {
    (backendFetch as jest.Mock).mockResolvedValueOnce(chatDto);
    await postJoinInvite("tok");
    expectCall("/api/chats/invite/tok/join", "POST");
    (backendFetch as jest.Mock).mockResolvedValueOnce([memberDto]);
    await getMembers(ID);
    expectCall(`/api/chats/${ID}/members`);
    (backendFetch as jest.Mock).mockResolvedValueOnce([memberDto]);
    await searchMembers(ID, "alice");
    expectCall(`/api/chats/${ID}/members/search?q=alice&limit=30`);
  });

  it("writes membership, visibility, mute, leave and delete calls", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(chatDto);
    await patchVisibility(ID, "public");
    expectCall(`/api/chats/${ID}/visibility`, "PATCH", { visibility: "public" });
    await postAddMembers(ID, ["alice01"]);
    expectCall(`/api/chats/${ID}/members`, "POST", { members: ["alice01"] });
    (backendFetch as jest.Mock).mockResolvedValueOnce(memberDto);
    await postPromoteAdmin(ID, USER);
    expectCall(`/api/chats/${ID}/members/${USER}/admin`, "POST");
    (backendFetch as jest.Mock).mockResolvedValueOnce(null);
    await deleteManagedChat(ID);
    expectCall(`/api/chats/${ID}`, "DELETE");
    await postLeave(ID);
    expectCall(`/api/chats/${ID}/leave`, "POST");
    await patchMute(ID, "8h");
    expectCall(`/api/chats/${ID}/mute`, "PATCH", { preset: "8h" });
  });

  it("rejects malformed member payloads with a contract error", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([{ ...memberDto, role: "superuser" }]);
    await expect(getMembers(ID)).rejects.toMatchObject({ code: "CONTRACT_ERROR" });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd Frontend && npm test -- tests/chat/managed-server.test.ts --runInBand`
Expected: FAIL because the gateway module does not exist.

- [ ] **Step 3: Implement the gateway**

```ts
// Frontend/features/chat/server/managed-chats.ts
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
} from "../contract/managed-chat.dto";
import {
  toInviteIssue,
  toInviteMeta,
  toMember,
  toMuteSetting,
} from "../contract/managed-chat.mapper";
import type {
  CreateChannelInput,
  CreateGroupInput,
  MuteInput,
} from "../contract/managed-chat.inputs";
import type { InviteIssue, InviteMeta, Member, MuteSetting } from "../domain/managed-chat";
import type { Chat as ChatView } from "../domain/chat";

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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd Frontend && npm test -- tests/chat/managed-server.test.ts --runInBand`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/server/managed-chats.ts Frontend/tests/chat/managed-server.test.ts
git commit -m "feat(chat): add managed chat gateway"
```

---

### Task 3: Managed-chat server actions

**Files:**

- Create: `Frontend/features/chat/actions/managed-chats.ts`
- Test: `Frontend/tests/chat/managed-actions.test.ts`

**Interfaces:**

- Consumes: all gateway functions from Task 2 and input schemas from Task 1; `toActionError` from `shared/lib/action-result`.
- Produces: `createGroupAction`, `createChannelAction`, `subscribeChannelAction`, `setVisibilityAction`, `getInviteAction`, `issueInviteAction`, `revokeInviteAction`, `joinByInviteAction`, `listMembersAction`, `searchMembersAction`, `addMembersAction`, `removeMemberAction`, `setMemberRoleAction`, `leaveChatAction`, `deleteChatAction`, `setChatMuteAction`. Each returns `Promise<ActionResult<T>>`.

- [ ] **Step 1: Write the failing action test**

```ts
// Frontend/tests/chat/managed-actions.test.ts
import {
  createGroupAction,
  joinByInviteAction,
  setChatMuteAction,
} from "@/features/chat/actions/managed-chats";
import { postCreateGroup, postJoinInvite, patchMute } from "@/features/chat/server/managed-chats";
import { AppError } from "@/shared/lib/errors";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/features/chat/server/managed-chats", () => ({
  postCreateGroup: jest.fn(),
  postJoinInvite: jest.fn(),
  patchMute: jest.fn(),
}));

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const chat = { id: ID, type: "group" as const };

describe("managed chat actions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("validates create-group input and returns the domain chat", async () => {
    (postCreateGroup as jest.Mock).mockResolvedValue(chat);
    const result = await createGroupAction({ title: "Team", members: ["@alice01"] });
    expect(result).toEqual({ ok: true, data: chat });
    expect(postCreateGroup).toHaveBeenCalledWith({ title: "Team", members: ["alice01"] });
  });

  it("returns VALIDATION for numeric member refs without calling the gateway", async () => {
    const result = await createGroupAction({ title: "Team", members: ["12345"] });
    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(postCreateGroup).not.toHaveBeenCalled();
  });

  it("maps unauthorized invite failures without token details", async () => {
    (postJoinInvite as jest.Mock).mockRejectedValue(
      new AppError("UNAUTHORIZED", "Login required", 401),
    );
    const result = await joinByInviteAction({ token: "tok" });
    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("UNAUTHORIZED");
      expect(JSON.stringify(result)).not.toContain("token");
    }
  });

  it("accepts null mute presets", async () => {
    (patchMute as jest.Mock).mockResolvedValue({ chatId: ID, muted: false, muteExpiresAt: null });
    const result = await setChatMuteAction({ chatId: ID, preset: null });
    expect(result.ok).toBe(true);
    expect(patchMute).toHaveBeenCalledWith(ID, null);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd Frontend && npm test -- tests/chat/managed-actions.test.ts --runInBand`
Expected: FAIL because the action module does not exist.

- [ ] **Step 3: Implement the actions**

```ts
// Frontend/features/chat/actions/managed-chats.ts
"use server";

import { ZodError } from "zod";

import { toActionError, type ActionError, type ActionResult } from "@/shared/lib/action-result";

import type { Chat } from "../domain/chat";
import type { InviteIssue, InviteMeta, Member, MuteSetting } from "../domain/managed-chat";
import {
  addMembersInputSchema,
  chatIdInputSchema,
  createChannelInputSchema,
  createGroupInputSchema,
  memberInputSchema,
  memberSearchInputSchema,
  muteInputSchema,
  setRoleInputSchema,
  tokenInputSchema,
  visibilityInputSchema,
} from "../contract/managed-chat.inputs";
import {
  deleteAdmin,
  deleteInvite,
  deleteManagedChat,
  deleteMember,
  getInvite,
  getMembers,
  patchMute,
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd Frontend && npm test -- tests/chat/managed-actions.test.ts --runInBand`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/actions/managed-chats.ts Frontend/tests/chat/managed-actions.test.ts
git commit -m "feat(chat): add managed chat server actions"
```

---

### Task 4: Store cleanup and managed-chat hooks

**Files:**

- Modify: `Frontend/features/chat/client/chat-store.ts`
- Create: `Frontend/features/chat/client/managed-chats.ts`
- Modify: `Frontend/features/chat/index.ts`
- Test: `Frontend/tests/chat/managed-hooks.test.tsx`

**Interfaces:**

- Consumes: every action from Task 3; `useChatStore`; `isUnauthorizedResult`/`handleChatUnauthorized` from `client/session-expiry`.
- Produces: `useChatStore().removeChat(chatId)`; `useManagedChats(chatId?: string)` returning `{ members, invite, pending, refreshMembers, refreshInvite, createGroup, createChannel, subscribeChannel, setVisibility, issueInvite, revokeInvite, joinByInvite, addMembers, removeMember, setMemberRole, leaveChat, deleteChat, setMute, searchMemberRefs }`. All async methods return `ActionResult<T>`, route `UNAUTHORIZED` through the existing session-expiry path, and `pending` is true while any managed action is in flight. `removeChat` also clears a matching `previousChatRoom`. `useManagedChats` is exported from `features/chat/index.ts`.

- [ ] **Step 1: Write the failing hook test**

```tsx
// Frontend/tests/chat/managed-hooks.test.tsx
import { act, renderHook } from "@testing-library/react";
import { useManagedChats } from "@/features/chat/client/managed-chats";
import { useChatStore } from "@/features/chat/client/chat-store";
import {
  createGroupAction,
  deleteChatAction,
  listMembersAction,
} from "@/features/chat/actions/managed-chats";

jest.mock("@/features/chat/client/session-expiry", () => ({
  isUnauthorizedResult: jest.fn(() => false),
  handleChatUnauthorized: jest.fn(),
}));
jest.mock("@/features/chat/actions/managed-chats", () => ({
  createGroupAction: jest.fn(),
  deleteChatAction: jest.fn(),
  listMembersAction: jest.fn(),
  subscribeChannelAction: jest.fn(),
  setVisibilityAction: jest.fn(),
  getInviteAction: jest.fn(),
  issueInviteAction: jest.fn(),
  revokeInviteAction: jest.fn(),
  joinByInviteAction: jest.fn(),
  searchMembersAction: jest.fn(),
  addMembersAction: jest.fn(),
  removeMemberAction: jest.fn(),
  setMemberRoleAction: jest.fn(),
  leaveChatAction: jest.fn(),
  setChatMuteAction: jest.fn(),
}));

const ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const chat = { id: ID, type: "group" as const, title: "Team" };

describe("useManagedChats", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useChatStore.setState({ chats: [], selectedChatRoom: null, messagesByChat: {} });
  });

  it("adds and selects a newly created chat", async () => {
    (createGroupAction as jest.Mock).mockResolvedValue({ ok: true, data: chat });
    const { result } = renderHook(() => useManagedChats());
    await act(async () => {
      await result.current.createGroup({ title: "Team", members: [] });
    });
    expect(useChatStore.getState().chats).toEqual([chat]);
    expect(useChatStore.getState().selectedChatRoom).toEqual(chat);
  });

  it("leaves store state unchanged when a mutation fails", async () => {
    (createGroupAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "FORBIDDEN", message: "No" },
    });
    const { result } = renderHook(() => useManagedChats());
    await act(async () => {
      await result.current.createGroup({ title: "Team", members: [] });
    });
    expect(useChatStore.getState().chats).toEqual([]);
    expect(useChatStore.getState().selectedChatRoom).toBeNull();
  });

  it("removes the chat and its cached data on delete", async () => {
    useChatStore.setState({
      chats: [chat as never],
      selectedChatRoom: chat as never,
      messagesByChat: { [ID]: [] },
      cursorByChat: { [ID]: null },
      watermarkByChat: { [ID]: { chatId: ID, lastReadMessageId: null, lastReadAt: null } },
      previousChatRoom: chat as never,
    });
    (deleteChatAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    const { result } = renderHook(() => useManagedChats());
    await act(async () => {
      await result.current.deleteChat(ID);
    });
    const state = useChatStore.getState();
    expect(state.chats).toEqual([]);
    expect(state.selectedChatRoom).toBeNull();
    expect(state.previousChatRoom).toBeNull();
    expect(state.messagesByChat[ID]).toBeUndefined();
    expect(state.cursorByChat[ID]).toBeUndefined();
    expect(state.watermarkByChat[ID]).toBeUndefined();
  });

  it("loads members for a selected chat", async () => {
    (listMembersAction as jest.Mock).mockResolvedValue({ ok: true, data: [] });
    const { result } = renderHook(() => useManagedChats(ID));
    await act(async () => {
      await result.current.refreshMembers();
    });
    expect(listMembersAction).toHaveBeenCalledWith({ chatId: ID });
    expect(result.current.members).toEqual([]);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd Frontend && npm test -- tests/chat/managed-hooks.test.tsx --runInBand`
Expected: FAIL because `useManagedChats` and `removeChat` do not exist.

- [ ] **Step 3: Add `removeChat` to the store**

In `Frontend/features/chat/client/chat-store.ts`, add to the `ChatStore` type:

```ts
  removeChat: (chatId: string) => void;
```

and add this implementation after `setSelectedChat`:

```ts
  removeChat: (chatId) =>
    set((state) => {
      const messagesByChat = { ...state.messagesByChat };
      const cursorByChat = { ...state.cursorByChat };
      const watermarkByChat = { ...state.watermarkByChat };
      delete messagesByChat[chatId];
      delete cursorByChat[chatId];
      delete watermarkByChat[chatId];
      return {
        chats: state.chats.filter((chat) => chat.id !== chatId),
        selectedChatRoom: state.selectedChatRoom?.id === chatId ? null : state.selectedChatRoom,
        previousChatRoom: state.previousChatRoom?.id === chatId ? null : state.previousChatRoom,
        messagesByChat,
        cursorByChat,
        watermarkByChat,
      };
    }),
```

- [ ] **Step 4: Create the hook**

```ts
// Frontend/features/chat/client/managed-chats.ts
"use client";

import { useCallback, useEffect, useState } from "react";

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

  const run = useCallback(
    async <T>(work: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> => {
      setPending(true);
      try {
        const result = await work();
        if (isUnauthorizedResult(result)) void handleChatUnauthorized();
        return result;
      } finally {
        setPending(false);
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
    searchMemberRefs,
  };
}
```

The session-expiry mock shown in Step 1 is required before importing the hook; do not remove it. `pending` is returned by the hook, so it does not need to be added to that mock.

Add this assertion to the create-group test to cover the pending flag after the action settles:

```ts
expect(result.current.pending).toBe(false);
```

In `Frontend/features/chat/index.ts`, add:

```ts
export { useManagedChats } from "./client/managed-chats";
export type {
  InviteIssue,
  InviteMeta,
  Member,
  MemberRole,
  MuteSetting,
} from "./domain/managed-chat";
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd Frontend && npm test -- tests/chat/managed-hooks.test.tsx --runInBand`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/chat/client/chat-store.ts Frontend/features/chat/client/managed-chats.ts Frontend/features/chat/index.ts Frontend/tests/chat/managed-hooks.test.tsx
git commit -m "feat(chat): add managed chat store cleanup and hooks"
```

---

### Task 5: Managed chat rooms and role-aware composer

**Files:**

- Create: `Frontend/components/Chats/ManagedChatRoom.tsx`
- Create: `Frontend/components/Chats/ManagedComposer.tsx`
- Modify: `Frontend/components/Chats/ChatRoom.tsx:18-29`
- Modify: `Frontend/components/Groups/GroupChats/GroupChats.tsx`
- Modify: `Frontend/components/Channels/ChannelChats/ChannelChats.tsx`
- Modify: `Frontend/components/Chats/InfoChatBar.tsx:9-10,105-107`
- Test: `Frontend/tests/components/Chats/ManagedChatRoom.test.tsx`
- Test: `Frontend/tests/chat/legacy-removal.test.tsx` (rewrite)

**Interfaces:**

- Consumes: `useChatStore`, `useSession`, `useManagedChats`, `sendMessageAction`, `chatIdDtoSchema`, `ChatLayout`, `UploadingAlert`, `InfoChatBar`, `InputMessage`.
- Produces: `ManagedChatRoom` (default export), `ManagedComposer` (default export), and group/channel dropdowns rendered as `InfoChatBar` children with `{ chatId, role }` props. Channel subscribers get a reply-only form that submits `{ chatId, body, replyToMessageId }` through `sendMessageAction`; role `none` shows a permission-loading state instead of a composer.

- [ ] **Step 1: Write the failing component test**

```tsx
// Frontend/tests/components/Chats/ManagedChatRoom.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ManagedComposer from "@/components/Chats/ManagedComposer";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";

jest.mock("@/components/Chats/InputMessage/InputMessage", () => ({
  __esModule: true,
  default: ({ placeHolder }: { placeHolder: string }) => <input placeholder={placeHolder} />,
}));
jest.mock("@/features/chat", () => {
  const sendMessageAction = jest.fn();
  return {
    __mockSendMessageAction: sendMessageAction,
    useChatStore: (selector: (state: unknown) => unknown) =>
      selector({ selectedChatRoom: null, messagesByChat: {} }),
    useManagedChats: () => ({ members: [] }),
    sendMessageAction,
  };
});
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer" }) }));

const { __mockSendMessageAction: mockSendMessageAction } = jest.requireMock("@/features/chat");

describe("ManagedComposer", () => {
  beforeEach(() => mockSendMessageAction.mockResolvedValue({ ok: true, data: {} }));

  it("sends replies with a parent message id for channel subscribers", async () => {
    const user = userEvent.setup();
    render(<ManagedComposer chatId={CHAT_ID} chatType="channel" viewerRole="subscriber" />);
    expect(screen.getByText("Reply only")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Message")).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Reply to message ID"), MESSAGE_ID);
    await user.type(screen.getByPlaceholderText("Reply"), "Thanks");
    await user.click(screen.getByRole("button", { name: "Reply" }));
    expect(mockSendMessageAction).toHaveBeenCalledWith({
      chatId: CHAT_ID,
      body: "Thanks",
      replyToMessageId: MESSAGE_ID,
    });
  });

  it("renders the normal composer for group members", () => {
    render(<ManagedComposer chatId={CHAT_ID} chatType="group" viewerRole="member" />);
    expect(screen.getByPlaceholderText("Message")).toBeInTheDocument();
    expect(screen.queryByText("Reply only")).not.toBeInTheDocument();
  });

  it("waits for the viewer role before showing a composer", () => {
    render(<ManagedComposer chatId={CHAT_ID} chatType="channel" viewerRole="none" />);
    expect(screen.getByText("Checking permissions...")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Message")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd Frontend && npm test -- tests/components/Chats/ManagedChatRoom.test.tsx --runInBand`
Expected: FAIL because `ManagedComposer` does not exist.

- [ ] **Step 3: Create the composer**

```tsx
// Frontend/components/Chats/ManagedComposer.tsx
"use client";

import { useState } from "react";

import InputMessage from "@/components/Chats/InputMessage/InputMessage";
import { sendMessageAction } from "@/features/chat";
import { chatIdDtoSchema } from "@/features/chat/contract/chat.dto";
import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";

type Props = {
  chatId: string;
  chatType: "group" | "channel";
  viewerRole: ManagedChatViewerRole;
};

export default function ManagedComposer({ chatId, chatType, viewerRole }: Props) {
  const [replyToMessageId, setReplyToMessageId] = useState("");
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (viewerRole === "none") {
    return <div data-test="managed-compose-loading">Checking permissions...</div>;
  }

  if (chatType === "channel" && viewerRole === "subscriber") {
    const onSubmit = async (event: React.FormEvent) => {
      event.preventDefault();
      if (!chatIdDtoSchema.safeParse(replyToMessageId).success) {
        setError("Enter a valid message ID");
        return;
      }
      if (!body.trim()) {
        setError("Enter a reply");
        return;
      }
      const result = await sendMessageAction({
        chatId,
        body: body.trim(),
        replyToMessageId,
      });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setBody("");
      setError(null);
    };

    return (
      <form
        data-test="channel-reply-only"
        onSubmit={onSubmit}
        className="absolute bottom-5 flex gap-2"
      >
        <input
          aria-label="Reply to message ID"
          placeholder="Reply to message ID"
          value={replyToMessageId}
          onChange={(event) => setReplyToMessageId(event.target.value)}
        />
        <input
          aria-label="Reply"
          placeholder="Reply"
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
        <button type="submit">Reply</button>
        {error && <p data-test="channel-reply-error">{error}</p>}
      </form>
    );
  }

  return <InputMessage placeHolder="Message" />;
}
```

- [ ] **Step 4: Create the room**

```tsx
// Frontend/components/Chats/ManagedChatRoom.tsx
"use client";

import ChatLayout from "@/components/Chats/ChatLayout";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import InfoChatBar from "@/components/Chats/InfoChatBar";
import ChannelDropDownMenu from "@/components/Channels/ChannelDropDownMenu";
import GroupDropDownMenu from "@/components/Groups/GroupDropDownMenu";
import { displayNameFor, useChatStore, useManagedChats, type Chat } from "@/features/chat";
import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";
import { useSession } from "@/shared/client/session";
import ManagedComposer from "./ManagedComposer";

export default function ManagedChatRoom({ chatType }: { chatType: "group" | "channel" }) {
  const chat = useChatStore((state) => state.selectedChatRoom) as Chat | null;
  const session = useSession();
  const { members } = useManagedChats(chat?.id);
  if (!chat) return <div>Loading...</div>;

  const viewerRole: ManagedChatViewerRole =
    members.find((member) => member.userId === session?.id)?.role ?? "none";

  return (
    <div>
      <InfoChatBar name={displayNameFor(chat, session?.id ?? "")} chatType={chatType}>
        {chatType === "group" ? (
          <GroupDropDownMenu chatId={chat.id} role={viewerRole} />
        ) : (
          <ChannelDropDownMenu chatId={chat.id} role={viewerRole} />
        )}
      </InfoChatBar>
      <UploadingAlert />
      <ChatLayout />
      <ManagedComposer chatId={chat.id} chatType={chatType} viewerRole={viewerRole} />
    </div>
  );
}
```

- [ ] **Step 5: Replace the placeholder views**

For `Frontend/components/Chats/ChatRoom.tsx`, keep the existing direct-chat line 24 and replace only lines 25-29 (the unavailable placeholder) with:

```tsx
{
  selected?.type === "group" && <ManagedChatRoom chatType="group" />;
}
{
  selected?.type === "channel" && <ManagedChatRoom chatType="channel" />;
}
```

and add `import ManagedChatRoom from "./ManagedChatRoom";`.

Replace the whole body of `Frontend/components/Groups/GroupChats/GroupChats.tsx` with:

```tsx
"use client";

import ManagedChatRoom from "@/components/Chats/ManagedChatRoom";

export default function GroupChats() {
  return <ManagedChatRoom chatType="group" />;
}
```

Replace the whole body of `Frontend/components/Channels/ChannelChats/ChannelChats.tsx` with:

```tsx
"use client";

import ManagedChatRoom from "@/components/Chats/ManagedChatRoom";

export default function ChannelChats() {
  return <ManagedChatRoom chatType="channel" />;
}
```

In `Frontend/components/Chats/InfoChatBar.tsx`, delete lines 9-10 and 105-106 (commented dropdown imports/statics); `InfoChatBar.PersonalDrop` stays unchanged. Dropdowns now arrive through `children`.

- [ ] **Step 6: Rewrite the legacy-removal test**

In `Frontend/tests/chat/legacy-removal.test.tsx`, replace the two placeholder assertions with assertions that selecting a group/chat renders `ManagedChatRoom` (mock `@/components/Chats/ManagedChatRoom` and assert it is called with `chatType="group"` and `chatType="channel"`), and keep the existing assertions that legacy services are not imported by `features/chat`.

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cd Frontend && npm test -- tests/components/Chats/ManagedChatRoom.test.tsx tests/chat/legacy-removal.test.tsx --runInBand`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add Frontend/components/Chats/ManagedChatRoom.tsx Frontend/components/Chats/ManagedComposer.tsx Frontend/components/Chats/ChatRoom.tsx Frontend/components/Groups/GroupChats/GroupChats.tsx Frontend/components/Channels/ChannelChats/ChannelChats.tsx Frontend/components/Chats/InfoChatBar.tsx Frontend/tests/components/Chats/ManagedChatRoom.test.tsx Frontend/tests/chat/legacy-removal.test.tsx
git commit -m "feat(chat): render real managed chat rooms"
```

---

### Task 6: Create dialogs on the real backend

**Files:**

- Modify: `Frontend/components/Groups/GroupDialog.tsx`
- Modify: `Frontend/components/Channels/ChannelDialog.tsx`
- Test: `Frontend/tests/components/Groups/GroupDialog.test.tsx` (rewrite mocks/assertions)
- Test: `Frontend/tests/components/Channels/ChannelDialog.test.tsx` (rewrite mocks/assertions)

**Interfaces:**

- Consumes: `useManagedChats().createGroup` and `.createChannel` from Task 4.
- Produces: creation dialogs that call `{ title, members }` / `{ title, description }` and close on success.

- [ ] **Step 1: Rewrite the dialog tests**

Replace the entire contents of `Frontend/tests/components/Groups/GroupDialog.test.tsx` and `Frontend/tests/components/Channels/ChannelDialog.test.tsx`. Keep their existing UI mocks for `dialog`, `button`, `input`, `label`, `radio-group`, and `checkbox`, but delete every import, mock, and assertion involving `useUsers`, `createGroup`, `createChannel`, legacy numeric ids, `privacy`, `canAddComments`, or `admins`. Add this mock to each file after the imports (both names may be declared in each file); defining the mocks inside the factory avoids Jest hoisting errors:

```ts
jest.mock("@/features/chat", () => {
  const createGroup = jest.fn();
  const createChannel = jest.fn();
  return {
    __mockCreateGroup: createGroup,
    __mockCreateChannel: createChannel,
    useManagedChats: () => ({ createGroup, createChannel }),
  };
});

const { __mockCreateGroup: mockCreateGroup, __mockCreateChannel: mockCreateChannel } =
  jest.requireMock("@/features/chat");
```

Keep only these cases in `GroupDialog.test.tsx`:

```ts
it("renders the trigger", () => {
  render(<GroupDialog />);
  expect(screen.getByText("New Group")).toBeInTheDocument();
});

it("validates the name", async () => {
  render(<GroupDialog />);
  await user.click(screen.getByText("New Group"));
  await user.click(screen.getByRole("button", { name: "Create Group" }));
  expect(screen.getByText("Group name must be at least 3 characters")).toBeInTheDocument();
});

it("creates a group with normalized member refs", async () => {
  mockCreateGroup.mockResolvedValueOnce({ ok: true, data: { id: CHAT_ID } });
  render(<GroupDialog />);
  await user.click(screen.getByText("New Group"));
  await user.type(screen.getByLabelText("Group Name"), "Test Group");
  await user.type(screen.getByLabelText("Members (optional)"), "@alice01");
  await user.click(screen.getByRole("button", { name: "Create Group" }));
  expect(mockCreateGroup).toHaveBeenCalledWith({
    title: "Test Group",
    members: ["alice01"],
  });
});

it("shows the action error", async () => {
  mockCreateGroup.mockResolvedValueOnce({
    ok: false,
    error: { code: "FORBIDDEN", message: "Error creating group" },
  });
  render(<GroupDialog />);
  await user.click(screen.getByText("New Group"));
  await user.type(screen.getByLabelText("Group Name"), "Test Group");
  await user.click(screen.getByRole("button", { name: "Create Group" }));
  expect(await screen.findByTestId("root-error")).toHaveTextContent("Error creating group");
});
```

Keep only these cases in `ChannelDialog.test.tsx`:

```ts
it("renders the trigger", () => {
  render(<ChannelDialog />);
  expect(screen.getByRole("button", { name: "New Channel" })).toBeInTheDocument();
});

it("validates the name", async () => {
  render(<ChannelDialog />);
  await user.click(screen.getByText("New Channel"));
  await user.click(screen.getByTestId("channel-createButton"));
  expect(
    await screen.findByText("Channel name must be at least 3 characters"),
  ).toBeInTheDocument();
});

it("creates a channel with its description", async () => {
  mockCreateChannel.mockResolvedValueOnce({ ok: true, data: { id: CHAT_ID } });
  render(<ChannelDialog />);
  await user.click(screen.getByText("New Channel"));
  await user.type(screen.getByLabelText("Channel Name"), "Test Channel");
  await user.type(screen.getByLabelText("Description (optional)"), "Updates");
  await user.click(screen.getByRole("button", { name: "Create Channel" }));
  expect(mockCreateChannel).toHaveBeenCalledWith({
    title: "Test Channel",
    description: "Updates",
  });
});

it("shows the action error", async () => {
  mockCreateChannel.mockResolvedValueOnce({
    ok: false,
    error: { code: "FORBIDDEN", message: "Failed to create channel" },
  });
  render(<ChannelDialog />);
  await user.click(screen.getByText("New Channel"));
  await user.type(screen.getByLabelText("Channel Name"), "Test Channel");
  await user.click(screen.getByRole("button", { name: "Create Channel" }));
  expect(await screen.findByTestId("root-error")).toHaveTextContent("Failed to create channel");
});
```

Use `const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";` in both files. Assertions are deliberately limited to the new backend contract; no legacy fixture shape survives.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd Frontend && npm test -- tests/components/Groups/GroupDialog.test.tsx tests/components/Channels/ChannelDialog.test.tsx --runInBand`
Expected: FAIL because the dialogs still call legacy services.

- [ ] **Step 3: Rewrite the group dialog form**

In `Frontend/components/Groups/GroupDialog.tsx`, remove imports of `useUsers`, `createGroup`, `failResponse`, and `genericResponse`; import `useManagedChats` from `@/features/chat`. Replace the schema and submit handler with:

```ts
const groupSchema = z.object({
  name: z.string().min(3, { message: "Group name must be at least 3 characters" }).max(128),
  members: z
    .string()
    .trim()
    .transform((value) => value.replace(/^@/, "").toLowerCase())
    .refine(
      (value) => value.length === 0 || /^[a-z][a-z0-9_]{4,31}$/.test(value),
      "Use an @username",
    ),
});

const { createGroup } = useManagedChats();

const onSubmit = async (data: z.infer<typeof groupSchema>) => {
  const result = await createGroup({
    title: data.name,
    members: data.members ? [data.members] : [],
  });
  if (result.ok) {
    reset();
    setIsOpen(false);
  } else {
    setRootError(result.error.message);
  }
};
```

Keep `data-test="group-name"`, `group-privacy-public/private`, `group-cancelButton`, and `group-createButton` in the markup; remove the `canAddComments`, `groupSize`, and user-checkbox blocks (the backend has no equivalent fields). Add one text input registered as `members`, with `<Label htmlFor="members">Members (optional)</Label>` and `data-test="group-members"`. Give the name input `id="name"` so `getByLabelText("Group Name")` resolves. Map `privacy` to a no-op display: keep the radio group but include a comment `// Visibility is set after creation in GroupSettings; backend create has no visibility field.`

- [ ] **Step 4: Rewrite the channel dialog form**

In `Frontend/components/Channels/ChannelDialog.tsx`, remove `useUsers`, `createChannel`, `failResponse`, `genericResponse`, and `ChannelData` imports; import `useManagedChats`. Replace the schema and submit handler with:

```ts
const channelSchema = z.object({
  name: z.string().min(3, { message: "Channel name must be at least 3 characters" }).max(128),
  description: z.string().max(280).optional(),
});

const { createChannel } = useManagedChats();

const onSubmit = async (data: z.infer<typeof channelSchema>) => {
  const result = await createChannel({
    title: data.name,
    description: data.description || undefined,
  });
  if (result.ok) {
    reset();
    setIsOpen(false);
  } else {
    setErrorRoot(result.error.message);
  }
};
```

Keep `data-test="channel-name"` and the privacy radio markup; remove user checkboxes, the comments checkbox, and `console.log`. Add a description input registered as `description`, with `<Label htmlFor="description">Description (optional)</Label>` and `data-test="channel-description"`. Give the name input `id="name"` so `getByLabelText("Channel Name")` resolves. Keep `data-testid="root-error"` for action errors.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd Frontend && npm test -- tests/components/Groups/GroupDialog.test.tsx tests/components/Channels/ChannelDialog.test.tsx --runInBand`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/components/Groups/GroupDialog.tsx Frontend/components/Channels/ChannelDialog.tsx Frontend/tests/components/Groups/GroupDialog.test.tsx Frontend/tests/components/Channels/ChannelDialog.test.tsx
git commit -m "feat(chat): wire creation dialogs to managed chat actions"
```

---

### Task 7: Visibility, mute, and settings dialogs

**Files:**

- Modify: `Frontend/components/Groups/GroupSettings.tsx`
- Modify: `Frontend/components/Channels/ChannelSettings.tsx`
- Modify: `Frontend/components/Groups/MuteNotification.tsx`
- Test: `Frontend/tests/components/Groups/GroupSettings.test.tsx` (rewrite mocks)
- Test: `Frontend/tests/components/Channels/ChannelSettings.test.tsx` (rewrite mocks)
- Test: `Frontend/tests/components/Groups/MuteNotification.test.tsx` (rewrite mocks)

**Interfaces:**

- Consumes: `useManagedChats().setVisibility` and `.setMute`; `Chat.visibility` and `Chat.muted` from the shared store.
- Produces: settings dialogs that save visibility via `PATCH /:chatId/visibility` and mute presets via `PATCH /:chatId/mute`.

- [ ] **Step 1: Rewrite the settings tests**

Replace the entire contents of `Frontend/tests/components/Groups/GroupSettings.test.tsx`, `Frontend/tests/components/Channels/ChannelSettings.test.tsx`, and `Frontend/tests/components/Groups/MuteNotification.test.tsx`. Keep only the existing UI mocks for `dialog`, `radio-group`, `button`, and `label`; delete the `react-hook-form` mock and every import/mock/assertion involving `updateGroupSettings`, `updateChannelSettings`, `muteNotification`, `convertToBase64`, `groupId`, `groupSize`, `name`, or `imageURL`. Add after the imports:

```ts
const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
  const setVisibility = jest.fn();
  const setMute = jest.fn();
  return {
    __mockSetVisibility: setVisibility,
    __mockSetMute: setMute,
    useManagedChats: () => ({ setVisibility, setMute }),
  };
});

const { __mockSetVisibility: mockSetVisibility, __mockSetMute: mockSetMute } =
  jest.requireMock("@/features/chat");
```

`GroupSettings.test.tsx` and `ChannelSettings.test.tsx` each keep only:

```ts
it("renders the settings dialog", () => {
  render(<SettingsComponent chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);
  expect(screen.getByRole("button", { name: /Settings/i })).toBeInTheDocument();
});

it("saves visibility through the managed chat hook", async () => {
  mockSetVisibility.mockResolvedValueOnce({ ok: true, data: null });
  const onClose = jest.fn();
  render(<SettingsComponent chatId={CHAT_ID} isOpen={true} onClose={onClose} />);
  await user.click(screen.getByRole("button", { name: "Save Settings" }));
  expect(mockSetVisibility).toHaveBeenCalledWith(CHAT_ID, "private");
  expect(onClose).toHaveBeenCalled();
});

it("shows a failed visibility save", async () => {
  mockSetVisibility.mockResolvedValueOnce({
    ok: false,
    error: { code: "FORBIDDEN", message: "Failed to update settings" },
  });
  render(<SettingsComponent chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);
  await user.click(screen.getByRole("button", { name: "Save Settings" }));
  expect(await screen.findByText("Failed to update settings")).toBeInTheDocument();
});
```

Where `SettingsComponent` is the file’s default export. `MuteNotification.test.tsx` keeps only:

```ts
it("sets a mute preset through the managed chat hook", async () => {
  mockSetMute.mockResolvedValueOnce({
    ok: true,
    data: { chatId: CHAT_ID, muted: true, muteExpiresAt: null },
  });
  render(<MuteNotification chatId={CHAT_ID} isOpen={true} onClose={jest.fn()} />);
  await user.click(screen.getByLabelText("Mute for 8 hours"));
  await user.click(screen.getByRole("button", { name: /Mute/i }));
  expect(mockSetMute).toHaveBeenCalledWith(CHAT_ID, "8h");
});
```

The radio labels must match the backend presets (`8h`, `7d`, `forever`, plus an unmute option sending `null`). No legacy service assertion remains.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd Frontend && npm test -- tests/components/Groups/GroupSettings.test.tsx tests/components/Channels/ChannelSettings.test.tsx tests/components/Groups/MuteNotification.test.tsx --runInBand`
Expected: FAIL because components still call legacy services.

- [ ] **Step 3: Rewrite settings components**

In `GroupSettings.tsx` and `ChannelSettings.tsx`, remove `convertToBase64`, `updateGroupSettings`, `updateChannelSettings`, and `genericResponse` imports; import `useManagedChats`. Replace each schema/submit body with:

```ts
const settingsSchema = z.object({ visibility: z.enum(["private", "public"]) });
const { setVisibility } = useManagedChats();

const onSubmit = async (data: z.infer<typeof settingsSchema>) => {
  const result = await setVisibility(chatId, data.visibility);
  if (result.ok) onClose();
  else setError(result.error.message);
};
```

Initialize `useForm` with `defaultValues: { visibility: "private" }`. Render the `RadioGroup` with values `private` and `public` (labels "Private" and "Public"), keeping the existing `group-privacy-*` / `channel-privacy-*` `data-test` attributes so the save test submits `"private"` without clicking a radio.

Change props from `groupId: number` to `chatId: string`; remove `groupSize`, `name`, `imageURL` fields and the base64 image upload block. Keep the dialog, radio group, footer, and error node markup.

In `MuteNotification.tsx`, replace `muteNotification` with:

```ts
const { setMute } = useManagedChats();
const onSubmit = async (preset: "8h" | "7d" | "forever" | null) => {
  const result = await setMute(chatId, preset);
  if (!result.ok)
    toast({ title: "Mute failed", description: result.error.message, variant: "destructive" });
};
```

Replace the legacy radio options with `Mute for 8 hours` (`8h`), `Mute for 7 days` (`7d`), `Mute forever` (`forever`), and `Unmute` (`null`), using `Label htmlFor` so `getByLabelText` resolves. Change the numeric group id prop to `chatId: string`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd Frontend && npm test -- tests/components/Groups/GroupSettings.test.tsx tests/components/Channels/ChannelSettings.test.tsx tests/components/Groups/MuteNotification.test.tsx --runInBand`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/components/Groups/GroupSettings.tsx Frontend/components/Channels/ChannelSettings.tsx Frontend/components/Groups/MuteNotification.tsx Frontend/tests/components/Groups/GroupSettings.test.tsx Frontend/tests/components/Channels/ChannelSettings.test.tsx Frontend/tests/components/Groups/MuteNotification.test.tsx
git commit -m "feat(chat): wire visibility and mute settings to backend"
```

---

### Task 8: Members, roles, and legacy service removal

**Files:**

- Modify: `Frontend/components/Groups/GroupDropDownMenu.tsx`
- Modify: `Frontend/components/Channels/ChannelDropDownMenu.tsx`
- Modify: `Frontend/components/Groups/GroupMembersList.tsx`
- Modify: `Frontend/components/Groups/AddMember.tsx`
- Modify: `Frontend/components/Groups/EditMember.tsx`
- Modify: `Frontend/components/Groups/DeleteMember.tsx`
- Modify: `Frontend/components/Groups/LeaveGroup.tsx`
- Modify: `Frontend/components/Groups/DeleteGroup.tsx`
- Modify: `Frontend/components/Channels/AddSubscriber.tsx`
- Modify: `Frontend/components/Channels/EditMember.tsx`
- Modify: `Frontend/components/Channels/DeleteMember.tsx`
- Modify: `Frontend/components/Channels/LeaveChannel.tsx`
- Modify: `Frontend/components/Channels/DeleteChannel.tsx`
- Delete: `Frontend/services/Group/index.ts`, `Frontend/services/Channel/index.ts`, `Frontend/hooks/useGroupMembers.ts`, `Frontend/hooks/useChannelMembers.ts`, `Frontend/hooks/useUsers.ts`
- Delete their tests: `Frontend/tests/hooks/useGroupMembers.test.ts`, `Frontend/tests/hooks/useChannelMembers.test.ts`, `Frontend/tests/hooks/useUsers.test.ts`
- Test: rewrite `Frontend/tests/components/Groups/GroupDropDownMenu.test.tsx`, `AddAdmins.test.tsx`, `GroupMembersList.test.tsx`, `Frontend/tests/components/Channels/ChannelDropDownMenu.test.tsx`, `Frontend/tests/components/Channels/AddAdmins.test.tsx`, and `Frontend/tests/components/Chats/Message/MessageDialog.test.tsx`.

**Interfaces:**

- Consumes: `useManagedChats(chatId)` from Task 4; `Member` and `ManagedChatViewerRole` from Task 1.
- Produces: dropdowns accepting `{ chatId: string; role: ManagedChatViewerRole }`; member actions that call Task 3 actions; no imports of deleted services/hooks.

- [ ] **Step 1: Rewrite the dropdown and member tests**

Replace the entire contents of `Frontend/tests/components/Groups/GroupDropDownMenu.test.tsx` and `Frontend/tests/components/Channels/ChannelDropDownMenu.test.tsx`. Keep the existing dropdown and child-dialog UI mocks, but delete every import/mock/assertion involving `services/Group`, `services/Channel`, `useWhoAmI`, `joinChannel`, numeric ids, `inviteLink`, or a "Join Group"/"Join Channel" action. Standardize the channel `AddSubscriber` mock as `<div data-testid="add-subscriber" role="dialog">Add Subscriber Dialog</div>`; the group `AddMember` mock already uses `data-testid="add-member"`. Add after the imports:

```ts
const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/features/chat", () => {
  const addMembers = jest.fn();
  const leaveChat = jest.fn();
  return {
    __mockAddMembers: addMembers,
    __mockLeaveChat: leaveChat,
    useManagedChats: () => ({
      members: [],
      addMembers,
      removeMember: jest.fn(),
      setMemberRole: jest.fn(),
      leaveChat,
      deleteChat: jest.fn(),
      setMute: jest.fn(),
      setVisibility: jest.fn(),
      searchMemberRefs: jest.fn(),
      issueInvite: jest.fn(),
      revokeInvite: jest.fn(),
      invite: null,
    }),
  };
});

const { __mockAddMembers: mockAddMembers, __mockLeaveChat: mockLeaveChat } =
  jest.requireMock("@/features/chat");
```

Keep only these cases per dropdown test:

```ts
it("renders the dropdown trigger", () => {
  render(<DropDownMenu chatId={CHAT_ID} role="admin" />);
  expect(screen.getByRole("button")).toBeInTheDocument();
});

it("opens management dialogs for an admin", async () => {
  render(<DropDownMenu chatId={CHAT_ID} role="admin" />);
  await user.click(screen.getByText(/add (member|subscriber)/i));
  expect(screen.getByTestId(/add-(member|subscriber)/i)).toBeInTheDocument();
});

it("hides owner and admin actions from a member", () => {
  render(<DropDownMenu chatId={CHAT_ID} role="member" />);
  expect(screen.queryByText(/add (member|subscriber)/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/delete (group|channel)/i)).not.toBeInTheDocument();
});

it("shows member actions to a channel subscriber", () => {
  render(<DropDownMenu chatId={CHAT_ID} role="subscriber" />);
  expect(screen.getByText(/list of (group )?(channel )?members/i)).toBeInTheDocument();
  expect(screen.queryByText(/add subscriber/i)).not.toBeInTheDocument();
});

it("does not offer self-join to a viewer with no role", () => {
  render(<DropDownMenu chatId={CHAT_ID} role="none" />);
  expect(screen.queryByText(/join (group|channel)/i)).not.toBeInTheDocument();
});
```

Use the correct default export name for each file in place of `DropDownMenu`. Add `beforeEach(() => jest.clearAllMocks())` to every rewritten file so the negative cases can assert that no action was called. Also replace the entire contents of `Frontend/tests/components/Groups/AddAdmins.test.tsx`, `Frontend/tests/components/Groups/GroupMembersList.test.tsx`, and `Frontend/tests/components/Channels/AddAdmins.test.tsx` with focused suites that mock `@/features/chat`, pass `chatId={CHAT_ID}`, and assert:

```ts
expect(mockAddMembers).toHaveBeenCalledWith(CHAT_ID, ["alice01"]);
expect(screen.getByText("Alice")).toBeInTheDocument();
```

For the add-member tests, add a case where two identical refs or an invalid ref are submitted and assert `mockAddMembers` was not called and a duplicate/invalid error is displayed. No legacy hook/service fixture survives.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd Frontend && npm test -- tests/components/Groups/GroupDropDownMenu.test.tsx tests/components/Channels/ChannelDropDownMenu.test.tsx --runInBand`
Expected: FAIL because props/types still use numeric ids and legacy services.

- [ ] **Step 3: Rewire group dropdowns and member components**

In `GroupDropDownMenu.tsx`: remove `addMemberToGroup`, `failResponse`, and `useWhoAmI` imports; change props to:

```ts
import type { ManagedChatViewerRole } from "@/features/chat";

type groupDropMenuProps = {
  chatId: string;
  role: ManagedChatViewerRole;
};
```

Delete `handleJoiningGroup` and the `myRole === "none"` "Join Group" item entirely; joining is only possible through `/invite/[token]` (Task 9). Gate the remaining items by `role`: "Add Member"/"Edit Member"/"Delete Member"/settings/delete only for `admin` or `owner`; member list, mute, and leave for every role except `none`. Pass `chatId` (plus the existing `isOpen`/`onClose`) to `GroupSettings`, `GroupMembersList`, `MuteNotification`, `AddMember`, `EditMember`, `DeleteMember`, `LeaveGroup`, `DeleteGroup` instead of the old numeric props; `role` stays on the dropdown only.

In each of `GroupMembersList.tsx`, `AddMember.tsx`, `EditMember.tsx`, `DeleteMember.tsx`, `LeaveGroup.tsx`, `DeleteGroup.tsx`: replace legacy hook/service calls with the corresponding `useManagedChats(chatId)` methods (`members` for listing, `addMembers`, `setMemberRole`, `removeMember`, `leaveChat`, `deleteChat`). Replace every numeric id type with `string`; keep existing labels, buttons, and `data-test` selectors. In `AddMember.tsx`, parse each submitted ref with `memberRefSchema` from `@/features/chat/contract/managed-chat.inputs`, reject duplicates against `members` locally, and show the error instead of calling `addMembers` when validation fails.

- [ ] **Step 4: Rewire channel dropdowns and components**

Apply the same pattern to `ChannelDropDownMenu.tsx` (`chatId: string`, `role: ManagedChatViewerRole`), `AddSubscriber.tsx`, channel `EditMember.tsx`, `DeleteMember.tsx`, `LeaveChannel.tsx`, `DeleteChannel.tsx`. Remove the `myRole === "none"` "Join Channel" item and the `joinChannel` legacy call; joining a channel uses the invite flow from Task 9. Admin/owner see Add Subscriber, settings, member edit/delete, and delete; `subscriber` sees member list, mute, and leave only. In `AddSubscriber.tsx`, apply the same `memberRefSchema` and duplicate-ref rejection as `AddMember.tsx`.

- [ ] **Step 5: Rewrite the `useUsers` consumer test and delete legacy services and hooks**

In `Frontend/tests/components/Chats/Message/MessageDialog.test.tsx`, delete the `useUsers` import, `jest.mock("../../../../hooks/useUsers")`, and its `beforeEach` setup. The component does not use `useUsers`; the remaining `useMessageContext` mock and menu assertions stay unchanged.

```bash
rm Frontend/services/Group/index.ts Frontend/services/Channel/index.ts
rm Frontend/hooks/useGroupMembers.ts Frontend/hooks/useChannelMembers.ts Frontend/hooks/useUsers.ts
rm Frontend/tests/hooks/useGroupMembers.test.ts Frontend/tests/hooks/useChannelMembers.test.ts Frontend/tests/hooks/useUsers.test.ts
```

Then run `cd Frontend && grep -R "services/Group\|services/Channel\|useGroupMembers\|useChannelMembers\|useUsers" --include=*.ts --include=*.tsx components features hooks app tests || true` and confirm there are no production-code matches; test mocks rewritten in this task are allowed.

- [ ] **Step 6: Run the affected tests**

Run: `cd Frontend && npm test -- tests/components/Groups tests/components/Channels tests/components/Chats/Message/MessageDialog.test.tsx --runInBand`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add -u Frontend/components/Groups Frontend/components/Channels Frontend/services/Group/index.ts Frontend/services/Channel/index.ts Frontend/hooks Frontend/tests/hooks Frontend/tests/components/Groups Frontend/tests/components/Channels Frontend/tests/components/Chats/Message/MessageDialog.test.tsx
git commit -m "feat(chat): rewire member management and retire legacy services"
```

---

### Task 9: Invite flow and login return-to

**Files:**

- Create: `Frontend/app/invite/[token]/page.tsx`
- Modify: `Frontend/components/Channels/InviteLink.tsx`
- Modify: `Frontend/middleware.ts`
- Modify: `Frontend/features/auth/ui/containers/login-form-container.tsx`
- Modify: `Frontend/features/auth/ui/containers/verification-container.tsx`
- Modify: `Frontend/app/api/auth/oauth/callback/route.ts`
- Test: `Frontend/tests/invite/invite-page.test.tsx`
- Test: `Frontend/tests/auth/login-return-to.test.tsx`
- Test: rewrite `Frontend/tests/auth/ui-containers.test.tsx`, `Frontend/tests/auth/oauth-callback.test.ts`

**Interfaces:**

- Consumes: `useManagedChats().issueInvite`, `.revokeInvite`, `.joinByInvite`; `tokenInputSchema` from Task 1; existing auth actions and `useSession`.
- Produces: `/invite/[token]` page with local token validation, validated `next` handling in middleware/login/verification/OAuth callback, and httpOnly `invite_next` cookie cleared after successful redirect.

- [ ] **Step 1: Write the failing invite-page test**

```tsx
// Frontend/tests/invite/invite-page.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useParams, useRouter } from "next/navigation";

import InvitePage from "@/app/invite/[token]/page";

jest.mock("@/features/chat", () => {
  const joinByInvite = jest.fn();
  return {
    __mockJoinByInvite: joinByInvite,
    useManagedChats: () => ({ joinByInvite }),
  };
});
jest.mock("next/navigation", () => ({
  useParams: jest.fn(),
  useRouter: jest.fn(),
}));

const { __mockJoinByInvite: mockJoin } = jest.requireMock("@/features/chat");
const mockPush = jest.fn();

describe("invite page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useParams as jest.Mock).mockReturnValue({ token: "tok" });
    (useRouter as jest.Mock).mockReturnValue({ push: mockPush, replace: jest.fn() });
  });

  it("joins and navigates only on success", async () => {
    mockJoin.mockResolvedValue({ ok: true, data: { id: "chat" } });
    render(<InvitePage />);
    await userEvent.click(screen.getByRole("button", { name: "Join chat" }));
    expect(mockJoin).toHaveBeenCalledWith("tok");
    expect(mockPush).toHaveBeenCalledWith("/");
  });

  it("shows an error and does not navigate on failure", async () => {
    mockJoin.mockResolvedValue({
      ok: false,
      error: { code: "NOT_FOUND", message: "Invite expired" },
    });
    render(<InvitePage />);
    await userEvent.click(screen.getByRole("button", { name: "Join chat" }));
    expect(screen.getByText("Invite expired")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("rejects an empty token before calling the action", async () => {
    (useParams as jest.Mock).mockReturnValue({ token: "" });
    render(<InvitePage />);
    await userEvent.click(screen.getByRole("button", { name: "Join chat" }));
    expect(mockJoin).not.toHaveBeenCalled();
    expect(screen.getByText("Invalid invite link")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Write the failing return-to test**

```ts
// Frontend/tests/auth/login-return-to.test.tsx
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { safeReturnTo } from "@/shared/client/return-to";

function requestWithoutSession(url: string) {
  return new NextRequest(url);
}

describe("login return-to", () => {
  it("redirects signed-out invite links to login with a validated next", () => {
    const response = middleware(requestWithoutSession("http://localhost/invite/tok"));
    expect(response.headers.get("location")).toBe("http://localhost/login?next=%2Finvite%2Ftok");
    expect(decodeURIComponent(response.cookies.get("invite_next")?.value ?? "")).toBe(
      "/invite/tok",
    );
  });

  it("rejects off-origin next values", () => {
    expect(safeReturnTo("https://evil.example")).toBe("/");
    expect(safeReturnTo("//evil.example/invite/tok")).toBe("/");
    expect(safeReturnTo("/\\evil.example")).toBe("/");
    expect(safeReturnTo("/invite/tok")).toBe("/invite/tok");
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd Frontend && npm test -- tests/invite/invite-page.test.tsx tests/auth/login-return-to.test.tsx --runInBand`
Expected: FAIL because the page module and `safeReturnTo` do not exist.

- [ ] **Step 4: Add the shared return-to helper**

```ts
// Frontend/shared/client/return-to.ts
export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/invite/")) return "/";
  if (value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) return "/";
  return value;
}
```

- [ ] **Step 5: Create the invite page**

```tsx
// Frontend/app/invite/[token]/page.tsx
"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { useManagedChats } from "@/features/chat";
import { tokenInputSchema } from "@/features/chat/contract/managed-chat.inputs";
import { Button } from "@/shared/ui/button";

export default function InvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const { joinByInvite } = useManagedChats();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const onJoin = async () => {
    const parsed = tokenInputSchema.safeParse({ token: params.token });
    if (!parsed.success) {
      setError("Invalid invite link");
      return;
    }
    setPending(true);
    setError(null);
    const result = await joinByInvite(parsed.data.token);
    setPending(false);
    if (result.ok) router.push("/");
    else setError(result.error.message);
  };

  return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-xl font-semibold">Join chat</h1>
      <Button onClick={onJoin} disabled={pending} data-test="invite-join">
        {pending ? "Joining..." : "Join chat"}
      </Button>
      {error && (
        <p className="text-sm text-red-500" data-test="invite-error">
          {error}
        </p>
      )}
    </main>
  );
}
```

- [ ] **Step 6: Rewire the invite link dialog and dropdown**

Replace `Frontend/components/Channels/InviteLink.tsx` with a hook-backed dialog that keeps the existing copy-button markup and selectors:

```tsx
// Frontend/components/Channels/InviteLink.tsx
"use client";

import { useEffect, useState } from "react";
import { Copy } from "lucide-react";

import { useManagedChats } from "@/features/chat";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

type InviteLinkDialogProps = {
  chatId: string;
  isOpen: boolean;
  onClose: () => void;
};

export default function InviteLinkDialog({ chatId, isOpen, onClose }: InviteLinkDialogProps) {
  const { invite, issueInvite, revokeInvite } = useManagedChats(chatId);
  const [isCopied, setIsCopied] = useState(false);
  const link = invite && "url" in invite ? invite.url : (invite?.tokenHint ?? "");

  useEffect(() => {
    if (isOpen) void issueInvite(chatId);
  }, [chatId, isOpen, issueInvite]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(link);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogTrigger asChild>
        <Button>Show Invite Link</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite Link</DialogTitle>
          <DialogDescription>Share this link to invite others to join the chat</DialogDescription>
        </DialogHeader>
        <p>{link}</p>
        <Button onClick={handleCopy}>
          <Copy size={18} />
          {isCopied ? "Copied!" : "Copy to Clipboard"}
        </Button>
        <Button
          onClick={() => {
            void revokeInvite(chatId).then((result) => {
              if (result.ok) onClose();
            });
          }}
        >
          Revoke Link
        </Button>
      </DialogContent>
    </Dialog>
  );
}
```

In `Frontend/components/Channels/ChannelDropDownMenu.tsx`, replace the legacy props with `{ chatId: string; role: ManagedChatViewerRole }`, remove `joinChannel`, `failResponse`, `inviteLink`, `name`, `imageURL`, `canAddComments`, and `privacy`, import `InviteLink`, and add:

```tsx
const [isInviteOpen, setIsInviteOpen] = useState(false);

{
  (role === "admin" || role === "owner") && (
    <DropdownMenuItem onClick={() => setIsInviteOpen(true)}>Show Invite Link</DropdownMenuItem>
  );
}

<div className="hidden">
  {/* existing dialogs, now with chatId/isOpen/onClose only */}
  <InviteLink chatId={chatId} isOpen={isInviteOpen} onClose={() => setIsInviteOpen(false)} />
</div>;
```

Also update `ChannelDropDownMenu.test.tsx` to mock `InviteLink` and assert the admin sees "Show Invite Link" while a subscriber does not.

- [ ] **Step 7: Add return-to to middleware**

In `Frontend/middleware.ts`, replace the unauthenticated redirect branch with:

```ts
if (!hasSession) {
  if (isRouteMatched(request.nextUrl.pathname, PUBLIC_ROUTES)) return NextResponse.next();
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith("/invite/") && !pathname.includes("\\")) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    const response = NextResponse.redirect(loginUrl);
    response.cookies.set("invite_next", pathname, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    return response;
  }
  return NextResponse.redirect(new URL("/login", request.url));
}
```

- [ ] **Step 8: Preserve return-to in credential and MFA login**

In `login-form-container.tsx`, change the navigation import to `import { useRouter, useSearchParams } from "next/navigation";`, add `import { safeReturnTo } from "@/shared/client/return-to";`, call `const searchParams = useSearchParams();` next to `useRouter()`, and replace `router.push("mfaRequired" in result.data ? "/verification" : "/")` with:

```ts
const next = safeReturnTo(searchParams.get("next"));
router.push(
  "mfaRequired" in result.data
    ? `/verification?challenge=${encodeURIComponent(result.data.challengeToken)}&next=${encodeURIComponent(next)}`
    : next,
);
```

In `verification-container.tsx`, import `safeReturnTo`, replace `const challenge = useSearchParams().get("challenge");` with `const searchParams = useSearchParams();` followed by `const challenge = searchParams.get("challenge");` and `const next = searchParams.get("next");`. In the non-reset branch, replace only the final `router.push("/")` with `router.push(safeReturnTo(next))`; leave the reset-password token redirect unchanged.

- [ ] **Step 9: Preserve return-to in OAuth callback**

In `app/api/auth/oauth/callback/route.ts`, read the `invite_next` cookie from the request headers, validate with `safeReturnTo`, and clear it on every redirect:

```ts
import { NextResponse } from "next/server";

import { exchangeOAuthCodeAction } from "@/features/auth";
import { safeReturnTo } from "@/shared/client/return-to";

function redirectClearingInvite(url: URL) {
  const response = NextResponse.redirect(url);
  response.cookies.set("invite_next", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}

function decodeInviteCookie(value: string | undefined) {
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return redirectClearingInvite(new URL("/login?error=oauth", url.origin));

  const result = await exchangeOAuthCodeAction(code);
  if (!result.ok) return redirectClearingInvite(new URL("/login?error=oauth", url.origin));

  const cookieValue = request.headers
    .get("cookie")
    ?.split("; ")
    .find((part) => part.startsWith("invite_next="))
    ?.slice("invite_next=".length);
  const destination = safeReturnTo(decodeInviteCookie(cookieValue));

  return redirectClearingInvite(
    new URL(
      "mfaRequired" in result.data
        ? `/verification?challenge=${encodeURIComponent(result.data.challengeToken)}&next=${encodeURIComponent(destination)}`
        : destination,
      url.origin,
    ),
  );
}
```

Keep the existing `?error=oauth` destinations unchanged; only the cookie clearing is added.

- [ ] **Step 10: Rewrite the existing auth tests for return-to**

In `Frontend/tests/auth/ui-containers.test.tsx`, keep the existing UI mocks and the existing `useSearchParams` import/mock, and change the MFA login case to:

```ts
const INVITE_NEXT = "/invite/tok";
beforeEach(() => {
  (useSearchParams as jest.Mock).mockReturnValue(
    new URLSearchParams(`next=${encodeURIComponent(INVITE_NEXT)}`),
  );
});

it("routes to verification with a safe next on an MFA challenge", async () => {
  (useLogin as jest.Mock).mockReturnValue(
    jest.fn(async () => ({
      ok: true,
      data: { mfaRequired: true, challengeToken: "c", expiresAt: "e" },
    })),
  );
  render(
    <LoginFormContainer>
      <div data-testid="oauth-child" />
    </LoginFormContainer>,
  );
  await userEvent.type(screen.getByTestId("email"), "a@b.test");
  await userEvent.type(screen.getByTestId("password"), "Valid@1234");
  await userEvent.click(screen.getByRole("button", { name: "Login" }));
  expect(await screen.findByTestId("oauth-child")).toBeInTheDocument();
  expect(push).toHaveBeenCalledWith(
    `/verification?challenge=c&next=${encodeURIComponent(INVITE_NEXT)}`,
  );
});
```

Add a non-MFA case that renders `<LoginFormContainer><span /></LoginFormContainer>`, mocks `{ ok: true, data: user }`, and expects `push` to be called with `INVITE_NEXT`. Add a verification case where `useSearchParams` returns both `challenge` and `next`, `useVerification().submit` resolves successfully, and `push` is called with `INVITE_NEXT`. All other existing auth-container cases remain unchanged.

Replace the `next/server` mock in `Frontend/tests/auth/oauth-callback.test.ts` with this factory-internal mock, then read it back with `jest.requireMock` after the imports:

```ts
jest.mock("next/server", () => {
  const set = jest.fn();
  return {
    __mockCookiesSet: set,
    NextResponse: {
      redirect: jest.fn((url: URL) => ({ url, cookies: { set } })),
    },
  };
});

const { __mockCookiesSet: mockCookiesSet } = jest.requireMock("next/server");
```

Update the MFA assertion to include the default return-to:

```ts
expect(String(response.url)).toBe(
  "http://localhost:3000/verification?challenge=challenge-token-1234567890&next=%2F",
);
```

Add a case with `{ headers: { cookie: "invite_next=%2Finvite%2Ftok" } }` asserting the normal session redirects to `http://localhost:3000/invite/tok` and `mockCookiesSet` was called with `"invite_next", "", expect.objectContaining({ maxAge: 0 })`. Update the missing-code and failed-exchange cases to assert the same cookie clearing.

- [ ] **Step 11: Run the tests to verify they pass**

Run: `cd Frontend && npm test -- tests/invite/invite-page.test.tsx tests/auth/login-return-to.test.tsx tests/auth/ui-containers.test.tsx tests/auth/oauth-callback.test.ts --runInBand`
Expected: PASS (all cases in those four files).

- [ ] **Step 12: Commit**

```bash
git add Frontend/app/invite/'[token]'/page.tsx Frontend/shared/client/return-to.ts Frontend/components/Channels/InviteLink.tsx Frontend/components/Channels/ChannelDropDownMenu.tsx Frontend/middleware.ts Frontend/features/auth/ui/containers/login-form-container.tsx Frontend/features/auth/ui/containers/verification-container.tsx Frontend/app/api/auth/oauth/callback/route.ts Frontend/tests/invite/invite-page.test.tsx Frontend/tests/auth/login-return-to.test.tsx Frontend/tests/auth/ui-containers.test.tsx Frontend/tests/auth/oauth-callback.test.ts
git commit -m "feat(chat): add invite join with safe login return-to"
```

---

### Task 10: Final verification and boundary audit

**Files:**

- Verify: all files touched in Tasks 1–9.
- No new production code unless a gate or audit fails.

**Interfaces:**

- Consumes: the complete managed-chat subsystem.
- Produces: a green frontend tree with no legacy group/channel service imports and no unintended staged paths.

- [ ] **Step 1: Run the full test suite**

Run: `cd Frontend && npm test -- --runInBand --silent`
Expected: all suites pass, with no skipped managed-chat tests.

- [ ] **Step 2: Run lint and typecheck**

Run: `cd Frontend && npm run lint && npm run typecheck`
Expected: both exit 0.

- [ ] **Step 3: Audit legacy imports and boundary rules**

Run:

```bash
cd Frontend && grep -R "services/Group\|services/Channel\|useGroupMembers\|useChannelMembers\|useUsers\|api/v1/groups\|api/v1/channels" --include=*.ts --include=*.tsx components features hooks app shared || true
cd Frontend && grep -R "fetch(" --include=*.ts --include=*.tsx shared/server shared/client | head -40
```

Expected: no production-code matches in the first command; raw `fetch` appears only in `shared/server/http.ts` and `shared/client/http.ts`. Check that no new suppression was introduced by running `git diff 2a4f29b..HEAD -U0 -- Frontend | grep -n "^+.*eslint-disable\|^+.*@ts-ignore\|^+.*\bany\b" || true`.

- [ ] **Step 4: Stage and verify exact paths**

Run: `git status --short` and `git diff --cached --name-only`. Expected: staging area empty before any final docs commit; dirty root/backend files and untracked scratch remain untouched.

- [ ] **Step 5: Final commit if fixes were needed**

```bash
git add <exact Frontend paths changed by gate fixes>
git commit -m "fix(chat): address final managed chat verification"
```

- [ ] **Step 6: Report**

Report exactly what changed, the three gate results, any remaining risk, and confirm nothing was pushed or PR’d.
