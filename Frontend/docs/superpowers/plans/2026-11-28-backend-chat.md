# Backend Chat (Core 1:1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the legacy mock chat/message layer with real backend `/api/chats` direct-chat listing, history, send/edit/delete/forward, and read receipts, using UUID-based types throughout the frontend and a polling transport.

**Architecture:** Add a `features/chat` slice mirroring `features/auth`: DTO schemas/mappers, server gateway/queries/commands, `"use server"` actions that read the httpOnly access token, a client store and `SocketTransport` polling implementation, and public hooks for existing components. Legacy chat services and Socket.IO are removed; deferred views render safe empty states.

**Tech Stack:** Next 14 App Router, React 18.3.1, TypeScript, Zod, Zustand, existing `shared/server/http.ts`/`shared/client/socket.ts`, Jest + Testing Library. No new dependencies.

**Spec:** `Frontend/docs/superpowers/specs/2026-11-28-backend-chat-design.md`

## Global Constraints

- `Frontend/` only; `backend/` is read-only and must not be staged or committed.
- No new dependencies; no new top-level frontend layer folders; kebab-case files in `features/`/`shared/`; named exports only in `features/`/`shared/`; no boundary-rule suppressions.
- Raw `fetch` only in `shared/server/http.ts` and `shared/client/http.ts`.
- Every `backendFetch` call has an explicit `cache` policy (`"no-store"` for all chat calls).
- Bearer tokens stay in httpOnly cookies; actions return domain data only and never token-bearing values.
- Do not stage dirty root/backend files, pre-existing untracked frontend files (`Frontend/lib/utils.ts`, `Frontend/pnpm-lock.yaml`, `Frontend/pnpm-workspace.yaml`), or `.superpowers/` scratch. Commit only exact `Frontend/` paths listed per task.
- Gates: `npm test -- --runInBand --silent`, `npm run lint` (already scoped to `tests/`), `npm run typecheck` from `Frontend/`.

## Review Focus

1. **Keyset cursor**: `meta.pagination.nextCursor` must reach the UI and drive older-page loads; a null cursor must stop loading. Tested in Task 2 (`fetchMessages` cursor test).
2. **Token leakage**: action results and polling payloads must contain no access/refresh token or raw envelope. Tested in Task 3 (`JSON.stringify` assertion).
3. **Optimistic send under polling**: temporary `clientId` messages must be replaced by backend views, not duplicated; tombstones must remain visible. Tested in Task 4 (`mergeMessages` test) and Task 6 (`sendMessage` hook test).
4. **Unauthorized/expired session during polling**: a failed action must keep last-good state and route to login without exposing details. Tested in Task 3 (unauthorized action test) and Task 4 (failed poll keeps state).
5. **Deferred views after legacy removal**: contacts/global-search/group/channel shells must render safe empty states and make no legacy chat calls. Tested in Task 7 (`tests/chat/legacy-removal.test.tsx`) plus the rewritten contacts/global-search tests; `tests/utils/apihandler.test.ts` is verified unchanged because it does not import deleted modules.

---

## File Structure

- `Frontend/shared/server/http.ts` — expose envelope `meta` alongside `data`/`message`.
- `Frontend/features/chat/domain/chat.ts` — `Chat`, `ChatParticipant`, `Message`, `MessageMedia`, `MessageMention`, `ReadWatermark`, `Paged<T>`, pure helpers.
- `Frontend/features/chat/contract/chat.dto.ts` — wire schemas for chat/message views and pagination meta.
- `Frontend/features/chat/contract/chat.mapper.ts` — DTO → domain only.
- `Frontend/features/chat/contract/chat.inputs.ts` — validated action inputs.
- `Frontend/features/chat/server/gateway.ts` — all `/api/chats` calls via `backendFetch`.
- `Frontend/features/chat/server/queries.ts` / `commands.ts` — domain operations.
- `Frontend/features/chat/actions/chats.ts` — `"use server"` action adapters.
- `Frontend/features/chat/client/chat-store.ts` — UUID-keyed Zustand store.
- `Frontend/features/chat/client/polling-transport.ts` — `SocketTransport` backed by actions.
- `Frontend/features/chat/client/chat-sync-provider.tsx` — installs/disposes transport and focus refresh.
- `Frontend/features/chat/client/hooks.ts` — `useChats`, `useMessages`, `useChatActions`.
- `Frontend/features/chat/index.ts` — client-safe public API for legacy components and `app/`.
- `Frontend/features/chat/index.server.ts` — server-only public API for future server components.
- Frontend UI touched: `components/SideBar/{ChatsList,SideBar}.tsx`, `components/Chats/ChatRoom.tsx`, `components/Chats/ChatLayout.tsx`, `components/Chats/InfoChatBar.tsx`, `components/PersonalChats/PersonalChat.tsx`, `components/Chats/InputMessage/{InputMessageButtons,UploadingAlert,StickersGifs,VoiceNoteHandler}.tsx`, `components/Chats/Message/{EditMessage,DeleteMessage,ForwardMessage}.tsx`, `provider/MessageProvider/MessageProvider.ts`, `components/Contacts/ContactsList.tsx`, `components/GlobalSearch/{ContactsList,ContactsSearchBar}.tsx`, `components/Groups/{DeleteGroup,LeaveGroup,GroupChats/GroupChats}.tsx`, `components/Channels/{DeleteChannel,LeaveChannel,ChannelChats/ChannelChats}.tsx`, `components/Settings/PersonalSettings.tsx`, `types/user.ts`, `app/page.tsx`, `app/layout.tsx`.
- Legacy files removed: `services/Messages/index.ts`, `services/Contacts/Contacts.ts`, `lib/socket.ts`, `provider/SocketProvider/SocketProvider.tsx`; `store/user.ts` and `types/Message.d.ts` reduced.

---

### Task 1: Shared envelope meta and chat contract/domain

**Files:**
- Modify: `Frontend/shared/server/http.ts`
- Modify test: `Frontend/tests/shared/server-http.test.ts`
- Create: `Frontend/features/chat/domain/chat.ts`
- Create: `Frontend/features/chat/contract/chat.dto.ts`
- Create: `Frontend/features/chat/contract/chat.mapper.ts`
- Create: `Frontend/features/chat/contract/chat.inputs.ts`
- Test: `Frontend/tests/chat/contract.test.ts`
- Test: `Frontend/tests/chat/domain.test.ts`

**Interfaces:**
- Consumes: `backendFetchEnvelope` from `shared/server/http.ts`.
- Produces: `Chat`, `Message`, `ReadWatermark`, `Paged<T>`, `displayNameFor`, `isTombstone`, `mergeMessages`, DTO schemas, `toChat`, `toMessage`, input schemas.

- [ ] **Step 1: Write the failing `meta` test**

Append to `Frontend/tests/shared/server-http.test.ts`:

```ts
it("exposes pagination metadata from the envelope", async () => {
  (fetch as jest.Mock).mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      data: [],
      meta: { requestId: "r1", pagination: { limit: 30, nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" } },
    }),
  });

  const result = await backendFetchEnvelope("/api/chats/abc/messages", { cache: "no-store" });

  expect(result.meta?.pagination?.nextCursor).toBe(
    "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
  );
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/shared/server-http.test.ts`
Expected: FAIL — `Property 'meta' does not exist` / TypeScript error on `result.meta`.

- [ ] **Step 3: Extend the shared envelope type and return value**

In `Frontend/shared/server/http.ts`, replace lines 8–20 with:

```ts
export type CachePolicy = "no-store" | { revalidate: number | false; tags: string[] };

type BackendFetchOptions = Omit<RequestInit, "cache" | "next"> & {
  cache: CachePolicy;
  token?: string;
};

type EnvelopeMeta = {
  requestId?: string;
  pagination?: { nextCursor?: string | null; [key: string]: unknown };
  [key: string]: unknown;
};

type Envelope<T> = {
  success: boolean;
  data?: T;
  message?: string;
  meta?: EnvelopeMeta;
  error?: { code: string; message: string; details?: unknown };
};

export type BackendResponse<T> = { data: T | null; message?: string; meta?: EnvelopeMeta };
```

Replace the final return of `backendFetchEnvelope` with:

```ts
  return {
    data: (payload.data ?? null) as T | null,
    message: payload.message,
    ...(payload.meta ? { meta: payload.meta } : {}),
  };
```

Leave `backendFetch` unchanged; it still returns only `data`.

- [ ] **Step 4: Run the shared test**

Run: `cd Frontend && npm test -- --runInBand --silent tests/shared/server-http.test.ts`
Expected: PASS, including all pre-existing envelope tests.

- [ ] **Step 5: Write failing contract/domain tests**

Create `Frontend/tests/chat/contract.test.ts`:

```ts
import {
  chatListDtoSchema,
  messageListDtoSchema,
  paginationMetaDtoSchema,
} from "@/features/chat/contract/chat.dto";
import { toChat, toMessage } from "@/features/chat/contract/chat.mapper";

const chatDto = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
  type: "direct",
  visibility: null,
  description: null,
  title: null,
  unreadCount: 2,
  selfDestructPreset: null,
  muted: false,
  muteExpiresAt: null,
  participants: [
    {
      userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
      username: "alice01",
      displayName: "Alice",
      avatarKey: null,
    },
    {
      userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
      username: "bob01",
      displayName: "Bob",
      avatarKey: null,
    },
  ],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

const messageDto = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
  chatId: chatDto.id,
  senderId: chatDto.participants[1].userId,
  type: "text",
  body: "Hello",
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:05:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  ciphertext: null,
  nonce: null,
  ephemeralPublicKey: null,
  senderDeviceId: null,
  recipientDeviceId: null,
  media: null,
  mentions: [],
};

describe("chat contract", () => {
  it("parses backend chat views and maps UUID identity without numeric shims", () => {
    const parsed = chatListDtoSchema.parse([chatDto]);
    const mapped = toChat(parsed[0]);

    expect(mapped.id).toBe(chatDto.id);
    expect(mapped.participants[0].userId).toBe(chatDto.participants[0].userId);
    expect(JSON.stringify(mapped)).not.toContain("content");
  });

  it("parses message views and pagination cursors", () => {
    const message = toMessage(messageListDtoSchema.parse([messageDto])[0]);
    const meta = paginationMetaDtoSchema.parse({
      pagination: { limit: 30, nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" },
    });

    expect(message.id).toBe(messageDto.id);
    expect(message.body).toBe("Hello");
    expect(meta.pagination.nextCursor).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");
  });
});
```

Create `Frontend/tests/chat/domain.test.ts`:

```ts
import { displayNameFor, isTombstone, mergeMessages, nextCursorFrom } from "@/features/chat/domain/chat";

const peer = {
  userId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  username: "bob01",
  displayName: "Bob",
  avatarKey: null,
};

const chat = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
  type: "direct" as const,
  visibility: null,
  description: null,
  title: null,
  unreadCount: 0,
  participants: [peer],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

const baseMessage = {
  id: "m1",
  chatId: chat.id,
  senderId: peer.userId,
  type: "text" as const,
  body: "Hello",
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:05:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  media: null,
  mentions: [],
};

describe("chat domain", () => {
  it("uses the peer display name for direct chats", () => {
    expect(displayNameFor(chat, "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b")).toBe("Bob");
  });

  it("replaces an optimistic message by clientId and preserves tombstones", () => {
    const optimistic = { ...baseMessage, id: "client-1", clientId: "client-1" };
    const serverMessage = { ...baseMessage, id: "m-server", clientId: "client-1" };
    const tombstone = { ...baseMessage, id: "m-old", body: null, deletedAt: "2026-11-28T10:06:00.000Z" };

    const merged = mergeMessages([optimistic, tombstone], [serverMessage]);

    expect(merged).toHaveLength(2);
    expect(merged.map((m) => m.id)).toContain("m-server");
    expect(merged.map((m) => m.id)).not.toContain("client-1");
    expect(isTombstone(tombstone)).toBe(true);
  });

  it("reads the next cursor from pagination metadata", () => {
    expect(nextCursorFrom({ pagination: { nextCursor: "cursor-2" } })).toBe("cursor-2");
    expect(nextCursorFrom({ pagination: { nextCursor: null } })).toBeNull();
  });
});
```

- [ ] **Step 6: Run them to verify they fail**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat`
Expected: FAIL — modules do not exist.

- [ ] **Step 7: Implement the domain module**

Create `Frontend/features/chat/domain/chat.ts`:

```ts
export type ChatType = "direct" | "secret" | "group" | "channel";
export type MessageKind = "text" | "system" | "secret" | "media";

export type ChatParticipant = {
  userId: string;
  username: string | null;
  displayName: string;
  avatarKey: string | null;
};

export type Chat = {
  id: string;
  type: ChatType;
  visibility: "private" | "public" | null;
  description: string | null;
  title: string | null;
  unreadCount: number;
  participants: ChatParticipant[];
  createdAt: string;
  updatedAt: string;
};

export type MessageMedia = {
  mediaId: string;
  kind: string;
  contentType: string;
  sizeBytes: number;
  caption: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  downloadUrl: string;
  expiresAt: string;
};

export type MessageMention = {
  userId: string;
  username: string | null;
  displayName: string;
};

export type Message = {
  id: string;
  clientId?: string;
  chatId: string;
  senderId: string;
  type: MessageKind;
  body: string | null;
  replyToMessageId: string | null;
  forwardedFromChatId: string | null;
  forwardedFromMessageId: string | null;
  forwardedFromTitle: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  readAt: string | null;
  pinnedAt: string | null;
  pinExpiresAt: string | null;
  media: MessageMedia | null;
  mentions: MessageMention[];
};

export type ReadWatermark = {
  chatId: string;
  lastReadMessageId: string | null;
  lastReadAt: string | null;
};

export type Paged<T> = { items: T[]; nextCursor: string | null };

export type PaginationMetaLike = {
  pagination?: { nextCursor?: string | null } | null;
};

export function displayNameFor(chat: Chat, viewerId: string): string {
  if (chat.type === "group" || chat.type === "channel") return chat.title ?? "Unnamed chat";
  const peer = chat.participants.find((participant) => participant.userId !== viewerId);
  return peer?.displayName ?? peer?.username ?? "Unknown user";
}

export function isTombstone(message: Message): boolean {
  return message.deletedAt !== null || message.body === null;
}

export function nextCursorFrom(meta: PaginationMetaLike | undefined): string | null {
  return meta?.pagination?.nextCursor ?? null;
}

export function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const incomingIds = new Set(incoming.map((message) => message.id));
  const incomingClientIds = new Set(
    incoming.flatMap((message) => (message.clientId ? [message.clientId] : [])),
  );
  const retained = current.filter(
    (message) => !incomingIds.has(message.id) && !incomingClientIds.has(message.id),
  );
  const byId = new Map([...retained, ...incoming].map((message) => [message.id, message]));
  return [...byId.values()].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}
```

- [ ] **Step 8: Implement the contract schemas and mapper**

Create `Frontend/features/chat/contract/chat.dto.ts`:

```ts
import { z } from "zod";

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const chatIdDtoSchema = z.string().regex(uuidRegex);

export const chatParticipantDtoSchema = z
  .object({
    userId: chatIdDtoSchema,
    username: z.string().nullable(),
    displayName: z.string(),
    avatarKey: z.string().nullable(),
  })
  .passthrough();

export const chatViewDtoSchema = z
  .object({
    id: chatIdDtoSchema,
    type: z.enum(["direct", "secret", "group", "channel"]),
    visibility: z.enum(["private", "public"]).nullable(),
    description: z.string().nullable(),
    title: z.string().nullable(),
    unreadCount: z.number().int().nonnegative(),
    participants: z.array(chatParticipantDtoSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .passthrough();

export const chatListDtoSchema = z.array(chatViewDtoSchema);

export const messageViewDtoSchema = z
  .object({
    id: chatIdDtoSchema,
    chatId: chatIdDtoSchema,
    senderId: chatIdDtoSchema,
    type: z.enum(["text", "system", "secret", "media"]),
    body: z.string().nullable(),
    replyToMessageId: chatIdDtoSchema.nullable(),
    forwardedFromChatId: chatIdDtoSchema.nullable(),
    forwardedFromMessageId: chatIdDtoSchema.nullable(),
    forwardedFromTitle: z.string().nullable(),
    editedAt: z.string().nullable(),
    deletedAt: z.string().nullable(),
    createdAt: z.string(),
    readAt: z.string().nullable(),
    pinnedAt: z.string().nullable(),
    pinExpiresAt: z.string().nullable(),
    media: z
      .object({
        mediaId: chatIdDtoSchema,
        kind: z.string(),
        contentType: z.string(),
        sizeBytes: z.number().int().positive(),
        caption: z.string().nullable(),
        durationMs: z.number().int().nullable(),
        width: z.number().int().nullable(),
        height: z.number().int().nullable(),
        downloadUrl: z.string(),
        expiresAt: z.string(),
      })
      .nullable(),
    mentions: z.array(
      z.object({
        userId: chatIdDtoSchema,
        username: z.string().nullable(),
        displayName: z.string(),
      }),
    ),
  })
  .passthrough();

export const messageListDtoSchema = z.array(messageViewDtoSchema);

export const paginationMetaDtoSchema = z
  .object({
    pagination: z
      .object({ nextCursor: z.string().nullable() })
      .passthrough(),
  })
  .passthrough();

export const readWatermarkDtoSchema = z
  .object({
    chatId: chatIdDtoSchema,
    lastReadMessageId: chatIdDtoSchema.nullable(),
    lastReadAt: z.string().nullable(),
  })
  .passthrough();
```

Create `Frontend/features/chat/contract/chat.mapper.ts`:

```ts
import type { Chat, Message, ReadWatermark } from "../domain/chat";
import type {
  chatViewDtoSchema,
  messageViewDtoSchema,
  readWatermarkDtoSchema,
} from "./chat.dto";

type ChatDto = ReturnType<typeof chatViewDtoSchema.parse>;
type MessageDto = ReturnType<typeof messageViewDtoSchema.parse>;
type ReadWatermarkDto = ReturnType<typeof readWatermarkDtoSchema.parse>;

export function toChat(dto: ChatDto): Chat {
  return {
    id: dto.id,
    type: dto.type,
    visibility: dto.visibility,
    description: dto.description,
    title: dto.title,
    unreadCount: dto.unreadCount,
    participants: dto.participants.map((participant) => ({
      userId: participant.userId,
      username: participant.username,
      displayName: participant.displayName,
      avatarKey: participant.avatarKey,
    })),
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

export function toMessage(dto: MessageDto): Message {
  return {
    id: dto.id,
    chatId: dto.chatId,
    senderId: dto.senderId,
    type: dto.type,
    body: dto.body,
    replyToMessageId: dto.replyToMessageId,
    forwardedFromChatId: dto.forwardedFromChatId,
    forwardedFromMessageId: dto.forwardedFromMessageId,
    forwardedFromTitle: dto.forwardedFromTitle,
    editedAt: dto.editedAt,
    deletedAt: dto.deletedAt,
    createdAt: dto.createdAt,
    readAt: dto.readAt,
    pinnedAt: dto.pinnedAt,
    pinExpiresAt: dto.pinExpiresAt,
    media: dto.media ? { ...dto.media } : null,
    mentions: dto.mentions.map((mention) => ({ ...mention })),
  };
}

export function toReadWatermark(dto: ReadWatermarkDto): ReadWatermark {
  return {
    chatId: dto.chatId,
    lastReadMessageId: dto.lastReadMessageId,
    lastReadAt: dto.lastReadAt,
  };
}
```

Create `Frontend/features/chat/contract/chat.inputs.ts`:

```ts
import { z } from "zod";

const uuid = z.string().regex(
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
);
const body = z.string().trim().min(1).max(4096);

export const openDirectInputSchema = z.object({ participantId: uuid });
export const sendMessageInputSchema = z.object({
  chatId: uuid,
  body,
  replyToMessageId: uuid.optional(),
});
export const editMessageInputSchema = z.object({
  chatId: uuid,
  messageId: uuid,
  body,
});
export const deleteMessageInputSchema = z.object({ chatId: uuid, messageId: uuid });
export const forwardMessageInputSchema = z.object({
  chatId: uuid,
  messageId: uuid,
  targetChatId: uuid,
});
export const markReadInputSchema = z.object({
  chatId: uuid,
  messageId: uuid.optional(),
});
export const listMessagesInputSchema = z.object({ chatId: uuid, cursor: uuid.optional() });

export type OpenDirectInput = z.infer<typeof openDirectInputSchema>;
export type SendMessageInput = z.infer<typeof sendMessageInputSchema>;
export type EditMessageInput = z.infer<typeof editMessageInputSchema>;
export type DeleteMessageInput = z.infer<typeof deleteMessageInputSchema>;
export type ForwardMessageInput = z.infer<typeof forwardMessageInputSchema>;
export type MarkReadInput = z.infer<typeof markReadInputSchema>;
export type ListMessagesInput = z.infer<typeof listMessagesInputSchema>;
```

- [ ] **Step 9: Run the new tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat tests/shared/server-http.test.ts`
Expected: PASS (5 shared tests + 5 chat tests).

- [ ] **Step 10: Commit**

```bash
git add Frontend/shared/server/http.ts Frontend/tests/shared/server-http.test.ts \
  Frontend/features/chat Frontend/tests/chat
git commit -m "feat(chat): add backend envelope meta and chat contracts"
```

---

### Task 2: Chat server gateway, queries, and commands

**Files:**
- Create: `Frontend/features/chat/server/gateway.ts`
- Create: `Frontend/features/chat/server/queries.ts`
- Create: `Frontend/features/chat/server/commands.ts`
- Test: `Frontend/tests/chat/server.test.ts`

**Interfaces:**
- Consumes: DTO schemas/mappers from Task 1, `backendFetch`/`backendFetchEnvelope`, `requireAccessToken`.
- Produces: `listChats`, `listMessagesPage`, `openDirect`, `sendText`, `editText`, `removeMessage`, `forwardText`, `markChatRead`.

- [ ] **Step 1: Write the failing server tests**

Create `Frontend/tests/chat/server.test.ts`:

```ts
import { ContractError } from "@/shared/lib/errors";
import {
  fetchChats,
  fetchMessages,
  patchMessage,
  postForward,
  postMarkRead,
  postMessage,
  postOpenDirect,
  removeMessage,
} from "@/features/chat/server/gateway";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({ requireAccessToken: jest.fn(() => "access") }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const PEER_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";

const chatDto = {
  id: CHAT_ID,
  type: "direct",
  visibility: null,
  description: null,
  title: null,
  unreadCount: 0,
  participants: [
    { userId: CHAT_ID, username: "alice01", displayName: "Alice", avatarKey: null },
    { userId: PEER_ID, username: "bob01", displayName: "Bob", avatarKey: null },
  ],
  createdAt: "2026-11-28T10:00:00.000Z",
  updatedAt: "2026-11-28T10:05:00.000Z",
};

const messageDto = {
  id: MESSAGE_ID,
  chatId: CHAT_ID,
  senderId: PEER_ID,
  type: "text",
  body: "Hello",
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:05:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  media: null,
  mentions: [],
};

describe("chat gateway", () => {
  beforeEach(() => jest.clearAllMocks());

  it("lists chats with an explicit no-store policy and bearer token", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([chatDto]);

    const chats = await fetchChats();

    expect(chats[0].id).toBe(CHAT_ID);
    expect(backendFetch).toHaveBeenCalledWith("/api/chats", {
      cache: "no-store",
      token: "access",
    });
  });

  it("maps the keyset cursor and propagates it on the next request", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [messageDto],
      meta: { pagination: { nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" } },
    });

    const first = await fetchMessages(CHAT_ID);
    expect(first.nextCursor).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");

    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [],
      meta: { pagination: { nextCursor: null } },
    });
    const second = await fetchMessages(CHAT_ID, first.nextCursor ?? undefined);

    expect(second.nextCursor).toBeNull();
    expect((backendFetchEnvelope as jest.Mock).mock.calls[1][0]).toBe(
      `/api/chats/${CHAT_ID}/messages?limit=30&cursor=018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81`,
    );
  });

  it("treats missing pagination metadata as a terminal page", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({ data: [messageDto] });
    await expect(fetchMessages(CHAT_ID)).resolves.toMatchObject({ nextCursor: null });
  });

  it("throws ContractError on an invalid chat response", async () => {
    (backendFetch as jest.Mock).mockResolvedValue([{ id: 1 }]);
    await expect(fetchChats()).rejects.toBeInstanceOf(ContractError);
  });

  it("sends, edits, forwards, reads, and deletes with exact paths and bodies", async () => {
    const editedMessageDto = {
      ...messageDto,
      body: "Edited",
      editedAt: "2026-11-28T10:06:00.000Z",
    };
    (backendFetch as jest.Mock)
      .mockResolvedValueOnce(chatDto)
      .mockResolvedValueOnce(messageDto)
      .mockResolvedValueOnce(editedMessageDto);

    await expect(postOpenDirect(PEER_ID)).resolves.toMatchObject({ id: CHAT_ID });
    await expect(postMessage(CHAT_ID, "Hello")).resolves.toMatchObject({ id: MESSAGE_ID });
    await expect(patchMessage(CHAT_ID, MESSAGE_ID, "Edited")).resolves.toMatchObject({
      body: "Edited",
    });

    (backendFetch as jest.Mock).mockResolvedValueOnce({
      chatId: CHAT_ID,
      lastReadMessageId: MESSAGE_ID,
      lastReadAt: null,
    });
    await expect(postMarkRead(CHAT_ID, MESSAGE_ID)).resolves.toMatchObject({ chatId: CHAT_ID });

    (backendFetch as jest.Mock).mockResolvedValueOnce(null);
    await expect(removeMessage(CHAT_ID, MESSAGE_ID)).resolves.toBeNull();

    (backendFetch as jest.Mock).mockResolvedValueOnce(messageDto);
    await expect(postForward(CHAT_ID, MESSAGE_ID, CHAT_ID)).resolves.toMatchObject({
      id: MESSAGE_ID,
    });

    const calls = (backendFetch as jest.Mock).mock.calls;
    expect(calls[0]).toEqual([
      "/api/chats",
      {
        cache: "no-store",
        token: "access",
        method: "POST",
        body: JSON.stringify({ participantId: PEER_ID }),
      },
    ]);
    expect(calls[1]).toEqual([
      `/api/chats/${CHAT_ID}/messages`,
      {
        cache: "no-store",
        token: "access",
        method: "POST",
        body: JSON.stringify({ body: "Hello" }),
      },
    ]);
    expect(calls[4][1]).toMatchObject({ method: "DELETE" });
    expect(calls[5][0]).toBe(`/api/chats/${CHAT_ID}/messages/${MESSAGE_ID}/forward`);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/server.test.ts`
Expected: FAIL — gateway module does not exist.

- [ ] **Step 3: Implement the gateway**

Create `Frontend/features/chat/server/gateway.ts`:

```ts
import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { requireAccessToken } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import {
  chatListDtoSchema,
  messageListDtoSchema,
  paginationMetaDtoSchema,
  readWatermarkDtoSchema,
} from "../contract/chat.dto";
import { toChat, toMessage, toReadWatermark } from "../contract/chat.mapper";
import type { Chat, Message, Paged, ReadWatermark } from "../domain/chat";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid chat API response", error);
  }
}

function request(token: string, method?: string, body?: unknown) {
  return {
    cache: "no-store" as const,
    token,
    ...(method ? { method } : {}),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };
}

export async function fetchChats(): Promise<Chat[]> {
  const raw = await backendFetch<unknown>("/api/chats", request(requireAccessToken()));
  return parse(chatListDtoSchema, raw).map(toChat);
}

export async function fetchMessages(chatId: string, cursor?: string): Promise<Paged<Message>> {
  const query = new URLSearchParams({ limit: "30" });
  if (cursor) query.set("cursor", cursor);
  const { data, meta } = await backendFetchEnvelope<unknown>(
    `/api/chats/${chatId}/messages?${query.toString()}`,
    request(requireAccessToken()),
  );
  const items = parse(messageListDtoSchema, data).map(toMessage);
  const pagination = parse(
    paginationMetaDtoSchema,
    meta ?? { pagination: { nextCursor: null } },
  );
  return { items, nextCursor: pagination.pagination.nextCursor };
}

export async function postOpenDirect(participantId: string): Promise<Chat> {
  const raw = await backendFetch<unknown>(
    "/api/chats",
    request(requireAccessToken(), "POST", { participantId }),
  );
  return toChat(parse(chatListDtoSchema, [raw])[0]);
}

export async function postMessage(
  chatId: string,
  body: string,
  replyToMessageId?: string,
): Promise<Message> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages`,
    request(requireAccessToken(), "POST", {
      body,
      ...(replyToMessageId ? { replyToMessageId } : {}),
    }),
  );
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}

export async function patchMessage(
  chatId: string,
  messageId: string,
  body: string,
): Promise<Message> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages/${messageId}`,
    request(requireAccessToken(), "PATCH", { body }),
  );
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}

export async function removeMessage(chatId: string, messageId: string): Promise<null> {
  return backendFetch<null>(
    `/api/chats/${chatId}/messages/${messageId}`,
    request(requireAccessToken(), "DELETE"),
  );
}

export async function postForward(
  chatId: string,
  messageId: string,
  targetChatId: string,
): Promise<Message> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages/${messageId}/forward`,
    request(requireAccessToken(), "POST", { targetChatId }),
  );
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}

export async function postMarkRead(
  chatId: string,
  messageId?: string,
): Promise<ReadWatermark> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/read`,
    request(requireAccessToken(), "POST", messageId ? { messageId } : {}),
  );
  return toReadWatermark(parse(readWatermarkDtoSchema, raw));
}
```

- [ ] **Step 4: Implement queries and commands**

Create `Frontend/features/chat/server/queries.ts`:

```ts
import "server-only";

import { fetchChats, fetchMessages } from "./gateway";

export async function listChats() {
  return fetchChats();
}

export async function listMessagesPage(chatId: string, cursor?: string) {
  return fetchMessages(chatId, cursor);
}
```

Create `Frontend/features/chat/server/commands.ts`:

```ts
import "server-only";

import {
  patchMessage,
  postForward,
  postMarkRead,
  postMessage,
  postOpenDirect,
  removeMessage,
} from "./gateway";

export async function openDirect(participantId: string) {
  return postOpenDirect(participantId);
}

export async function sendText(chatId: string, body: string, replyToMessageId?: string) {
  return postMessage(chatId, body, replyToMessageId);
}

export async function editText(chatId: string, messageId: string, body: string) {
  return patchMessage(chatId, messageId, body);
}

export async function deleteText(chatId: string, messageId: string) {
  return removeMessage(chatId, messageId);
}

export async function forwardText(chatId: string, messageId: string, targetChatId: string) {
  return postForward(chatId, messageId, targetChatId);
}

export async function markChatRead(chatId: string, messageId?: string) {
  return postMarkRead(chatId, messageId);
}
```

- [ ] **Step 5: Run the server tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/server.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/chat/server Frontend/tests/chat/server.test.ts
git commit -m "feat(chat): add backend chat gateway, queries and commands"
```

---

### Task 3: Server actions with hidden bearer token

**Files:**
- Create: `Frontend/features/chat/actions/chats.ts`
- Test: `Frontend/tests/chat/actions.test.ts`

**Interfaces:**
- Consumes: `ActionResult`, `toActionError`, input schemas, queries/commands from Task 2.
- Produces: `listChatsAction`, `listMessagesAction`, `openDirectAction`, `sendMessageAction`, `editMessageAction`, `deleteMessageAction`, `forwardMessageAction`, `markReadAction`.

- [ ] **Step 1: Write the failing action tests**

Create `Frontend/tests/chat/actions.test.ts`:

```ts
import {
  deleteMessageAction,
  listMessagesAction,
  markReadAction,
  sendMessageAction,
} from "@/features/chat/actions/chats";
import { deleteText, markChatRead, sendText } from "@/features/chat/server/commands";
import { listMessagesPage } from "@/features/chat/server/queries";
import { AppError } from "@/shared/lib/errors";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/features/chat/server/queries", () => ({ listMessagesPage: jest.fn() }));
jest.mock("@/features/chat/server/commands", () => ({
  deleteText: jest.fn(),
  markChatRead: jest.fn(),
  sendText: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const message = {
  id: MESSAGE_ID,
  chatId: CHAT_ID,
  senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  type: "text" as const,
  body: "Hello",
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:05:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  media: null,
  mentions: [],
};

describe("chat actions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("validates input and returns domain messages without tokens", async () => {
    (sendText as jest.Mock).mockResolvedValue(message);

    const result = await sendMessageAction({ chatId: CHAT_ID, body: "Hello" });

    expect(result).toEqual({ ok: true, data: message });
    expect(JSON.stringify(result)).not.toContain("accessToken");
    expect(JSON.stringify(result)).not.toContain("refreshToken");
  });

  it("returns a validation error for empty bodies without calling the command", async () => {
    const result = await sendMessageAction({ chatId: CHAT_ID, body: "   " });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("VALIDATION");
    expect(sendText).not.toHaveBeenCalled();
  });

  it("surfaces unauthorized errors without token details", async () => {
    (listMessagesPage as jest.Mock).mockRejectedValue(
      new AppError("UNAUTHORIZED", "Authentication required", 401),
    );

    const result = await listMessagesAction({ chatId: CHAT_ID });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("UNAUTHORIZED");
      expect(JSON.stringify(result)).not.toContain("token");
    }
  });

  it("returns null for delete and the watermark for markRead", async () => {
    (deleteText as jest.Mock).mockResolvedValue(null);
    (markChatRead as jest.Mock).mockResolvedValue({
      chatId: CHAT_ID,
      lastReadMessageId: MESSAGE_ID,
      lastReadAt: null,
    });

    await expect(deleteMessageAction({ chatId: CHAT_ID, messageId: MESSAGE_ID })).resolves.toEqual({
      ok: true,
      data: null,
    });
    await expect(
      markReadAction({ chatId: CHAT_ID, messageId: MESSAGE_ID }),
    ).resolves.toMatchObject({ ok: true, data: { chatId: CHAT_ID } });
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/actions.test.ts`
Expected: FAIL — `@/features/chat/actions/chats` does not exist.

- [ ] **Step 3: Implement the actions**

Create `Frontend/features/chat/actions/chats.ts`:

```ts
"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";

import {
  deleteMessageInputSchema,
  editMessageInputSchema,
  forwardMessageInputSchema,
  listMessagesInputSchema,
  markReadInputSchema,
  openDirectInputSchema,
  sendMessageInputSchema,
} from "../contract/chat.inputs";
import type { Chat, Message, Paged, ReadWatermark } from "../domain/chat";
import {
  deleteText,
  editText,
  forwardText,
  markChatRead,
  openDirect,
  sendText,
} from "../server/commands";
import { listChats, listMessagesPage } from "../server/queries";

export async function listChatsAction(): Promise<ActionResult<Chat[]>> {
  try {
    return { ok: true, data: await listChats() };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function listMessagesAction(input: {
  chatId: string;
  cursor?: string;
}): Promise<ActionResult<Paged<Message>>> {
  try {
    const parsed = listMessagesInputSchema.parse(input);
    return { ok: true, data: await listMessagesPage(parsed.chatId, parsed.cursor) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function openDirectAction(input: {
  participantId: string;
}): Promise<ActionResult<Chat>> {
  try {
    const parsed = openDirectInputSchema.parse(input);
    return { ok: true, data: await openDirect(parsed.participantId) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function sendMessageAction(input: {
  chatId: string;
  body: string;
  replyToMessageId?: string;
}): Promise<ActionResult<Message>> {
  try {
    const parsed = sendMessageInputSchema.parse(input);
    return {
      ok: true,
      data: await sendText(parsed.chatId, parsed.body, parsed.replyToMessageId),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function editMessageAction(input: {
  chatId: string;
  messageId: string;
  body: string;
}): Promise<ActionResult<Message>> {
  try {
    const parsed = editMessageInputSchema.parse(input);
    return { ok: true, data: await editText(parsed.chatId, parsed.messageId, parsed.body) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function deleteMessageAction(input: {
  chatId: string;
  messageId: string;
}): Promise<ActionResult<null>> {
  try {
    const parsed = deleteMessageInputSchema.parse(input);
    return { ok: true, data: await deleteText(parsed.chatId, parsed.messageId) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function forwardMessageAction(input: {
  chatId: string;
  messageId: string;
  targetChatId: string;
}): Promise<ActionResult<Message>> {
  try {
    const parsed = forwardMessageInputSchema.parse(input);
    return {
      ok: true,
      data: await forwardText(parsed.chatId, parsed.messageId, parsed.targetChatId),
    };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function markReadAction(input: {
  chatId: string;
  messageId?: string;
}): Promise<ActionResult<ReadWatermark>> {
  try {
    const parsed = markReadInputSchema.parse(input);
    return { ok: true, data: await markChatRead(parsed.chatId, parsed.messageId) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
```

- [ ] **Step 4: Run the action tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/actions.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/actions/chats.ts Frontend/tests/chat/actions.test.ts
git commit -m "feat(chat): add server actions for direct chats and messages"
```

---

### Task 4: Client store, polling transport, provider, and hooks

**Files:**
- Create: `Frontend/features/chat/client/chat-store.ts`
- Create: `Frontend/features/chat/client/polling-transport.ts`
- Create: `Frontend/features/chat/client/chat-sync-provider.tsx`
- Create: `Frontend/features/chat/client/hooks.ts`
- Test: `Frontend/tests/chat/client.test.ts`

**Interfaces:**
- Consumes: actions from Task 3, domain `mergeMessages`, `shared/client/socket`.
- Produces: `useChatStore`, `createPollingTransport`, `ChatSyncProvider`, `useChats`, `useMessages`, `useChatActions`.

- [ ] **Step 1: Write the failing client tests**

Create `Frontend/tests/chat/client.test.ts`:

```ts
import { act, renderHook } from "@testing-library/react";
import { createPollingTransport } from "@/features/chat/client/polling-transport";
import { useChatStore } from "@/features/chat/client/chat-store";
import { listChatsAction, listMessagesAction, sendMessageAction } from "@/features/chat/actions/chats";

jest.mock("@/features/chat/actions/chats", () => ({
  listChatsAction: jest.fn(),
  listMessagesAction: jest.fn(),
  sendMessageAction: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const makeMessage = (id: string, body: string) => ({
  id,
  chatId: CHAT_ID,
  senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  type: "text" as const,
  body,
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:05:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  media: null,
  mentions: [],
});

describe("chat client", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useChatStore.setState({
      chats: [],
      messagesByChat: {},
      cursorByChat: {},
      selectedChatRoom: null,
      previousChatRoom: null,
      watermarkByChat: {},
    });
  });

  it("replaces an optimistic message when the transport receives the server copy", async () => {
    (sendMessageAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { ...makeMessage(MESSAGE_ID, "Hello"), clientId: "client-1" },
    });
    act(() => {
      useChatStore.getState().upsertMessage(CHAT_ID, {
        ...makeMessage("client-1", "Hello"),
        clientId: "client-1",
      });
    });

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    transport.emit("message:sent", {
      chatId: CHAT_ID,
      body: "Hello",
      senderId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
      clientId: "client-1",
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(useChatStore.getState().messagesByChat[CHAT_ID].map((m) => m.id)).toEqual([MESSAGE_ID]);
    transport.disconnect();
  });

  it("keeps last-good history when polling fails", async () => {
    (listMessagesAction as jest.Mock).mockResolvedValue({ ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } });
    (listChatsAction as jest.Mock).mockResolvedValue({ ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } });
    act(() => {
      useChatStore.getState().upsertMessage(CHAT_ID, makeMessage(MESSAGE_ID, "Hello"));
    });

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    await transport.pollNow();

    expect(useChatStore.getState().messagesByChat[CHAT_ID]).toHaveLength(1);
    transport.disconnect();
  });

  it("stores chats and cursor from successful polls", async () => {
    const chat = {
      id: CHAT_ID,
      type: "direct" as const,
      visibility: null,
      description: null,
      title: null,
      unreadCount: 1,
      participants: [],
      createdAt: "2026-11-28T10:00:00.000Z",
      updatedAt: "2026-11-28T10:05:00.000Z",
    };
    (listChatsAction as jest.Mock).mockResolvedValue({ ok: true, data: [chat] });
    (listMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [makeMessage(MESSAGE_ID, "Hello")], nextCursor: "cursor-2" },
    });
    act(() => useChatStore.getState().setSelectedChat(chat));

    const transport = createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 });
    await transport.pollNow();

    expect(useChatStore.getState().chats).toEqual([chat]);
    expect(useChatStore.getState().cursorByChat[CHAT_ID]).toBe("cursor-2");
    const { result } = renderHook(() => useChatStore((s) => s.chats));
    expect(result.current).toEqual([chat]);
    transport.disconnect();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/client.test.ts`
Expected: FAIL — client modules do not exist.

- [ ] **Step 3: Implement the chat store**

Create `Frontend/features/chat/client/chat-store.ts`:

```ts
"use client";

import { create } from "zustand";

import { mergeMessages, type Chat, type Message, type ReadWatermark } from "../domain/chat";

type ChatStore = {
  chats: Chat[];
  selectedChatRoom: Chat | null;
  previousChatRoom: Chat | null;
  messagesByChat: Record<string, Message[]>;
  cursorByChat: Record<string, string | null>;
  watermarkByChat: Record<string, ReadWatermark>;
  setChats: (chats: Chat[]) => void;
  setSelectedChat: (chat: Chat | null) => void;
  setMessages: (chatId: string, messages: Message[]) => void;
  prependMessages: (chatId: string, older: Message[]) => void;
  upsertMessage: (chatId: string, message: Message) => void;
  removeMessage: (chatId: string, messageId: string) => void;
  setCursor: (chatId: string, cursor: string | null) => void;
  setWatermark: (watermark: ReadWatermark) => void;
  getChat: (chatId: string) => Chat | undefined;
  getMessages: (chatId: string) => Message[];
};

export const useChatStore = create<ChatStore>((set, get) => ({
  chats: [],
  selectedChatRoom: null,
  previousChatRoom: null,
  messagesByChat: {},
  cursorByChat: {},
  watermarkByChat: {},
  setChats: (chats) => set({ chats }),
  setSelectedChat: (chat) =>
    set((state) => ({ previousChatRoom: state.selectedChatRoom, selectedChatRoom: chat })),
  setMessages: (chatId, messages) =>
    set((state) => ({
      messagesByChat: { ...state.messagesByChat, [chatId]: mergeMessages([], messages) },
    })),
  prependMessages: (chatId, older) =>
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: mergeMessages(state.messagesByChat[chatId] ?? [], older),
      },
    })),
  upsertMessage: (chatId, message) =>
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: mergeMessages(state.messagesByChat[chatId] ?? [], [message]),
      },
    })),
  removeMessage: (chatId, messageId) =>
    set((state) => ({
      messagesByChat: {
        ...state.messagesByChat,
        [chatId]: (state.messagesByChat[chatId] ?? []).filter((m) => m.id !== messageId),
      },
    })),
  setCursor: (chatId, cursor) =>
    set((state) => ({ cursorByChat: { ...state.cursorByChat, [chatId]: cursor } })),
  setWatermark: (watermark) =>
    set((state) => ({ watermarkByChat: { ...state.watermarkByChat, [watermark.chatId]: watermark } })),
  getChat: (chatId) => get().chats.find((chat) => chat.id === chatId),
  getMessages: (chatId) => get().messagesByChat[chatId] ?? [],
}));
```

- [ ] **Step 4: Implement the polling transport**

Create `Frontend/features/chat/client/polling-transport.ts`:

```ts
"use client";

import { getSocket, type SocketTransport } from "@/shared/client/socket";

import { listChatsAction, listMessagesAction, sendMessageAction } from "../actions/chats";
import { mergeMessages, type Message } from "../domain/chat";
import { useChatStore } from "./chat-store";

export type PollingTransport = SocketTransport & {
  pollNow: () => Promise<void>;
  pollChatNow: () => Promise<void>;
  pollListNow: () => Promise<void>;
};

export function createPollingTransport(options: {
  chatIntervalMs?: number;
  listIntervalMs?: number;
} = {}): PollingTransport {
  const listeners = new Map<"message:receive", Set<(payload: Message) => void>>();
  const chatTimer = options.chatIntervalMs ?? 5000;
  const listTimer = options.listIntervalMs ?? 15000;
  let chatHandle: ReturnType<typeof setInterval> | null = null;
  let listHandle: ReturnType<typeof setInterval> | null = null;
  let chatPolling = false;
  let listPolling = false;

  const notify = (message: Message) => {
    for (const handler of listeners.get("message:receive") ?? []) handler(message);
  };

  const pollChatNow = async () => {
    if (chatPolling) return;
    chatPolling = true;
    try {
      const chatId = useChatStore.getState().selectedChatRoom?.id;
      if (!chatId) return;
      const result = await listMessagesAction({ chatId });
      if (!result.ok) return;
      const previous = useChatStore.getState().getMessages(chatId);
      const hadHistory = previous.length > 0;
      const merged = mergeMessages(previous, result.data.items);
      useChatStore.getState().setMessages(chatId, merged);
      useChatStore.getState().setCursor(chatId, result.data.nextCursor);
      if (!hadHistory) return;
      const before = new Map(previous.map((message) => [message.id, message]));
      for (const message of merged) {
        const old = before.get(message.id);
        if (
          !old ||
          old.editedAt !== message.editedAt ||
          old.deletedAt !== message.deletedAt ||
          old.readAt !== message.readAt
        ) {
          notify(message);
        }
      }
    } finally {
      chatPolling = false;
    }
  };

  const pollListNow = async () => {
    if (listPolling) return;
    listPolling = true;
    try {
      const result = await listChatsAction();
      if (result.ok) useChatStore.getState().setChats(result.data);
    } finally {
      listPolling = false;
    }
  };

  const pollNow = async () => {
    await Promise.all([pollChatNow(), pollListNow()]);
  };

  return {
    connect: () => {
      if (!chatHandle) chatHandle = setInterval(() => void pollChatNow(), chatTimer);
      if (!listHandle) listHandle = setInterval(() => void pollListNow(), listTimer);
    },
    disconnect: () => {
      if (chatHandle) clearInterval(chatHandle);
      if (listHandle) clearInterval(listHandle);
      chatHandle = null;
      listHandle = null;
    },
    emit: (event, payload) => {
      if (event !== "message:sent") return;
      void sendMessageAction({ chatId: payload.chatId, body: payload.body }).then((result) => {
        if (!result.ok) {
          for (const message of useChatStore.getState().getMessages(payload.chatId)) {
            if (message.clientId === payload.clientId) {
              useChatStore.getState().removeMessage(payload.chatId, message.id);
            }
          }
          return;
        }
        const message: Message = { ...result.data, clientId: payload.clientId };
        useChatStore.getState().upsertMessage(payload.chatId, message);
        notify(message);
      });
    },
    on: (event, handler) => {
      if (event !== "message:receive") return () => undefined;
      const set = listeners.get(event) ?? new Set();
      const listener = handler as (payload: Message) => void;
      set.add(listener);
      listeners.set(event, set);
      return () => set.delete(listener);
    },
    pollNow,
    pollChatNow,
    pollListNow,
  };
}

export function getChatSocket(): PollingTransport {
  return getSocket() as PollingTransport;
}
```

- [ ] **Step 5: Implement the provider and hooks**

Create `Frontend/features/chat/client/chat-sync-provider.tsx`:

```tsx
"use client";

import { useEffect } from "react";

import { setSocketTransport } from "@/shared/client/socket";

import { markReadAction } from "../actions/chats";
import { createPollingTransport } from "./polling-transport";
import { useChatStore } from "./chat-store";

export function ChatSyncProvider({ children }: { children: React.ReactNode }) {
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);

  useEffect(() => {
    const transport = createPollingTransport();
    setSocketTransport(transport);
    transport.connect();
    const onFocus = () => {
      void transport.pollNow().then(async () => {
        const activeId = useChatStore.getState().selectedChatRoom?.id;
        if (!activeId) return;
        const messages = useChatStore.getState().getMessages(activeId);
        const result = await markReadAction({ chatId: activeId, messageId: messages.at(-1)?.id });
        if (result.ok) useChatStore.getState().setWatermark(result.data);
      });
    };
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      transport.disconnect();
      setSocketTransport(createPollingTransport());
    };
  }, [chatId]);

  return <>{children}</>;
}
```

Create `Frontend/features/chat/client/hooks.ts`:

```ts
"use client";

import { useCallback, useEffect } from "react";

import type { SessionUser } from "@/shared/lib/session";
import { useSession } from "@/shared/client/session";
import { getSocket } from "@/shared/client/socket";

import { listChatsAction, listMessagesAction, markReadAction } from "../actions/chats";
import type { Chat, Message, Paged } from "../domain/chat";
import { useChatStore } from "./chat-store";

export function useChats(): Chat[] {
  const chats = useChatStore((state) => state.chats);
  useEffect(() => {
    void listChatsAction().then((result) => {
      if (result.ok) useChatStore.getState().setChats(result.data);
    });
  }, []);
  return chats;
}

export function useMessages(chatId?: string): Message[] {
  return useChatStore((state) => (chatId ? state.messagesByChat[chatId] ?? [] : []));
}

function optimisticMessage(chatId: string, body: string, senderId: string): Message {
  const clientId = `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return {
    id: clientId,
    clientId,
    chatId,
    senderId,
    type: "text",
    body,
    replyToMessageId: null,
    forwardedFromChatId: null,
    forwardedFromMessageId: null,
    forwardedFromTitle: null,
    editedAt: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    readAt: null,
    pinnedAt: null,
    pinExpiresAt: null,
    media: null,
    mentions: [],
  };
}

export function useChatActions(session?: SessionUser | null) {
  const contextSession = useSession();
  const viewer = session ?? contextSession;

  const sendMessage = useCallback(
    async (chatId: string, body: string) => {
      const message = optimisticMessage(chatId, body, viewer?.id ?? "");
      useChatStore.getState().upsertMessage(chatId, message);
      getSocket().emit("message:sent", {
        chatId,
        body,
        senderId: message.senderId,
        clientId: message.clientId as string,
      });
    },
    [viewer?.id],
  );

  const loadOlder = useCallback(async (chatId: string) => {
    const cursor = useChatStore.getState().cursorByChat[chatId];
    if (!cursor) return;
    const result: { ok: boolean; data?: Paged<Message> } = await listMessagesAction({ chatId, cursor });
    if (result.ok && result.data) {
      useChatStore.getState().prependMessages(chatId, result.data.items);
      useChatStore.getState().setCursor(chatId, result.data.nextCursor);
    }
  }, []);

  const markRead = useCallback(async (chatId: string, messageId?: string) => {
    const result = await markReadAction({ chatId, messageId });
    if (result.ok) useChatStore.getState().setWatermark(result.data);
  }, []);

  return { sendMessage, loadOlder, markRead };
}
```

- [ ] **Step 6: Run the client tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/client.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add Frontend/features/chat/client Frontend/tests/chat/client.test.ts
git commit -m "feat(chat): add UUID chat store and polling socket transport"
```

---

### Task 5: Public API, session wiring, sidebar, and history rendering

**Files:**
- Create: `Frontend/features/chat/index.ts`
- Create: `Frontend/features/chat/index.server.ts`
- Modify: `Frontend/app/page.tsx`
- Modify: `Frontend/types/user.ts` (string UUID viewer id)
- Modify: `Frontend/components/SideBar/ChatsList.tsx`
- Modify: `Frontend/components/Chats/ChatLayout.tsx`
- Modify: `Frontend/components/Chats/Message/Message.tsx` (type-only context update)
- Modify: `Frontend/provider/MessageProvider/MessageProvider.ts`
- Test: `Frontend/tests/components/SideBar/ChatsList.test.tsx`
- Test: `Frontend/tests/auth/home-hydration.test.tsx`
- Test: `Frontend/tests/components/Chats/ChatLayout.test.tsx`

**Interfaces:**
- Consumes: Task 4 store/hooks and Task 1 domain helpers.
- Produces: `@/features/chat` public API; `SessionContext` provider on the home page.

- [ ] **Step 1: Write the failing sidebar test**

Replace `Frontend/tests/components/SideBar/ChatsList.test.tsx` with:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";

import ChatList from "@/components/SideBar/ChatsList";

const setSelectedChat = jest.fn();

jest.mock("@/features/chat", () => ({
  useChats: jest.fn(),
  useChatStore: jest.fn((selector: (state: unknown) => unknown) =>
    selector({
      chats: [],
      selectedChatRoom: null,
      messagesByChat: {},
      setSelectedChat,
    }),
  ),
  displayNameFor: jest.fn(() => "John Doe"),
  isTombstone: jest.fn(() => false),
}));
jest.mock("@/shared/client/session", () => ({ useSession: jest.fn(() => ({ id: "viewer-1" })) }));
jest.mock("../../../components/SideBar/Avatar", () => ({
  __esModule: true,
  default: ({ name }: { name: string }) => <div data-testid={`avatar-mock-${name}`}>Avatar</div>,
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const chats = [
  {
    id: CHAT_ID,
    type: "direct" as const,
    visibility: null,
    description: null,
    title: null,
    unreadCount: 2,
    participants: [],
    createdAt: "2026-11-28T10:00:00.000Z",
    updatedAt: "2026-11-28T10:30:00.000Z",
  },
];

describe("ChatList", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const { useChats } = jest.requireMock("@/features/chat") as { useChats: jest.Mock };
    useChats.mockReturnValue(chats);
  });

  it("renders backend chat data and selects by UUID", () => {
    render(<ChatList />);

    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText("2026-11-28T10:30:00.000Z")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    fireEvent.click(screen.getByText("John Doe"));
    expect(setSelectedChat).toHaveBeenCalledWith(chats[0]);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/components/SideBar/ChatsList.test.tsx`
Expected: FAIL — component still imports legacy store; mocked public API is unused.

- [ ] **Step 3: Create the public API**

Create `Frontend/features/chat/index.ts`:

```ts
export { useChats, useMessages, useChatActions } from "./client/hooks";
export { useChatStore } from "./client/chat-store";
export { ChatSyncProvider } from "./client/chat-sync-provider";
export { createPollingTransport } from "./client/polling-transport";
export {
  displayNameFor,
  isTombstone,
  mergeMessages,
  nextCursorFrom,
} from "./domain/chat";
export type {
  Chat,
  ChatParticipant,
  ChatType,
  Message,
  MessageKind,
  MessageMedia,
  MessageMention,
  Paged,
  ReadWatermark,
} from "./domain/chat";
export {
  deleteMessageAction,
  editMessageAction,
  forwardMessageAction,
  listChatsAction,
  listMessagesAction,
  markReadAction,
  openDirectAction,
  sendMessageAction,
} from "./actions/chats";
```

Create `Frontend/features/chat/index.server.ts`:

```ts
export { listChats, listMessagesPage } from "./server/queries";
export {
  deleteText,
  editText,
  forwardText,
  markChatRead,
  openDirect,
  sendText,
} from "./server/commands";
```

- [ ] **Step 4: Wire session and sync provider into the home page**

In `Frontend/app/page.tsx`, add imports:

```tsx
import { ChatSyncProvider } from "@/features/chat";
import { SessionContext } from "@/shared/client/session";
import type { SessionUser } from "@/shared/lib/session";
```

Add viewer state and set it in `getUser`:

```tsx
const [viewer, setViewer] = useState<SessionUser | null>(null);
```

Replace the `setWhoAmI({...})` call with:

```tsx
    setViewer(result.data);
    setWhoAmI({
      user: {
        id: result.data.id,
        userType: "user",
      },
    });
```

Replace the returned wrapper with:

```tsx
  return (
    <SessionContext.Provider value={viewer}>
      <ChatSyncProvider>
        <div className={`min-w-screen flex max-h-screen max-w-full ${darkMode && "dark"} `}>
          {showContacts ? (
            <ContactsSideBar {...sideBarProp} />
          ) : showGlobalSearch ? (
            <GlobalSearchSideBar {...sideBarProp} />
          ) : (
            <SideBar {...sideBarProp} />
          )}
          <Settings />
          <ChatRoom />
        </div>
      </ChatSyncProvider>
    </SessionContext.Provider>
  );
```

In `Frontend/types/user.ts`, change only the viewer id type so no numeric cast is needed:

```ts
export type WhoAmI = {
  user: {
    id: string;
    userType: string;
  };
};
```

In `Frontend/tests/auth/home-hydration.test.tsx`, add a chat-slice mock and keep the UUID assertion unchanged:

```ts
jest.mock("@/features/chat", () => ({
  ChatSyncProvider: ({ children }: { children: React.ReactNode }) => children,
}));
```

- [ ] **Step 5: Replace the sidebar chat list implementation**

Replace `Frontend/components/SideBar/ChatsList.tsx` entirely with:

```tsx
"use client";

import { displayNameFor, isTombstone, useChatStore, useChats } from "@/features/chat";
import { useSession } from "@/shared/client/session";
import Avatar from "./Avatar";

const ChatList = () => {
  const chats = useChats();
  const session = useSession();
  const setSelectedChat = useChatStore((state) => state.setSelectedChat);
  const messagesByChat = useChatStore((state) => state.messagesByChat);

  return (
    <div className="custom-scrollbar max-h-screen space-y-4 overflow-y-auto p-2">
      {chats.map((chat) => {
        const messages = messagesByChat[chat.id] ?? [];
        const preview = messages.at(-1);
        return (
          <div
            key={chat.id}
            className="flex cursor-pointer items-center rounded-lg bg-[#f3f3f3] p-3 shadow-sm hover:bg-[#e9e9e9] dark:bg-[#212121] dark:hover:bg-[#3b3b3b]"
            onClick={() => setSelectedChat(chat)}
          >
            <div className="rounded-full object-cover" data-test="chatList-chat-avatar">
              <Avatar name={displayNameFor(chat, session?.id ?? "")} />
            </div>
            <div className="ml-4 flex-grow">
              <div className="flex items-center justify-between">
                <h3
                  className="text-lg font-semibold text-black dark:text-white"
                  data-test="chatList-chat-name"
                >
                  {displayNameFor(chat, session?.id ?? "")}
                </h3>
                <span
                  className="text-xs text-gray-400 dark:text-gray-500"
                  data-test="chatList-chat-lastSeen"
                >
                  {chat.updatedAt}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <p
                  className="max-w-36 truncate text-sm text-gray-400 dark:text-gray-400"
                  data-test="chatList-chat-lastMessage"
                >
                  {preview ? (isTombstone(preview) ? "Deleted message" : preview.body) : ""}
                </p>
                <div className="flex min-w-7 items-center space-x-1">
                  {chat.unreadCount > 0 ? (
                    <span
                      className="ml-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#04be2d] text-xs font-semibold text-white dark:bg-blue-500 dark:text-white"
                      data-test="chatList-chat-unReadCount"
                    >
                      {chat.unreadCount}
                    </span>
                  ) : (
                    <span data-test="chatList-chat-lastMessageStatus">✔️</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ChatList;
```

- [ ] **Step 6: Write the failing history-rendering test**

Create `Frontend/tests/components/Chats/ChatLayout.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";

import ChatLayout from "@/components/Chats/ChatLayout";
import { useChatStore } from "@/features/chat/client/chat-store";

const loadOlder = jest.fn();

jest.mock("@/features/chat", () => ({
  isTombstone: jest.fn((message: { deletedAt: string | null }) => message.deletedAt !== null),
  useChatActions: jest.fn(() => ({ loadOlder })),
  useMessages: jest.fn(),
  useChatStore: jest.fn((selector: (state: unknown) => unknown) =>
    selector({
      selectedChatRoom: { id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" },
      cursorByChat: { "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b": "cursor-2" },
    }),
  ),
}));
jest.mock("@/shared/client/session", () => ({ useSession: jest.fn(() => ({ id: "viewer-1" })) }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

describe("ChatLayout", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useChatStore.setState({ selectedChatRoom: { id: CHAT_ID } });
  });

  it("maps backend media into presentational fields and offers older-page loading", () => {
    const { useMessages } = jest.requireMock("@/features/chat") as { useMessages: jest.Mock };
    useMessages.mockReturnValue([
      {
        id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
        chatId: CHAT_ID,
        senderId: "viewer-1",
        type: "media",
        body: null,
        replyToMessageId: null,
        forwardedFromChatId: null,
        forwardedFromMessageId: null,
        forwardedFromTitle: null,
        editedAt: null,
        deletedAt: null,
        createdAt: "2026-11-28T10:05:00.000Z",
        readAt: null,
        pinnedAt: null,
        pinExpiresAt: null,
        media: {
          mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
          kind: "document",
          contentType: "application/pdf",
          sizeBytes: 1024,
          caption: "notes.pdf",
          durationMs: null,
          width: null,
          height: null,
          downloadUrl: "https://cdn.test/notes.pdf",
          expiresAt: "2026-11-29T10:05:00.000Z",
        },
        mentions: [],
      },
    ]);

    render(<ChatLayout />);

    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
    expect(screen.getByText("Load older messages")).toBeInTheDocument();
  });
});
```

- [ ] **Step 7: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/components/Chats/ChatLayout.test.tsx`
Expected: FAIL — `ChatLayout` still renders legacy numeric chat messages.

- [ ] **Step 8: Replace history rendering**

Replace `Frontend/provider/MessageProvider/MessageProvider.ts` with:

```ts
import { createContext, useContext } from "react";

import type { MessageType } from "@/types/Message";

export type MessageViewContext = MessageType & {
  id: string;
  chatId: string;
};

export const MessageContext = createContext<MessageViewContext | undefined>(undefined);

export function useMessageContext() {
  const context = useContext(MessageContext);
  if (!context) throw new Error("useMessageContext must be used within a MessageProvider");
  return context;
}
```

In `Frontend/components/Chats/Message/Message.tsx`, make a type-only change so the provider carries the full view context; do not alter its JSX:

```ts
import { MessageContext, type MessageViewContext } from "@/provider/MessageProvider/MessageProvider";

type MessageProps = PropsWithChildren & {
    message: MessageViewContext;
};
```

Replace `Frontend/components/Chats/ChatLayout.tsx` with:

```tsx
"use client";

import { Message } from "@/components/Chats/Message/Message";
import { MessageCreatedAt } from "./Message/MessageCreatedAt";
import MessageFile from "./Message/MessageFile";
import { MessageImage } from "./Message/MessageImage";
import { MessageText } from "./Message/MessageText";
import { MessageVideo } from "./Message/MessageVideo";
import { VoiceMessage } from "@/components/Chats/Message/VoiceMessage";
import { isTombstone, useChatActions, useChatStore, useMessages } from "@/features/chat";
import { useSession } from "@/shared/client/session";
import type { MessageType } from "@/types/Message";

function presentationalFields(message: {
  body: string | null;
  createdAt: string;
  media: {
    kind: string;
    sizeBytes: number;
    caption: string | null;
    downloadUrl: string;
  } | null;
}): MessageType {
  const base: MessageType = {
    text: message.body ?? "",
    createdAt: message.createdAt,
    type: "message",
  };
  const media = message.media;
  if (!media) return base;

  const name = media.caption ?? "file";
  const size = `${media.sizeBytes} bytes`;
  if (media.kind === "image" || media.kind === "sticker" || media.kind === "gif") {
    return { ...base, imageUrl: [media.downloadUrl], name, size };
  }
  if (media.kind === "video") return { ...base, videoUrl: [media.downloadUrl], name, size };
  if (media.kind === "voice_note") return { ...base, audioUrl: media.downloadUrl, name, size };
  return { ...base, documentUrl: media.downloadUrl, name, size };
}

function ChatLayout() {
  const session = useSession();
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const cursor = useChatStore((state) => (chatId ? state.cursorByChat[chatId] ?? null : null));
  const messages = useMessages(chatId ?? undefined);
  const { loadOlder } = useChatActions();

  return (
    <div className="mb-60 max-h-[85vh] w-full overflow-y-scroll px-5 transition-all duration-300 ease-in scrollbar scrollbar-track-transparent scrollbar-thumb-[rgba(0,0,0,0.35)]">
      {chatId && cursor && (
        <button
          type="button"
          className="p-2 text-sm text-blue-500"
          onClick={() => void loadOlder(chatId)}
        >
          Load older messages
        </button>
      )}
      {messages.map((message) => (
        <div
          className={`container ${
            message.senderId === session?.id ? "ml-auto" : "mr-auto"
          } w-1/2 px-5 lg:w-1/3`}
          key={message.id}
        >
          {isTombstone(message) ? (
            <p className="text-sm text-gray-400">Deleted message</p>
          ) : (
            <Message message={{ id: message.id, chatId: message.chatId, ...presentationalFields(message) }}>
              <MessageImage />
              <MessageVideo />
              <VoiceMessage />
              <MessageFile />
              <MessageText />
              <MessageCreatedAt />
            </Message>
          )}
        </div>
      ))}
    </div>
  );
}

export default ChatLayout;
```

`Message.tsx` already provides `MessageContext` from its `message` prop; do not add a second provider in `ChatLayout`. The single `MessageType` object carries the media fields consumed by `MessageImage`, `MessageVideo`, `VoiceMessage`, and `MessageFile`.

- [ ] **Step 9: Run the Task 5 tests and typecheck**

Run: `cd Frontend && npm test -- --runInBand --silent tests/components/SideBar/ChatsList.test.tsx tests/components/Chats/ChatLayout.test.tsx tests/auth/home-hydration.test.tsx && npm run typecheck`
Expected: all three tests and `npm run typecheck` pass.

- [ ] **Step 10: Commit**

```bash
git add Frontend/features/chat/index.ts Frontend/features/chat/index.server.ts \
  Frontend/app/page.tsx Frontend/types/user.ts \
  Frontend/components/SideBar/ChatsList.tsx Frontend/components/Chats/ChatLayout.tsx \
  Frontend/components/Chats/Message/Message.tsx \
  Frontend/provider/MessageProvider/MessageProvider.ts \
  Frontend/tests/components/SideBar/ChatsList.test.tsx \
  Frontend/tests/components/Chats/ChatLayout.test.tsx \
  Frontend/tests/auth/home-hydration.test.tsx
git commit -m "feat(chat): wire backend chat list and history into existing UI"
```

---

### Task 6: Message write flows and read receipts

**Files:**
- Modify: `Frontend/features/chat/client/hooks.ts`
- Modify: `Frontend/components/Chats/InputMessage/InputMessageButtons.tsx`
- Modify: `Frontend/components/Chats/InputMessage/UploadingAlert.tsx`
- Modify: `Frontend/components/Chats/InputMessage/StickersGifs.tsx`
- Modify: `Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx`
- Modify: `Frontend/components/Chats/Message/EditMessage.tsx`
- Modify: `Frontend/components/Chats/Message/DeleteMessage.tsx`
- Modify: `Frontend/components/Chats/Message/ForwardMessage.tsx`
- Modify: `Frontend/components/Chats/ChatRoom.tsx`
- Test: `Frontend/tests/chat/write-flows.test.tsx`

**Interfaces:**
- Consumes: `useChatStore`, `useChatActions`, public actions from Task 5.
- Produces: `useChatActions` gains `editMessage`, `deleteMessage`, `forwardMessage`; read watermark updates on open.

- [ ] **Step 1: Write the failing write-flow test**

Create `Frontend/tests/chat/write-flows.test.tsx`:

```tsx
import { act, renderHook } from "@testing-library/react";
import { useChatActions } from "@/features/chat/client/hooks";
import {
  deleteMessageAction,
  editMessageAction,
  forwardMessageAction,
  sendMessageAction,
} from "@/features/chat/actions/chats";
import { useChatStore } from "@/features/chat/client/chat-store";
import { createPollingTransport } from "@/features/chat/client/polling-transport";
import {
  createDisconnectedTransport,
  setSocketTransport,
} from "@/shared/client/socket";

jest.mock("@/shared/client/session", () => ({ useSession: jest.fn(() => ({ id: "viewer-1" })) }));
jest.mock("@/features/chat/actions/chats", () => ({
  listChatsAction: jest.fn(),
  listMessagesAction: jest.fn(),
  markReadAction: jest.fn(),
  deleteMessageAction: jest.fn(),
  sendMessageAction: jest.fn(),
  editMessageAction: jest.fn(),
  forwardMessageAction: jest.fn(),
}));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";

describe("chat write flows", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setSocketTransport(
      createPollingTransport({ chatIntervalMs: 100000, listIntervalMs: 100000 }),
    );
    useChatStore.setState({ messagesByChat: {}, chats: [], cursorByChat: {}, watermarkByChat: {} });
  });

  afterAll(() => {
    setSocketTransport(createDisconnectedTransport());
  });

  it("optimistically adds a message and rolls back when send fails", async () => {
    (sendMessageAction as jest.Mock).mockResolvedValue({ ok: false, error: { code: "HTTP_ERROR", message: "failed" } });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.sendMessage(CHAT_ID, "Hello");
    });

    expect(useChatStore.getState().messagesByChat[CHAT_ID]).toEqual([]);
  });

  it("replaces an edited message from the action result", async () => {
    const edited = {
      id: MESSAGE_ID,
      chatId: CHAT_ID,
      senderId: "viewer-1",
      type: "text",
      body: "Edited",
      replyToMessageId: null,
      forwardedFromChatId: null,
      forwardedFromMessageId: null,
      forwardedFromTitle: null,
      editedAt: "2026-11-28T10:10:00.000Z",
      deletedAt: null,
      createdAt: "2026-11-28T10:05:00.000Z",
      readAt: null,
      pinnedAt: null,
      pinExpiresAt: null,
      media: null,
      mentions: [],
    };
    (editMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: edited });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.editMessage(CHAT_ID, MESSAGE_ID, "Edited");
    });

    expect(useChatStore.getState().getMessages(CHAT_ID)[0].body).toBe("Edited");
  });

  it("forwards into a UUID target chat", async () => {
    const forwarded = {
      id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81",
      chatId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7d",
      senderId: "viewer-1",
      type: "text",
      body: "Hello",
      replyToMessageId: null,
      forwardedFromChatId: CHAT_ID,
      forwardedFromMessageId: MESSAGE_ID,
      forwardedFromTitle: null,
      editedAt: null,
      deletedAt: null,
      createdAt: "2026-11-28T10:12:00.000Z",
      readAt: null,
      pinnedAt: null,
      pinExpiresAt: null,
      media: null,
      mentions: [],
    };
    (forwardMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: forwarded });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.forwardMessage(CHAT_ID, MESSAGE_ID, forwarded.chatId);
    });

    expect(useChatStore.getState().getMessages(forwarded.chatId)[0].forwardedFromChatId).toBe(CHAT_ID);
    expect(forwardMessageAction).toHaveBeenCalledWith({
      chatId: CHAT_ID,
      messageId: MESSAGE_ID,
      targetChatId: forwarded.chatId,
    });
  });

  it("turns a deleted message into a visible tombstone", async () => {
    (deleteMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    useChatStore.getState().upsertMessage(CHAT_ID, {
      id: MESSAGE_ID,
      chatId: CHAT_ID,
      senderId: "viewer-1",
      type: "text",
      body: "Hello",
      replyToMessageId: null,
      forwardedFromChatId: null,
      forwardedFromMessageId: null,
      forwardedFromTitle: null,
      editedAt: null,
      deletedAt: null,
      createdAt: "2026-11-28T10:05:00.000Z",
      readAt: null,
      pinnedAt: null,
      pinExpiresAt: null,
      media: null,
      mentions: [],
    });
    const { result } = renderHook(() => useChatActions(null));

    await act(async () => {
      await result.current.deleteMessage(CHAT_ID, MESSAGE_ID);
    });

    expect(useChatStore.getState().getMessages(CHAT_ID)[0].body).toBeNull();
    expect(useChatStore.getState().getMessages(CHAT_ID)[0].deletedAt).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/write-flows.test.tsx`
Expected: FAIL — `editMessage`/`forwardMessage`/`deleteMessage` are not exported by `useChatActions`, and no transport is installed yet.

- [ ] **Step 3: Extend `useChatActions`**

In `Frontend/features/chat/client/hooks.ts`, replace imports from actions with:

```ts
import {
  deleteMessageAction,
  editMessageAction,
  forwardMessageAction,
  listChatsAction,
  listMessagesAction,
  markReadAction,
  sendMessageAction,
} from "../actions/chats";
```

Replace the return statement of `useChatActions` with:

```ts
  const editMessage = useCallback(
    async (chatId: string, messageId: string, body: string) => {
      const result = await editMessageAction({ chatId, messageId, body });
      if (result.ok) useChatStore.getState().upsertMessage(chatId, result.data);
      return result;
    },
    [],
  );

  const deleteMessage = useCallback(async (chatId: string, messageId: string) => {
    const result = await deleteMessageAction({ chatId, messageId });
    if (result.ok) {
      const message = useChatStore.getState().getMessages(chatId).find((m) => m.id === messageId);
      if (message) {
        useChatStore
          .getState()
          .upsertMessage(chatId, { ...message, body: null, deletedAt: new Date().toISOString() });
      }
    }
    return result;
  }, []);

  const forwardMessage = useCallback(
    async (chatId: string, messageId: string, targetChatId: string) => {
      const result = await forwardMessageAction({ chatId, messageId, targetChatId });
      if (result.ok) useChatStore.getState().upsertMessage(result.data.chatId, result.data);
      return result;
    },
    [],
  );

  return { sendMessage, loadOlder, markRead, editMessage, deleteMessage, forwardMessage };
```

- [ ] **Step 4: Wire the text input**

Replace `Frontend/components/Chats/InputMessage/InputMessageButtons.tsx` with:

```tsx
"use client";

import { SendMsIcon } from "@/utils/icons";
import { useInputTextMessage, useIsRecording } from "@/store/inputMessage";
import VoiceNoteHandler from "@/components/Chats/InputMessage/VoiceNoteHandler";
import { useChatActions, useChatStore } from "@/features/chat";

function InputMessageButtons() {
  const { textMessage, setTextMessage } = useInputTextMessage();
  const { isRecording } = useIsRecording();
  const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
  const { sendMessage } = useChatActions();

  function handleOnSendMesage(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!selectedChatRoom) return;
    void sendMessage(selectedChatRoom.id, textMessage);
    setTextMessage("");
  }

  return (
    <>
      {isRecording === false && textMessage !== "" ? (
        <button
          className="rounded-full bg-blue-700 p-3 text-white transition-colors duration-200 hover:bg-blue-800"
          data-testid="sendMsIcon"
          onClick={handleOnSendMesage}
        >
          <SendMsIcon />
        </button>
      ) : (
        <VoiceNoteHandler />
      )}
    </>
  );
}

export default InputMessageButtons;
```

- [ ] **Step 5: Wire edit/delete/forward dialogs**

In `Frontend/components/Chats/Message/EditMessage.tsx`, replace the `useMessageContext` line and `onSubmit` body:

```ts
import { useMessageContext } from "@/provider/MessageProvider/MessageProvider";
import { useChatActions } from "@/features/chat";
```

```ts
  const { id, chatId, text } = useMessageContext();
  const { editMessage } = useChatActions();
```

```ts
    const result = await editMessage(chatId, id, data.messageText);
    if (!result.ok) throw new Error(result.error.message);
    reset();
    setIsOpen(false);
```

In `Frontend/components/Chats/Message/DeleteMessage.tsx`, add:

```ts
import { useMessageContext } from "@/provider/MessageProvider/MessageProvider";
import { useChatActions } from "@/features/chat";
```

Replace lines 15–32 with:

```ts
function DeleteMessage() {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const { id, chatId } = useMessageContext();
  const { deleteMessage } = useChatActions();

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const result = await deleteMessage(chatId, id);
      if (!result.ok) throw new Error(result.error.message);
      setIsOpen(false);
    } catch (error) {
      console.error("Failed to delete the message.", error);
    } finally {
      setIsDeleting(false);
    }
  };
```

In `Frontend/components/Chats/Message/ForwardMessage.tsx`, replace the `useUsers` import and hook usage:

```ts
import { displayNameFor, useChatActions, useChatStore } from "@/features/chat";
import { useSession } from "@/shared/client/session";
```

```ts
  const chats = useChatStore((state) => state.chats);
  const session = useSession();
  const { forwardMessage } = useChatActions();
  const { id, chatId } = useMessageContext();
  const isLoading = false;
```

Add the missing import:

```ts
import { useMessageContext } from "@/provider/MessageProvider/MessageProvider";
```

Replace the `onSubmit` body with:

```ts
    const targetChatId = data.recipients[0];
    const result = await forwardMessage(chatId, id, targetChatId);
    if (!result.ok) {
      setErrorRoot(result.error.message);
      return;
    }
    reset();
    setIsOpen(false);
```

Replace the recipient loop source:

```tsx
{chats
  .filter((chat) => chat.id !== chatId)
  .map((chat) => (
    <div key={chat.id} className="flex items-center space-x-2">
      <Checkbox
        {...register("recipients")}
        value={chat.id}
        id={`recipient-${chat.id}`}
        className="text-blue-500 dark:text-blue-400"
        data-test="recipient-select"
      />
      <Label htmlFor={`recipient-${chat.id}`} className="text-gray-700 dark:text-gray-300">
        {displayNameFor(chat, session?.id ?? "")}
      </Label>
    </div>
  ))}
```

- [ ] **Step 6: Replace media/sticker/voice sends with safe no-ops**

In `Frontend/components/Chats/InputMessage/UploadingAlert.tsx`:
- Remove imports of `sendMessageBE`, `useMessagesStore`, `useSelectedChatRoom`, and `useWhoAmI`.
- Replace `function sendFile() { ... }` with:

```ts
    function sendFile() {
      toast({
        title: "Unavailable",
        description: "File messages are not available yet.",
      });
      unSetVariables();
    }
```

Add `import { toast } from "@/shared/ui/use-toast";` unconditionally.

In `Frontend/components/Chats/InputMessage/StickersGifs.tsx`:
- Remove imports of `sendMessageBE`, `convertToBase64`, `useMessagesStore`, `useSelectedChatRoom`, and `useWhoAmI`.
- Replace `onSendStickers` with:

```ts
    function onSendStickers() {
      toast({ title: "Unavailable", description: "Stickers and GIFs are not available yet." });
    }
```

- Remove the `handleImage`/`fetch` body and call `onSendStickers()` from the existing click handler. Add `import { toast } from "@/shared/ui/use-toast";` unconditionally.

In `Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx`:
- Replace `import { getSocket } from "@/lib/socket";` with `import { toast } from "@/shared/ui/use-toast";`.
- Replace lines 66–86 with:

```ts
  const handleSendRecording = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    toast({ title: "Unavailable", description: "Voice notes are not available yet." });
    setAudioBlob(null);
    setAudioURL(null);
    setRecordingTime(0);
  };
```

- [ ] **Step 7: Rewrite `ChatRoom.tsx` for backend direct chats**

Replace `Frontend/components/Chats/ChatRoom.tsx` entirely with:

```tsx
"use client";

import { useEffect } from "react";

import PersonalChat from "@/components/PersonalChats/PersonalChat";
import { useChatActions, useChatStore } from "@/features/chat";

function ChatRoom() {
  const selected = useChatStore((state) => state.selectedChatRoom);
  const { markRead } = useChatActions();

  useEffect(() => {
    if (!selected) return;
    const messages = useChatStore.getState().getMessages(selected.id);
    void markRead(selected.id, messages.at(-1)?.id);
  }, [selected?.id]);

  return (
    <div
      className={`bg-light dark:bg-dark relative ${
        !selected && "hidden"
      } min-h-screen flex-1 overflow-hidden md:block`}
    >
      {selected?.type === "direct" && <PersonalChat />}
      {selected && selected.type !== "direct" && (
        <div className="p-4 text-center text-gray-500 dark:text-gray-400">
          This chat type is not available yet.
        </div>
      )}
    </div>
  );
}

export default ChatRoom;
```

- [ ] **Step 8: Run the write-flow tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/write-flows.test.tsx`
Expected: PASS (4 tests).

- [ ] **Step 9: Commit**

```bash
git add Frontend/features/chat/client/hooks.ts \
  Frontend/components/Chats/InputMessage \
  Frontend/components/Chats/Message/EditMessage.tsx \
  Frontend/components/Chats/Message/DeleteMessage.tsx \
  Frontend/components/Chats/Message/ForwardMessage.tsx \
  Frontend/components/Chats/ChatRoom.tsx \
  Frontend/tests/chat/write-flows.test.tsx
git commit -m "feat(chat): wire backend send, edit, delete, forward and read"
```

---

### Task 7: Legacy removal, isolated consumers, deferred empty states, and final gates

**Files:**
- Delete: `Frontend/services/Messages/index.ts`
- Delete: `Frontend/services/Contacts/Contacts.ts`
- Delete: `Frontend/lib/socket.ts`
- Delete: `Frontend/provider/SocketProvider/SocketProvider.tsx`
- Modify: `Frontend/app/layout.tsx`
- Modify: `Frontend/components/SideBar/SideBar.tsx`
- Modify: `Frontend/components/PersonalChats/PersonalChat.tsx`
- Modify: `Frontend/components/Chats/InfoChatBar.tsx`
- Modify: `Frontend/components/Settings/PersonalSettings.tsx`
- Modify: `Frontend/components/Groups/{DeleteGroup,LeaveGroup,GroupChats/GroupChats}.tsx`
- Modify: `Frontend/components/Channels/{DeleteChannel,LeaveChannel,ChannelChats/ChannelChats}.tsx`
- Modify: `Frontend/components/Contacts/ContactsList.tsx`
- Modify: `Frontend/components/GlobalSearch/{ContactsList,ContactsSearchBar}.tsx`
- Modify: `Frontend/utils/inputMessage.ts`
- Modify: `Frontend/types/Message.d.ts`
- Modify: `Frontend/types/user.ts`
- Modify: `Frontend/store/user.ts`
- Replace tests: `Frontend/tests/components/Contacts/ContactsList.test.tsx`, `Frontend/tests/components/GlobalSearch/{ContactsList,ContactsSearchBar}.test.tsx`
- Delete test: `Frontend/tests/components/Channels/ChannelChats.test.tsx`
- Keep unchanged: `Frontend/tests/utils/apihandler.test.ts` (it only imports `@/lib/apiHandler`, not a deleted service)
- Test: `Frontend/tests/chat/legacy-removal.test.tsx`

**Interfaces:**
- Consumes: public `@/features/chat` API, `shared/client/session`, `shared/client/socket`.
- Produces: no legacy chat/message service imports; no `useSelectedChatRoom`/`useMessagesStore` consumers; deferred views render empty states.

- [ ] **Step 1: Write the failing legacy-removal test**

Create `Frontend/tests/chat/legacy-removal.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";

import ContactsList from "@/components/Contacts/ContactsList";
import GlobalSearchContactsList from "@/components/GlobalSearch/ContactsList";
import GroupChats from "@/components/Groups/GroupChats/GroupChats";
import ChannelChats from "@/components/Channels/ChannelChats/ChannelChats";

describe("deferred chat views", () => {
  it("renders contacts as an empty state without legacy services", () => {
    render(<ContactsList />);
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });

  it("renders global search results as an empty state", () => {
    render(
      <GlobalSearchContactsList
        groupedContacts={{ users: [], groups: [], channels: [] }}
        setShowGlobalSearch={jest.fn()}
        showGlobalSearch={true}
      />,
    );
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });

  it("renders group and channel rooms as unavailable", () => {
    render(
      <>
        <GroupChats />
        <ChannelChats />
      </>,
    );
    expect(screen.getAllByText("This chat type is not available yet.")).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/chat/legacy-removal.test.tsx`
Expected: FAIL — current components still import legacy services and numeric chat types.

- [ ] **Step 3: Remove SocketProvider from the layout**

In `Frontend/app/layout.tsx`, remove:

```tsx
import SocketProvider from "@/provider/SocketProvider/SocketProvider";
```

and replace `<SocketProvider>{children}</SocketProvider>` with `{children}`.

- [ ] **Step 4: Isolate remaining selection-store consumers**

In `Frontend/components/SideBar/SideBar.tsx`, replace the legacy import and hook with:

```tsx
import { useChatStore } from "@/features/chat";
...
const hasSelectedChat = useChatStore((state) => state.selectedChatRoom !== null);
```

and use `!hasSelectedChat` in the wrapper `className` where `!isSelectedChat` was used.

Replace `Frontend/components/PersonalChats/PersonalChat.tsx` entirely with:

```tsx
"use client";

import InfoChatBar from "@/components/Chats/InfoChatBar";
import ChatLayout from "@/components/Chats/ChatLayout";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import InputMessage from "@/components/Chats/InputMessage/InputMessage";
import { displayNameFor, useChatStore } from "@/features/chat";
import { useSession } from "@/shared/client/session";

function PersonalChat() {
  const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
  const session = useSession();
  if (!selectedChatRoom) return <div>Loading...</div>;
  const peer = selectedChatRoom.participants.find((p) => p.userId !== session?.id);

  return (
    <div>
      <InfoChatBar
        name={displayNameFor(selectedChatRoom, session?.id ?? "")}
        imageURL={peer?.avatarKey ?? undefined}
        chatType="personalChat"
      >
        {InfoChatBar.PersonalDrop}
      </InfoChatBar>
      <UploadingAlert />
      <ChatLayout />
      <InputMessage placeHolder="Message" />
    </div>
  );
}

export default PersonalChat;
```

In `Frontend/components/Chats/InfoChatBar.tsx`, replace:

```tsx
import { useSelectedChatRoom } from "@/store/user";
```

with:

```tsx
import { useChatStore } from "@/features/chat";
```

and replace:

```tsx
const { setChatRoom } = useSelectedChatRoom();
...
setChatRoom(null);
```

with:

```tsx
const clearSelectedChat = useChatStore((state) => state.setSelectedChat);
...
clearSelectedChat(null);
```

In `Frontend/components/Settings/PersonalSettings.tsx`, replace the legacy import and hook usage with:

```tsx
import { useChatStore } from "@/features/chat";
...
const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
const clearSelectedChat = useChatStore((state) => state.setSelectedChat);
useEffect(() => {
  if (isShowPersonal && selectedChatRoom) clearSelectedChat(null);
}, [isShowPersonal, selectedChatRoom?.id]);
```

- [ ] **Step 5: Stub deferred group/channel shells**

In `Frontend/components/Groups/DeleteGroup.tsx`, `Frontend/components/Groups/LeaveGroup.tsx`, `Frontend/components/Channels/DeleteChannel.tsx`, and `Frontend/components/Channels/LeaveChannel.tsx`:
- Remove the `useSelectedChatRoom` import and `const { setChatRoom } = useSelectedChatRoom();` line.
- Replace each `setChatRoom(null);` call with `onClose();`.
- Keep the existing dialog markup and legacy group/channel service calls unchanged.

Replace `Frontend/components/Groups/GroupChats/GroupChats.tsx` and `Frontend/components/Channels/ChannelChats/ChannelChats.tsx` entirely with this same body (adjusting the component name):

```tsx
"use client";

export default function GroupChats() {
  return (
    <div className="p-4 text-center text-gray-500 dark:text-gray-400">
      This chat type is not available yet.
    </div>
  );
}
```

- [ ] **Step 6: Replace deferred contact/global-search bodies**

Replace `Frontend/components/Contacts/ContactsList.tsx` with:

```tsx
"use client";

export default function ContactsList() {
  return (
    <div className="p-4 text-center text-gray-500 dark:text-gray-400">No contacts found.</div>
  );
}
```

Replace `Frontend/components/GlobalSearch/ContactsList.tsx` with:

```tsx
"use client";

import type { ChannelData } from "@/types/channel";
import type { GroupData } from "@/types/group";
import type { SecondUser } from "@/types/user";

export default function ContactsList({
  groupedContacts,
}: {
  groupedContacts: { users: SecondUser[]; groups: GroupData[]; channels: ChannelData[] };
  setShowGlobalSearch: (value: boolean) => void;
  showGlobalSearch: boolean;
}) {
  const isEmpty =
    groupedContacts.users.length === 0 &&
    groupedContacts.groups.length === 0 &&
    groupedContacts.channels.length === 0;
  return (
    <div className="p-4 text-center text-gray-500 dark:text-gray-400">
      {isEmpty ? "No contacts found." : "Global search is not available yet."}
    </div>
  );
}
```

In `Frontend/components/GlobalSearch/ContactsSearchBar.tsx`, remove `import { sendQuery } from "@/services/Contacts/Contacts";` and replace `handleSendQuery` with:

```ts
  async function handleSendQuery() {
    if (!query.trim()) return;
    setIsLoading(true);
    try {
      onSearch({ users: [], groups: [], channels: [] });
    } finally {
      setIsLoading(false);
    }
  }
```

Leave the rest of the search-bar markup and its `SecondUser`/`GroupData`/`ChannelData` prop types unchanged.

- [ ] **Step 7: Delete legacy services and trim shared legacy types**

Run:

```bash
rm Frontend/services/Messages/index.ts
rm Frontend/services/Contacts/Contacts.ts
rm Frontend/lib/socket.ts
rm Frontend/provider/SocketProvider/SocketProvider.tsx
```

In `Frontend/utils/inputMessage.ts`, keep the existing `convertToBase64` implementation and delete everything else, including the `ChatRoom`/`WhoAmI` import, `capitalizeFirstLetter`, `parseMessageContent`, `getTimeWithAddedHours`, and `sendMessageBE`. After Task 6, no importer remains for those helpers.

Replace `Frontend/types/Message.d.ts` with only the presentational type:

```ts
export type MessageType = {
    text?: string | undefined;
    imageUrl?: string[] | undefined;
    createdAt?: string | undefined;
    videoUrl?: string[] | undefined;
    size?: string;
    documentUrl?: string | undefined;
    audioUrl?: string | undefined;
    type: "message" | "announcement";
    name?: string;
};
```

In `Frontend/store/user.ts`, delete `useSelectedChatRoom` and `useMessagesStore`, drop their imports, and end with:

```ts
export { useBlockUsers, useIsFirstTimeChat, useWhoAmI };
```

In `Frontend/types/user.ts`:
- Set `WhoAmI.user.id` to `string` (already applied in Task 5).
- Set `SecondUser.id` to `string`.
- Delete `SelectedChatRoom`, `ChatRoom`, `ChannelGroupChatRoom`, `MyChats`, and the `MessageTypeBE` import.
- Keep `BlockUsers`, `FirstTimeChat`, `useWhoAmIType`, `Member`, `ChannelMember`, `GroupMember`, and `SecondUser` because deferred settings/group views still use them.

- [ ] **Step 8: Replace obsolete tests precisely**

Replace `Frontend/tests/components/Contacts/ContactsList.test.tsx` with:

```tsx
import { render, screen } from "@testing-library/react";

import ContactsList from "@/components/Contacts/ContactsList";

describe("ContactsList deferred state", () => {
  it("renders a safe empty state", () => {
    render(<ContactsList />);
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });
});
```

Replace `Frontend/tests/components/GlobalSearch/ContactsList.test.tsx` with:

```tsx
import { render, screen } from "@testing-library/react";

import ContactsList from "@/components/GlobalSearch/ContactsList";

describe("GlobalSearch ContactsList deferred state", () => {
  it("renders a safe empty state", () => {
    render(
      <ContactsList
        groupedContacts={{ users: [], groups: [], channels: [] }}
        setShowGlobalSearch={jest.fn()}
        showGlobalSearch={true}
      />,
    );
    expect(screen.getByText("No contacts found.")).toBeInTheDocument();
  });
});
```

Replace `Frontend/tests/components/GlobalSearch/ContactsSearchBar.test.tsx` with:

```tsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import ContactsSearchBar from "@/components/GlobalSearch/ContactsSearchBar";

describe("ContactsSearchBar deferred state", () => {
  it("renders the search controls", () => {
    render(
      <ContactsSearchBar
        showGlobalSearch={false}
        setShowGlobalSearch={jest.fn()}
        onSearch={jest.fn()}
      />,
    );
    expect(screen.getByPlaceholderText("Search Contacts")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /🔍/ })).toBeInTheDocument();
  });

  it("returns empty results for any non-empty query", async () => {
    const onSearch = jest.fn();
    render(
      <ContactsSearchBar
        showGlobalSearch={false}
        setShowGlobalSearch={jest.fn()}
        onSearch={onSearch}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText("Search Contacts"), {
      target: { value: "Alice" },
    });
    fireEvent.click(screen.getByRole("button", { name: /🔍/ }));

    await waitFor(() => {
      expect(onSearch).toHaveBeenCalledWith({ users: [], groups: [], channels: [] });
    });
  });

  it("keeps the search button disabled for an empty query", () => {
    render(
      <ContactsSearchBar
        showGlobalSearch={false}
        setShowGlobalSearch={jest.fn()}
        onSearch={jest.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /🔍/ })).toBeDisabled();
  });
});
```

Delete the obsolete channel-room test:

```bash
rm Frontend/tests/components/Channels/ChannelChats.test.tsx
```

Verify no remaining legacy imports:

```bash
cd Frontend && grep -R "services/Contacts/Contacts\|services/Messages\|lib/socket\|SocketProvider\|useSelectedChatRoom\|useMessagesStore" -n --include='*.ts' --include='*.tsx' . || true
```

Expected: no matches. Do not change `tests/utils/apihandler.test.ts`.

- [ ] **Step 9: Run the full gates**

Run each and fix any failure in the `Frontend/` chat slice:

```bash
cd Frontend && npm test -- --runInBand --silent
cd Frontend && npm run lint
cd Frontend && npm run typecheck
```

Expected: all three exit 0. No boundary-rule suppressions were added.

- [ ] **Step 10: Commit explicit paths**

Stage only the exact files below; do not use `git add -A Frontend`:

```bash
git rm Frontend/services/Messages/index.ts \
  Frontend/services/Contacts/Contacts.ts \
  Frontend/lib/socket.ts \
  Frontend/provider/SocketProvider/SocketProvider.tsx \
  Frontend/tests/components/Channels/ChannelChats.test.tsx

git add Frontend/app/layout.tsx \
  Frontend/components/SideBar/SideBar.tsx \
  Frontend/components/PersonalChats/PersonalChat.tsx \
  Frontend/components/Chats/InfoChatBar.tsx \
  Frontend/components/Settings/PersonalSettings.tsx \
  Frontend/components/Groups/DeleteGroup.tsx \
  Frontend/components/Groups/LeaveGroup.tsx \
  Frontend/components/Groups/GroupChats/GroupChats.tsx \
  Frontend/components/Channels/DeleteChannel.tsx \
  Frontend/components/Channels/LeaveChannel.tsx \
  Frontend/components/Channels/ChannelChats/ChannelChats.tsx \
  Frontend/components/Contacts/ContactsList.tsx \
  Frontend/components/GlobalSearch/ContactsList.tsx \
  Frontend/components/GlobalSearch/ContactsSearchBar.tsx \
  Frontend/utils/inputMessage.ts \
  Frontend/types/Message.d.ts \
  Frontend/types/user.ts \
  Frontend/store/user.ts \
  Frontend/tests/chat/legacy-removal.test.tsx \
  Frontend/tests/components/Contacts/ContactsList.test.tsx \
  Frontend/tests/components/GlobalSearch/ContactsList.test.tsx \
  Frontend/tests/components/GlobalSearch/ContactsSearchBar.test.tsx

if git diff --cached --name-only | grep -Eq '^(Frontend/lib/utils\.ts|Frontend/pnpm-lock\.yaml|Frontend/pnpm-workspace\.yaml|\.superpowers/)'; then
  echo "Unexpected staged file"; git diff --cached --name-only; exit 1
fi

git commit -m "refactor(chat): remove legacy chat services and empty deferred views"
```

---

## Operator follow-up (not part of the commit)

After the implementation is merged, rotate `AUTH_SECRET`, `AUTH_GOOGLE_SECRET`, `AUTH_GITHUB_SECRET`, and the Google/GitHub OAuth provider credentials in the provider dashboards, then update local `.env.local`. The earlier local history scrub did not touch `origin`, so provider-side rotation is still required.
