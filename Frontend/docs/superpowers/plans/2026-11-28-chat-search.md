# Chat Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add chat-header message search that queries the existing backend search endpoint, paginates results, and jumps to loaded messages.

**Architecture:** Extend the established `features/chat` layers with a search input contract, gateway query, server action, and room-local hook. UI lives in `components/Chats/` and reuses the existing message presentation helper; no backend changes or new dependencies.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript, Zod, Zustand, Jest + Testing Library, Tailwind CSS.

**Spec:** `Frontend/docs/superpowers/specs/2026-11-28-chat-search-design.md`

## Global Constraints

- Work only in `Frontend/`; keep `backend/` read-only and do not run backend gates.
- No new dependencies, no new top-level frontend folders, and no new boundary-rule suppressions.
- Raw `fetch` remains only in `shared/server/http.ts` and `shared/client/http.ts`.
- Every managed-chat backend call uses `backendFetch`/`backendFetchEnvelope` with explicit `cache: "no-store"`.
- Keep UUIDs as strings and timestamps as ISO strings; no numeric-ID or JSON-content shims.
- Acceptance gates: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck` from `Frontend/`.
- Commit only exact `Frontend/` paths; never `git add -A` at the repo root; no push or PR without approval.
- All implementers, reviewers, re-reviewers, and the final reviewer must use `opencode/big-pickle`.
- Leave `Frontend/docs/superpowers/follow-ups.md` unchanged during implementation.

## Review Focus

- Blank or overlong `q` must be rejected before any backend call — pinned in Task 1 contract tests and Task 3 action tests.
- Queries containing spaces and `&` must be URL-encoded exactly — pinned in Task 2 gateway test.
- Missing `meta.pagination.nextCursor` must be treated as a terminal page — pinned in Task 2 gateway test.
- Out-of-order or chat-switched responses must not overwrite current results — pinned in Task 4 hook test.
- Secret chats must have search disabled with no action call — pinned in Task 7 and Task 8 component tests.

## File Structure

- `features/chat/contract/chat.inputs.ts` — add `searchMessagesInputSchema` and inferred input type.
- `features/chat/server/gateway.ts` — add `searchMessages(chatId, q, cursor?)`.
- `features/chat/server/queries.ts` — re-export as `searchMessagesPage`.
- `features/chat/actions/chats.ts` — add `searchMessagesAction`.
- `features/chat/index.ts` — export the new action.
- `features/chat/client/use-chat-search.ts` — room-local search state and jump behavior.
- `components/Chats/message-presentation.ts` — shared body/media presentation helper extracted from `ChatLayout`.
- `components/Chats/ChatLayout.tsx` — consume helper, add message ids and highlight support.
- `components/Chats/ChatSearchResults.tsx` — results, empty/error/pagination, and outside-loaded notes.
- `components/Chats/InfoChatBar.tsx` — optional search control props.
- `components/PersonalChats/PersonalChat.tsx` — wire search into direct chat.
- `components/Chats/ManagedChatRoom.tsx` — wire search into group/channel chat.
- `tests/chat/contract.test.ts`, `tests/chat/server.test.ts`, `tests/chat/actions.test.ts`, `tests/chat/chat-search-hook.test.tsx`, `tests/components/Chats/ChatLayout.test.tsx`, `tests/components/Chats/ChatSearchResults.test.tsx`, `tests/components/Chats/InfoChatBar.test.tsx`, `tests/components/Chats/ChatSearchRoom.test.tsx` — tests.

---

### Task 1: Search input contract

**Files:**
- Modify: `Frontend/features/chat/contract/chat.inputs.ts`
- Test: `Frontend/tests/chat/contract.test.ts`

**Interfaces:**
- Consumes: existing private `uuid` schema in `chat.inputs.ts`.
- Produces: `searchMessagesInputSchema` and `SearchMessagesInput` used by Task 3 and Task 4.

- [ ] **Step 1: Write the failing contract tests**

Append to `tests/chat/contract.test.ts`:

```ts
import {
  mediaInputFromFormData,
  searchMessagesInputSchema,
  sendMediaInputSchema,
} from "@/features/chat/contract/chat.inputs";
```

Append a new describe block:

```ts
describe("chat search input contract", () => {
  const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
  const CURSOR = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";

  it("trims the query and accepts an optional cursor", () => {
    expect(
      searchMessagesInputSchema.parse({ chatId: CHAT_ID, q: "  hello world  ", cursor: CURSOR }),
    ).toEqual({ chatId: CHAT_ID, q: "hello world", cursor: CURSOR });
    expect(searchMessagesInputSchema.parse({ chatId: CHAT_ID, q: "hello" })).toEqual({
      chatId: CHAT_ID,
      q: "hello",
    });
  });

  it.each([
    ["blank query", { chatId: CHAT_ID, q: "   " }],
    ["overlong query", { chatId: CHAT_ID, q: "x".repeat(201) }],
    ["invalid chat id", { chatId: "not-a-uuid", q: "hello" }],
    ["invalid cursor", { chatId: CHAT_ID, q: "hello", cursor: "cursor-1" }],
  ])("rejects %s", (_label, input) => {
    expect(() => searchMessagesInputSchema.parse(input)).toThrow();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/chat/contract.test.ts --runInBand --silent`
Expected: FAIL because `searchMessagesInputSchema` is not exported.

- [ ] **Step 3: Add the schema**

In `features/chat/contract/chat.inputs.ts`, insert after `listMessagesInputSchema`:

```ts
export const searchMessagesInputSchema = z.object({
  chatId: uuid,
  q: z.string().trim().min(1).max(200),
  cursor: uuid.optional(),
});
```

Insert after `ListMessagesInput`:

```ts
export type SearchMessagesInput = z.infer<typeof searchMessagesInputSchema>;
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest tests/chat/contract.test.ts --runInBand --silent`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/contract/chat.inputs.ts Frontend/tests/chat/contract.test.ts
git commit -m "feat(chat): add message search input contract"
```

---

### Task 2: Search gateway and query

**Files:**
- Modify: `Frontend/features/chat/server/gateway.ts`
- Modify: `Frontend/features/chat/server/queries.ts`
- Test: `Frontend/tests/chat/server.test.ts`

**Interfaces:**
- Consumes: `messageListDtoSchema`, `paginationMetaDtoSchema`, `toMessage`, `request`, `parse`, `backendFetchEnvelope` from existing gateway code.
- Produces: `searchMessages(chatId: string, q: string, cursor?: string): Promise<Paged<Message>>` and `searchMessagesPage` with the same signature.

- [ ] **Step 1: Write the failing gateway tests**

In `tests/chat/server.test.ts`, update the gateway import:

```ts
import {
  fetchChats,
  fetchMessages,
  patchMessage,
  postForward,
  postMarkRead,
  postMessage,
  postOpenDirect,
  postUploadedMedia,
  removeMessage,
  searchMessages,
} from "@/features/chat/server/gateway";
```

Append before the final `});`:

```ts
  it("searches messages with encoded query, no-store, and an optional cursor", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [messageDto],
      meta: { pagination: { nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" } },
    });

    const page = await searchMessages(CHAT_ID, "hello world & more", "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");

    expect(page.items[0].id).toBe(MESSAGE_ID);
    expect(page.nextCursor).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81");
    expect(backendFetchEnvelope).toHaveBeenCalledWith(
      `/api/chats/${CHAT_ID}/messages/search?q=hello+world+%26+more&limit=30&cursor=018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81`,
      { cache: "no-store", token: "access" },
    );
  });

  it("treats missing search pagination metadata as a terminal page", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({ data: [messageDto] });

    await expect(searchMessages(CHAT_ID, "hello")).resolves.toMatchObject({ nextCursor: null });
  });

  it("throws ContractError on an invalid search response", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValueOnce({
      data: [{ id: 1 }],
      meta: { pagination: { nextCursor: null } },
    });

    await expect(searchMessages(CHAT_ID, "hello")).rejects.toBeInstanceOf(ContractError);
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/chat/server.test.ts --runInBand --silent`
Expected: FAIL because `searchMessages` is not exported.

- [ ] **Step 3: Implement the gateway function**

Insert into `features/chat/server/gateway.ts` after `fetchMessages`:

```ts
export async function searchMessages(
  chatId: string,
  q: string,
  cursor?: string,
): Promise<Paged<Message>> {
  const query = new URLSearchParams({ q, limit: "30" });
  if (cursor) query.set("cursor", cursor);
  const { data, meta } = await backendFetchEnvelope<unknown>(
    `/api/chats/${chatId}/messages/search?${query.toString()}`,
    request(requireAccessToken()),
  );
  const items = parse(messageListDtoSchema, data).map(toMessage);
  const pagination = parse(
    paginationMetaDtoSchema,
    meta ?? { pagination: { nextCursor: null } },
  );
  return { items, nextCursor: pagination.pagination.nextCursor };
}
```

- [ ] **Step 4: Expose the query wrapper**

Replace `features/chat/server/queries.ts` with:

```ts
import "server-only";

import { fetchChats, fetchMessages, searchMessages } from "./gateway";

export async function listChats() {
  return fetchChats();
}

export async function listMessagesPage(chatId: string, cursor?: string) {
  return fetchMessages(chatId, cursor);
}

export async function searchMessagesPage(chatId: string, q: string, cursor?: string) {
  return searchMessages(chatId, q, cursor);
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx jest tests/chat/server.test.ts --runInBand --silent`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/chat/server/gateway.ts Frontend/features/chat/server/queries.ts Frontend/tests/chat/server.test.ts
git commit -m "feat(chat): add message search gateway"
```

---

### Task 3: Search action

**Files:**
- Modify: `Frontend/features/chat/actions/chats.ts`
- Modify: `Frontend/features/chat/index.ts`
- Test: `Frontend/tests/chat/actions.test.ts`

**Interfaces:**
- Consumes: `searchMessagesInputSchema` from Task 1; `searchMessagesPage` from Task 2.
- Produces: `searchMessagesAction(input: { chatId: string; q: string; cursor?: string }): Promise<ActionResult<Paged<Message>>>` used by Task 4.

- [ ] **Step 1: Write the failing action tests**

In `tests/chat/actions.test.ts`, update imports:

```ts
import {
  deleteMessageAction,
  listMessagesAction,
  markReadAction,
  searchMessagesAction,
  sendMediaMessageAction,
  sendMessageAction,
} from "@/features/chat/actions/chats";
import { listMessagesPage, searchMessagesPage } from "@/features/chat/server/queries";
```

Update the queries mock:

```ts
jest.mock("@/features/chat/server/queries", () => ({
  listMessagesPage: jest.fn(),
  searchMessagesPage: jest.fn(),
}));
```

Append before the final `});`:

```ts
  it("searches messages with trimmed query and returns token-free domain data", async () => {
    const page = { items: [message], nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81" };
    (searchMessagesPage as jest.Mock).mockResolvedValue(page);

    const result = await searchMessagesAction({
      chatId: CHAT_ID,
      q: "  hello  ",
      cursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81",
    });

    expect(result).toEqual({ ok: true, data: page });
    expect(searchMessagesPage).toHaveBeenCalledWith(
      CHAT_ID,
      "hello",
      "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81",
    );
    expect(JSON.stringify(result)).not.toContain("token");
  });

  it("rejects blank search queries before calling the query", async () => {
    const result = await searchMessagesAction({ chatId: CHAT_ID, q: "   " });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(searchMessagesPage).not.toHaveBeenCalled();
  });

  it("surfaces unauthorized search errors without token details", async () => {
    (searchMessagesPage as jest.Mock).mockRejectedValue(
      new AppError("UNAUTHORIZED", "Authentication required", 401),
    );

    const result = await searchMessagesAction({ chatId: CHAT_ID, q: "hello" });

    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("UNAUTHORIZED");
      expect(JSON.stringify(result)).not.toContain("token");
    }
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/chat/actions.test.ts --runInBand --silent`
Expected: FAIL because `searchMessagesAction` is not exported.

- [ ] **Step 3: Implement the action**

In `features/chat/actions/chats.ts`, add `searchMessagesInputSchema` to the contract import list:

```ts
  searchMessagesInputSchema,
```

Add `searchMessagesPage` to the queries import:

```ts
import { listChats, listMessagesPage, searchMessagesPage } from "../server/queries";
```

Append before `sendMediaMessageAction`:

```ts
export async function searchMessagesAction(input: {
  chatId: string;
  q: string;
  cursor?: string;
}): Promise<ActionResult<Paged<Message>>> {
  try {
    const parsed = searchMessagesInputSchema.parse(input);
    return {
      ok: true,
      data: await searchMessagesPage(parsed.chatId, parsed.q, parsed.cursor),
    };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}
```

- [ ] **Step 4: Export the action**

In `features/chat/index.ts`, add to the action export block after `markReadAction`:

```ts
  searchMessagesAction,
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx jest tests/chat/actions.test.ts --runInBand --silent`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/chat/actions/chats.ts Frontend/features/chat/index.ts Frontend/tests/chat/actions.test.ts
git commit -m "feat(chat): add message search action"
```

---

### Task 4: Room-local search hook

**Files:**
- Create: `Frontend/features/chat/client/use-chat-search.ts`
- Test: `Frontend/tests/chat/chat-search-hook.test.tsx`

**Interfaces:**
- Consumes: `searchMessagesAction` from Task 3, `useChatStore` and `session-expiry` helpers.
- Produces: `useChatSearch(chatId)` returning `ChatSearchController` with `isOpen`, `query`, `results`, `nextCursor`, `status`, `error`, `highlightedMessageId`, `outsideLoadedIds`, `setQuery`, `open`, `close`, `submit`, `loadMore`, `jumpTo`, and `clearHighlight`.

- [ ] **Step 1: Write the failing hook tests**

Create `tests/chat/chat-search-hook.test.tsx`:

```tsx
import { act, renderHook } from "@testing-library/react";

import { searchMessagesAction } from "@/features/chat/actions/chats";
import { useChatStore } from "@/features/chat/client/chat-store";
import { useChatSearch } from "@/features/chat/client/use-chat-search";
import {
  handleChatUnauthorized,
  isUnauthorizedResult,
} from "@/features/chat/client/session-expiry";
import { toast } from "@/shared/ui/use-toast";

jest.mock("@/features/chat/actions/chats", () => ({ searchMessagesAction: jest.fn() }));
jest.mock("@/features/chat/client/session-expiry", () => ({
  isUnauthorizedResult: jest.fn(() => false),
  handleChatUnauthorized: jest.fn(),
}));
jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const OTHER_CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const FIRST_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const SECOND_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";
const CURSOR = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82";

function message(id: string, body: string) {
  return {
    id,
    clientId: undefined,
    chatId: CHAT_ID,
    senderId: OTHER_CHAT_ID,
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
  };
}

describe("useChatSearch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useChatStore.setState({ messagesByChat: {} });
  });

  it("submits a trimmed query and stores the first page", async () => {
    (searchMessagesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { items: [message(FIRST_ID, "hello")], nextCursor: CURSOR },
    });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("  hello  "));
    await act(async () => {
      await result.current.submit();
    });

    expect(searchMessagesAction).toHaveBeenCalledWith({ chatId: CHAT_ID, q: "hello" });
    expect(result.current.isOpen).toBe(true);
    expect(result.current.status).toBe("ready");
    expect(result.current.results.map((item) => item.id)).toEqual([FIRST_ID]);
    expect(result.current.nextCursor).toBe(CURSOR);
  });

  it("appends deduplicated results on loadMore", async () => {
    (searchMessagesAction as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [message(FIRST_ID, "hello")], nextCursor: CURSOR },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          items: [message(FIRST_ID, "hello"), message(SECOND_ID, "second")],
          nextCursor: null,
        },
      });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });
    await act(async () => {
      await result.current.loadMore();
    });

    expect(searchMessagesAction).toHaveBeenLastCalledWith({
      chatId: CHAT_ID,
      q: "hello",
      cursor: CURSOR,
    });
    expect(result.current.results.map((item) => item.id)).toEqual([FIRST_ID, SECOND_ID]);
    expect(result.current.nextCursor).toBeNull();
  });

  it("ignores a response that arrives after the chat changes", async () => {
    let release: (value: unknown) => void = () => {};
    const pending = new Promise<unknown>((resolve) => {
      release = resolve;
    });
    (searchMessagesAction as jest.Mock).mockReturnValue(pending);
    const { result, rerender } = renderHook(({ chatId }) => useChatSearch(chatId), {
      initialProps: { chatId: CHAT_ID },
    });

    act(() => result.current.setQuery("hello"));
    let firstRun: Promise<void> = Promise.resolve();
    act(() => {
      firstRun = result.current.submit();
    });
    rerender({ chatId: OTHER_CHAT_ID });

    await act(async () => {
      release({ ok: true, data: { items: [message(FIRST_ID, "hello")], nextCursor: null } });
      await firstRun;
    });

    expect(result.current.results).toEqual([]);
    expect(result.current.status).toBe("idle");
  });

  it("jumps to loaded messages and notes unloaded ones", () => {
    useChatStore.setState({ messagesByChat: { [CHAT_ID]: [message(FIRST_ID, "hello")] } });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.jumpTo(FIRST_ID));
    expect(result.current.isOpen).toBe(false);
    expect(result.current.highlightedMessageId).toBe(FIRST_ID);

    act(() => result.current.jumpTo(SECOND_ID));
    expect(result.current.isOpen).toBe(false);
    expect(result.current.outsideLoadedIds).toEqual([SECOND_ID]);
  });

  it("shows a retryable error and toasts rate limits", async () => {
    (isUnauthorizedResult as jest.Mock).mockReturnValue(false);
    (searchMessagesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "RATE_LIMITED", message: "Slow down" },
    });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error).toBe("Search is temporarily unavailable. Please try again.");
    expect(toast).toHaveBeenCalledTimes(1);
    expect(handleChatUnauthorized).not.toHaveBeenCalled();
  });

  it("maps unavailable-chat errors without toasting", async () => {
    (isUnauthorizedResult as jest.Mock).mockReturnValue(false);
    (searchMessagesAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "NOT_CHAT_MEMBER", message: "No" },
    });
    const { result } = renderHook(() => useChatSearch(CHAT_ID));

    act(() => result.current.setQuery("hello"));
    await act(async () => {
      await result.current.submit();
    });

    expect(result.current.error).toBe("Search is unavailable for this chat.");
    expect(toast).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/chat/chat-search-hook.test.tsx --runInBand --silent`
Expected: FAIL because `useChatSearch` does not exist.

- [ ] **Step 3: Implement the hook**

Create `features/chat/client/use-chat-search.ts`:

```ts
"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { searchMessagesAction } from "../actions/chats";
import type { Message } from "../domain/chat";
import { toast } from "@/shared/ui/use-toast";

import { useChatStore } from "./chat-store";
import { handleChatUnauthorized, isUnauthorizedResult } from "./session-expiry";

export type ChatSearchStatus = "idle" | "loading" | "ready" | "error";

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

  useEffect(() => {
    sequence.current += 1;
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
    if (code === "RATE_LIMITED" || code === "CONFLICT") {
      toast({ title: "Search unavailable", description: message, variant: "destructive" });
    }
  }, [chatId, state.query]);

  const loadMore = useCallback(async () => {
    const cursor = state.nextCursor;
    if (!cursor) return;
    const requested = ++sequence.current;
    setState((current) => ({ ...current, status: "loading", error: null }));

    const result = await searchMessagesAction({ chatId, q: state.query.trim(), cursor });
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
    if (code === "RATE_LIMITED" || code === "CONFLICT") {
      toast({ title: "Search unavailable", description: message, variant: "destructive" });
    }
  }, [chatId, state.nextCursor, state.query]);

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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest tests/chat/chat-search-hook.test.tsx --runInBand --silent`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/client/use-chat-search.ts Frontend/tests/chat/chat-search-hook.test.tsx
git commit -m "feat(chat): add room-local message search hook"
```

---

### Task 5: Shared message presentation and highlightable history

**Files:**
- Create: `Frontend/components/Chats/message-presentation.ts`
- Modify: `Frontend/components/Chats/ChatLayout.tsx`
- Test: `Frontend/tests/components/Chats/ChatLayout.test.tsx`

**Interfaces:**
- Consumes: `Message` from `@/features/chat` and `MessageType` from `@/types/Message`.
- Produces: `presentationalFields(message)` for Task 6; `ChatLayout` accepts optional `highlightedMessageId`.

- [ ] **Step 1: Write the failing highlight test**

In `tests/components/Chats/ChatLayout.test.tsx`, add `MESSAGE_ID`:

```ts
const MESSAGE_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
```

Update the beforeEach and add a test before the final `});`:

```ts
  beforeEach(() => {
    jest.clearAllMocks();
    Element.prototype.scrollIntoView = jest.fn();
    useChatStore.setState({ selectedChatRoom: chat });
  });
```

```ts
  it("marks and scrolls to a highlighted message", () => {
    const { useMessages } = jest.requireMock("@/features/chat") as { useMessages: jest.Mock };
    useMessages.mockReturnValue([
      {
        id: MESSAGE_ID,
        chatId: CHAT_ID,
        senderId: "viewer-1",
        type: "text",
        body: "Jump target",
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
      },
    ]);

    render(<ChatLayout highlightedMessageId={MESSAGE_ID} />);

    const row = document.getElementById(`message-${MESSAGE_ID}`);
    expect(row).toHaveClass("ring-2");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/components/Chats/ChatLayout.test.tsx --runInBand --silent`
Expected: FAIL because `highlightedMessageId` is not a prop and the row id is absent.

- [ ] **Step 3: Extract the presentation helper**

Create `components/Chats/message-presentation.ts`:

```ts
import type { Message } from "@/features/chat";
import type { MessageType } from "@/types/Message";

type PresentationalMessage = Pick<Message, "body" | "createdAt" | "media">;

export function presentationalFields(message: PresentationalMessage): MessageType {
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
```

- [ ] **Step 4: Update ChatLayout**

Replace `components/Chats/ChatLayout.tsx` with:

```tsx
"use client";

import { Message } from "@/components/Chats/Message/Message";
import { isTombstone, useChatActions, useChatStore, useMessages } from "@/features/chat";
import { useSession } from "@/shared/client/session";
import { useEffect } from "react";
import { presentationalFields } from "./message-presentation";
import { MessageCreatedAt } from "./Message/MessageCreatedAt";
import MessageFile from "./Message/MessageFile";
import { MessageImage } from "./Message/MessageImage";
import { MessageText } from "./Message/MessageText";
import { MessageVideo } from "./Message/MessageVideo";
import { VoiceMessage } from "@/components/Chats/Message/VoiceMessage";

type ChatLayoutProps = {
  highlightedMessageId?: string | null;
};

function ChatLayout({ highlightedMessageId = null }: ChatLayoutProps) {
  const session = useSession();
  const chatId = useChatStore((state) => state.selectedChatRoom?.id ?? null);
  const cursor = useChatStore((state) => (chatId ? state.cursorByChat[chatId] ?? null : null));
  const messages = useMessages(chatId ?? undefined);
  const { loadOlder } = useChatActions();

  useEffect(() => {
    if (!highlightedMessageId) return;
    document.getElementById(`message-${highlightedMessageId}`)?.scrollIntoView({ block: "center" });
  }, [highlightedMessageId, messages]);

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
          id={`message-${message.id}`}
          data-message-id={message.id}
          className={`container ${
            message.senderId === session?.id ? "ml-auto" : "mr-auto"
          } ${message.id === highlightedMessageId ? "ring-2 ring-blue-500" : ""} w-1/2 px-5 lg:w-1/3`}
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

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx jest tests/components/Chats/ChatLayout.test.tsx --runInBand --silent`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/components/Chats/message-presentation.ts Frontend/components/Chats/ChatLayout.tsx Frontend/tests/components/Chats/ChatLayout.test.tsx
git commit -m "feat(chat): share message presentation and support highlights"
```

---

### Task 6: Search results component

**Files:**
- Create: `Frontend/components/Chats/ChatSearchResults.tsx`
- Test: `Frontend/tests/components/Chats/ChatSearchResults.test.tsx`

**Interfaces:**
- Consumes: `ChatSearchStatus` from Task 4, `presentationalFields` from Task 5, `ChatParticipant` and `Message` from `@/features/chat`.
- Produces: `ChatSearchResults` used by Task 8.

- [ ] **Step 1: Write the failing component tests**

Create `tests/components/Chats/ChatSearchResults.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";

import ChatSearchResults from "@/components/Chats/ChatSearchResults";
import type { ChatParticipant, Message } from "@/features/chat";

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const SENDER_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c";
const FIRST_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80";
const SECOND_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a81";

const participants: ChatParticipant[] = [
  { userId: SENDER_ID, username: "bob01", displayName: "Bob", avatarKey: null },
];

function message(id: string, body: string | null): Message {
  return {
    id,
    chatId: CHAT_ID,
    senderId: SENDER_ID,
    type: body ? "text" : "media",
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
    media: body
      ? null
      : {
          mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
          kind: "document",
          contentType: "application/pdf",
          sizeBytes: 12,
          caption: "notes.pdf",
          durationMs: null,
          width: null,
          height: null,
          downloadUrl: "https://cdn.test/notes.pdf",
          expiresAt: "2026-11-29T10:05:00.000Z",
        },
    mentions: [],
  };
}

const baseProps = {
  nextCursor: null,
  status: "ready" as const,
  error: null,
  outsideLoadedIds: [],
  participants,
  viewerId: "viewer-1",
  onLoadMore: jest.fn(),
  onSelect: jest.fn(),
};

describe("ChatSearchResults", () => {
  beforeEach(() => jest.clearAllMocks());

  it("renders text and media-caption results with sender names", () => {
    render(
      <ChatSearchResults
        {...baseProps}
        results={[message(FIRST_ID, "hello"), message(SECOND_ID, null)]}
      />,
    );

    expect(screen.getByText("hello")).toBeInTheDocument();
    expect(screen.getByText("notes.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("Bob")).toHaveLength(2);
  });

  it("renders empty and error states", () => {
    const { rerender } = render(<ChatSearchResults {...baseProps} results={[]} />);
    expect(screen.getByText("No messages found.")).toBeInTheDocument();

    rerender(
      <ChatSearchResults
        {...baseProps}
        results={[]}
        status="error"
        error="Search failed. Please try again."
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Search failed");
  });

  it("offers load-more and marks out-of-loaded-page results", () => {
    const onLoadMore = jest.fn();
    const onSelect = jest.fn();
    render(
      <ChatSearchResults
        {...baseProps}
        results={[message(FIRST_ID, "hello")]}
        nextCursor="018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a82"
        outsideLoadedIds={[FIRST_ID]}
        onLoadMore={onLoadMore}
        onSelect={onSelect}
      />,
    );

    expect(screen.getByText("Outside loaded history.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Load more results/i }));
    fireEvent.click(screen.getByRole("button", { name: /Bob.*hello/i }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(FIRST_ID);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/components/Chats/ChatSearchResults.test.tsx --runInBand --silent`
Expected: FAIL because `ChatSearchResults` does not exist.

- [ ] **Step 3: Implement the component**

Create `components/Chats/ChatSearchResults.tsx`:

```tsx
"use client";

import type { ChatParticipant, Message } from "@/features/chat";
import type { ChatSearchStatus } from "@/features/chat/client/use-chat-search";
import { presentationalFields } from "./message-presentation";

type ChatSearchResultsProps = {
  results: Message[];
  nextCursor: string | null;
  status: ChatSearchStatus;
  error: string | null;
  outsideLoadedIds: string[];
  participants: ChatParticipant[];
  viewerId: string;
  onLoadMore: () => void;
  onSelect: (messageId: string) => void;
};

export default function ChatSearchResults({
  results,
  nextCursor,
  status,
  error,
  outsideLoadedIds,
  participants,
  onLoadMore,
  onSelect,
}: ChatSearchResultsProps) {
  if (status === "error") {
    return (
      <div className="p-4 text-sm text-red-600" role="alert">
        {error ?? "Search failed. Please try again."}
      </div>
    );
  }

  if (status === "ready" && results.length === 0) {
    return <div className="p-4 text-center text-gray-500 dark:text-gray-400">No messages found.</div>;
  }

  return (
    <div className="max-h-[75vh] w-full overflow-y-scroll px-5">
      {status === "loading" && <p className="p-2 text-sm text-gray-500">Searching…</p>}
      <ul data-testid="chat-search-results">
        {results.map((message) => {
          const sender = participants.find((participant) => participant.userId === message.senderId);
          const fields = presentationalFields(message);
          const preview = fields.text || fields.name || "";
          return (
            <li className="border-b border-gray-200 py-3 dark:border-slate-800" key={message.id}>
              <button
                type="button"
                className="w-full text-left"
                onClick={() => onSelect(message.id)}
              >
                <span className="block text-xs text-gray-500">{sender?.displayName ?? message.senderId}</span>
                <span className="block text-sm">{preview}</span>
                <span className="block text-xs text-gray-400">{message.createdAt}</span>
              </button>
              {outsideLoadedIds.includes(message.id) && (
                <p className="text-xs text-amber-600">Outside loaded history.</p>
              )}
            </li>
          );
        })}
      </ul>
      {nextCursor && (
        <button
          type="button"
          className="p-2 text-sm text-blue-500 disabled:opacity-50"
          disabled={status === "loading"}
          onClick={onLoadMore}
        >
          Load more results
        </button>
      )}
      {!nextCursor && results.length > 0 && <p className="p-2 text-xs text-gray-400">End of results.</p>}
    </div>
  );
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest tests/components/Chats/ChatSearchResults.test.tsx --runInBand --silent`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/components/Chats/ChatSearchResults.tsx Frontend/tests/components/Chats/ChatSearchResults.test.tsx
git commit -m "feat(chat): add chat search results view"
```

---

### Task 7: Search control in InfoChatBar

**Files:**
- Modify: `Frontend/components/Chats/InfoChatBar.tsx`
- Test: `Frontend/tests/components/Chats/InfoChatBar.test.tsx`

**Interfaces:**
- Consumes: no new code dependencies; optional `search` prop is passed by Task 8.
- Produces: `InfoChatBar` accepts `search?: { value; onChange; onSubmit; onClose; busy; disabled?; disabledReason? }`.

- [ ] **Step 1: Write the failing header tests**

Create `tests/components/Chats/InfoChatBar.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";

import InfoChatBar from "@/components/Chats/InfoChatBar";

jest.mock("next/image", () => ({
  __esModule: true,
  default: (props: { alt: string }) => <img alt={props.alt} />,
}));
jest.mock("@/components/SideBar/Avatar", () => ({
  __esModule: true,
  default: ({ name }: { name: string }) => <span>{name}</span>,
}));
jest.mock("@/components/Voicecalls/Voicecall", () => ({
  __esModule: true,
  default: () => <div>Voice call</div>,
}));
jest.mock("@/utils/icons", () => ({
  LeftArrowIcon: () => <span>left</span>,
  VoiceCallIcon: () => <span>voice</span>,
  VideoCallIcon: () => <span>video</span>,
}));
jest.mock("@/features/chat", () => ({
  useChatStore: (selector: (state: unknown) => unknown) => selector({ setSelectedChat: jest.fn() }),
}));
jest.mock("@/components/PersonalChats/PersonalDropDownMenu", () => ({
  __esModule: true,
  default: () => <div>menu</div>,
}));

describe("InfoChatBar search", () => {
  it("submits and closes through the search props", () => {
    const onChange = jest.fn();
    const onSubmit = jest.fn();
    const onClose = jest.fn();

    render(
      <InfoChatBar
        name="Bob"
        chatType="personalChat"
        search={{
          value: "hello",
          onChange,
          onSubmit,
          onClose,
          busy: false,
        }}
      />,
    );

    const input = screen.getByLabelText("Search messages");
    expect(input).toHaveValue("hello");
    fireEvent.change(input, { target: { value: "world" } });
    expect(onChange).toHaveBeenCalledWith("world");

    fireEvent.click(screen.getByRole("button", { name: "Submit search" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close search" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("disables the control and exposes the reason", () => {
    render(
      <InfoChatBar
        name="Secret"
        chatType="personalChat"
        search={{
          value: "",
          onChange: jest.fn(),
          onSubmit: jest.fn(),
          onClose: jest.fn(),
          busy: false,
          disabled: true,
          disabledReason: "Search is unavailable in secret chats",
        }}
      />,
    );

    expect(screen.getByLabelText("Search messages")).toBeDisabled();
    expect(screen.getByTitle("Search is unavailable in secret chats")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/components/Chats/InfoChatBar.test.tsx --runInBand --silent`
Expected: FAIL because `InfoChatBar` does not accept `search`.

- [ ] **Step 3: Add the optional search props and form**

In `components/Chats/InfoChatBar.tsx`, add this type after `InfoChatBarProps`:

```tsx
type InfoChatBarSearchProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
  busy: boolean;
  disabled?: boolean;
  disabledReason?: string;
};
```

Add `search?: InfoChatBarSearchProps;` to `InfoChatBarProps`.

Add `search` to the destructured parameters:

```tsx
  search,
```

Replace the right-hand controls block with:

```tsx
                <div className="flex items-center gap-2">
                    {search && (
                        <form
                            className="flex items-center gap-1"
                            onSubmit={(event) => {
                                event.preventDefault();
                                search.onSubmit();
                            }}
                        >
                            <input
                                aria-label="Search messages"
                                title={search.disabledReason}
                                type="text"
                                placeholder="Search messages"
                                value={search.value}
                                disabled={search.disabled}
                                onChange={(event) => search.onChange(event.target.value)}
                                className="w-40 rounded-full bg-[#f3f2f2] px-3 py-1 text-sm text-black focus:outline-none dark:bg-[#3E4146] dark:text-white"
                                data-test="chat-search-input"
                            />
                            <button
                                type="submit"
                                aria-label="Submit search"
                                disabled={search.disabled || search.busy}
                                className="text-gray-400 hover:text-blue-500 disabled:opacity-50"
                                data-test="chat-search-submit"
                            >
                                🔍
                            </button>
                            <button
                                type="button"
                                aria-label="Close search"
                                onClick={search.onClose}
                                className="text-gray-400 hover:text-blue-500"
                                data-test="chat-search-close"
                            >
                                ✕
                            </button>
                            {search.disabled && search.disabledReason && (
                                <span className="sr-only">{search.disabledReason}</span>
                            )}
                        </form>
                    )}
                    <div className="call-bar" onClick={handleVideoCallClick}>
                        <a>
                            <span>
                                <VideoCallIcon color="black" />
                            </span>
                        </a>
                    </div>
                    <div className="call-bar" onClick={handleVoiceCallClick}>
                        <a>
                            <span>
                                <VoiceCallIcon />
                            </span>
                        </a>
                    </div>
                    {children && <div className="call-bar">{children}</div>}
                </div>
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx jest tests/components/Chats/InfoChatBar.test.tsx --runInBand --silent`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/components/Chats/InfoChatBar.tsx Frontend/tests/components/Chats/InfoChatBar.test.tsx
git commit -m "feat(chat): add header search control"
```

---

### Task 8: Wire search into chat rooms

**Files:**
- Modify: `Frontend/components/PersonalChats/PersonalChat.tsx`
- Modify: `Frontend/components/Chats/ManagedChatRoom.tsx`
- Test: `Frontend/tests/components/Chats/ChatSearchRoom.test.tsx`

**Interfaces:**
- Consumes: `useChatSearch` from Task 4, `ChatSearchResults` from Task 6, `InfoChatBar` search props from Task 7, `presentationalFields` indirectly through `ChatLayout`.
- Produces: both room components render results while `status !== "idle"` and history otherwise; secret chats pass a disabled search control.

- [ ] **Step 1: Write the failing room wiring tests**

Create `tests/components/Chats/ChatSearchRoom.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";

import ManagedChatRoom from "@/components/Chats/ManagedChatRoom";
import PersonalChat from "@/components/PersonalChats/PersonalChat";
import { useChatSearch } from "@/features/chat/client/use-chat-search";

jest.mock("@/components/Chats/InfoChatBar", () => ({
  __esModule: true,
  default: ({ search }: { search?: { disabled?: boolean; disabledReason?: string } }) => (
    <div
      data-testid="info-bar"
      data-disabled={String(search?.disabled ?? false)}
      data-reason={search?.disabledReason ?? ""}
    />
  ),
}));
jest.mock("@/components/Chats/ChatLayout", () => ({
  __esModule: true,
  default: ({ highlightedMessageId }: { highlightedMessageId?: string | null }) => (
    <div data-testid="history" data-highlight={highlightedMessageId ?? ""} />
  ),
}));
jest.mock("@/components/Chats/ChatSearchResults", () => ({
  __esModule: true,
  default: () => <div data-testid="results" />,
}));
jest.mock("@/components/Chats/InputMessage/UploadingAlert", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/components/Chats/InputMessage/InputMessage", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/components/Chats/ManagedComposer", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/components/Groups/GroupDropDownMenu", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/components/Channels/ChannelDropDownMenu", () => ({
  __esModule: true,
  default: () => <div />,
}));
jest.mock("@/features/chat/client/use-chat-search", () => ({ useChatSearch: jest.fn() }));
jest.mock("@/features/chat", () => ({
  displayNameFor: () => "Bob",
  useChatStore: (selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: { id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" } }),
  useManagedChats: () => ({ members: [] }),
}));
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer-1" }) }));

const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";
const controller = {
  isOpen: false,
  query: "",
  results: [],
  nextCursor: null,
  status: "idle" as const,
  error: null,
  highlightedMessageId: null,
  outsideLoadedIds: [],
  setQuery: jest.fn(),
  open: jest.fn(),
  close: jest.fn(),
  submit: jest.fn(),
  loadMore: jest.fn(),
  jumpTo: jest.fn(),
  clearHighlight: jest.fn(),
};

describe("chat room search wiring", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useChatSearch as jest.Mock).mockReturnValue(controller);
    const { useChatStore } = jest.requireMock("@/features/chat") as {
      useChatStore: (selector: (state: unknown) => unknown) => unknown;
    };
    (useChatStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector({
        selectedChatRoom: {
          id: CHAT_ID,
          type: "direct",
          participants: [],
        },
      }),
    );
  });

  it("shows history while search is idle and results when loaded", () => {
    const { rerender } = render(<PersonalChat />);
    expect(screen.getByTestId("history")).toBeInTheDocument();
    expect(screen.queryByTestId("results")).not.toBeInTheDocument();

    (useChatSearch as jest.Mock).mockReturnValue({ ...controller, status: "ready", isOpen: true });
    rerender(<PersonalChat />);
    expect(screen.getByTestId("results")).toBeInTheDocument();
    expect(screen.queryByTestId("history")).not.toBeInTheDocument();
  });

  it("passes a highlight id through to history", () => {
    (useChatSearch as jest.Mock).mockReturnValue({
      ...controller,
      highlightedMessageId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
    });
    render(<PersonalChat />);
    expect(screen.getByTestId("history")).toHaveAttribute(
      "data-highlight",
      "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a80",
    );
  });

  it("disables search in secret chats", () => {
    const { useChatStore } = jest.requireMock("@/features/chat") as {
      useChatStore: (selector: (state: unknown) => unknown) => unknown;
    };
    (useChatStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector({
        selectedChatRoom: {
          id: CHAT_ID,
          type: "secret",
          participants: [],
        },
      }),
    );

    render(<PersonalChat />);
    expect(screen.getByTestId("info-bar")).toHaveAttribute("data-disabled", "true");
    expect(screen.getByTestId("info-bar")).toHaveAttribute(
      "data-reason",
      "Search is unavailable in secret chats",
    );
  });

  it("wires managed group rooms to the same search controller", () => {
    render(<ManagedChatRoom chatType="group" />);
    expect(useChatSearch).toHaveBeenCalledWith(CHAT_ID);
    expect(screen.getByTestId("history")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx jest tests/components/Chats/ChatSearchRoom.test.tsx --runInBand --silent`
Expected: FAIL because the rooms do not call `useChatSearch`.

- [ ] **Step 3: Wire PersonalChat**

Replace `components/PersonalChats/PersonalChat.tsx` with:

```tsx
"use client";

import InfoChatBar from "@/components/Chats/InfoChatBar";
import ChatLayout from "@/components/Chats/ChatLayout";
import ChatSearchResults from "@/components/Chats/ChatSearchResults";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import InputMessage from "@/components/Chats/InputMessage/InputMessage";
import { displayNameFor, useChatStore } from "@/features/chat";
import { useChatSearch } from "@/features/chat/client/use-chat-search";
import { useSession } from "@/shared/client/session";
import { useEffect } from "react";

function PersonalChat() {
  const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
  const session = useSession();
  const search = useChatSearch(selectedChatRoom?.id ?? "");
  const showSearch = search.status !== "idle";
  const secret = selectedChatRoom?.type === "secret";

  useEffect(() => {
    if (!search.highlightedMessageId) return;
    const timer = window.setTimeout(() => search.clearHighlight(), 1500);
    return () => window.clearTimeout(timer);
  }, [search.highlightedMessageId, search.clearHighlight]);

  if (!selectedChatRoom) return <div>Loading...</div>;
  const peer = selectedChatRoom.participants.find((participant) => participant.userId !== session?.id);

  return (
    <div>
      <InfoChatBar
        name={displayNameFor(selectedChatRoom, session?.id ?? "")}
        imageURL={peer?.avatarKey ?? undefined}
        chatType="personalChat"
        search={{
          value: search.query,
          onChange: search.setQuery,
          onSubmit: () => void search.submit(),
          onClose: search.close,
          busy: search.status === "loading",
          disabled: secret,
          disabledReason: secret ? "Search is unavailable in secret chats" : undefined,
        }}
      >
        {InfoChatBar.PersonalDrop}
      </InfoChatBar>
      <UploadingAlert />
      {showSearch ? (
        <ChatSearchResults
          results={search.results}
          nextCursor={search.nextCursor}
          status={search.status}
          error={search.error}
          outsideLoadedIds={search.outsideLoadedIds}
          participants={selectedChatRoom.participants}
          viewerId={session?.id ?? ""}
          onLoadMore={() => void search.loadMore()}
          onSelect={search.jumpTo}
        />
      ) : (
        <ChatLayout highlightedMessageId={search.highlightedMessageId} />
      )}
      <InputMessage placeHolder="Message" />
    </div>
  );
}

export default PersonalChat;
```

- [ ] **Step 4: Wire ManagedChatRoom**

Replace `components/Chats/ManagedChatRoom.tsx` with:

```tsx
"use client";

import ChatLayout from "@/components/Chats/ChatLayout";
import ChatSearchResults from "@/components/Chats/ChatSearchResults";
import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import InfoChatBar from "@/components/Chats/InfoChatBar";
import ChannelDropDownMenu from "@/components/Channels/ChannelDropDownMenu";
import GroupDropDownMenu from "@/components/Groups/GroupDropDownMenu";
import { displayNameFor, useChatStore, useManagedChats, type Chat } from "@/features/chat";
import { useChatSearch } from "@/features/chat/client/use-chat-search";
import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";
import { useSession } from "@/shared/client/session";
import { useEffect } from "react";
import ManagedComposer from "./ManagedComposer";

export default function ManagedChatRoom({ chatType }: { chatType: "group" | "channel" }) {
  const chat = useChatStore((state) => state.selectedChatRoom) as Chat | null;
  const session = useSession();
  const { members } = useManagedChats(chat?.id);
  const search = useChatSearch(chat?.id ?? "");
  const showSearch = search.status !== "idle";

  useEffect(() => {
    if (!search.highlightedMessageId) return;
    const timer = window.setTimeout(() => search.clearHighlight(), 1500);
    return () => window.clearTimeout(timer);
  }, [search.highlightedMessageId, search.clearHighlight]);

  if (!chat) return <div>Loading...</div>;

  const viewerRole: ManagedChatViewerRole =
    members.find((member) => member.userId === session?.id)?.role ?? "none";

  return (
    <div>
      <InfoChatBar
        name={displayNameFor(chat, session?.id ?? "")}
        chatType={chatType}
        search={{
          value: search.query,
          onChange: search.setQuery,
          onSubmit: () => void search.submit(),
          onClose: search.close,
          busy: search.status === "loading",
        }}
      >
        {chatType === "group" ? (
          <GroupDropDownMenu chatId={chat.id} role={viewerRole} />
        ) : (
          <ChannelDropDownMenu chatId={chat.id} role={viewerRole} />
        )}
      </InfoChatBar>
      <UploadingAlert />
      {showSearch ? (
        <ChatSearchResults
          results={search.results}
          nextCursor={search.nextCursor}
          status={search.status}
          error={search.error}
          outsideLoadedIds={search.outsideLoadedIds}
          participants={chat.participants}
          viewerId={session?.id ?? ""}
          onLoadMore={() => void search.loadMore()}
          onSelect={search.jumpTo}
        />
      ) : (
        <ChatLayout highlightedMessageId={search.highlightedMessageId} />
      )}
      <ManagedComposer chatId={chat.id} chatType={chatType} viewerRole={viewerRole} />
    </div>
  );
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx jest tests/components/Chats/ChatSearchRoom.test.tsx --runInBand --silent`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/components/PersonalChats/PersonalChat.tsx Frontend/components/Chats/ManagedChatRoom.tsx Frontend/tests/components/Chats/ChatSearchRoom.test.tsx
git commit -m "feat(chat): wire message search into chat rooms"
```

## Final verification

- [ ] Run from `Frontend/`: `npm test -- --runInBand --silent`
- [ ] Run from `Frontend/`: `npm run lint`
- [ ] Run from `Frontend/`: `npm run typecheck`
- [ ] Confirm with `git status --short` that only intended `Frontend/` changes are present and `.superpowers/` scratch is untracked.
- [ ] Confirm raw `fetch` remains only in `shared/server/http.ts` and `shared/client/http.ts`.
- [ ] Do not push or open a PR without explicit approval.
