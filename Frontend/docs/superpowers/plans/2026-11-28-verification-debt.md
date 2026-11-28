# Verification Debt Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every Frontend quality gate pass without temporary typecheck shims or build-time lint/type suppressions.

**Architecture:** Fix typecheck configuration first, then the two independent production-build blockers, then expand and clean full lint coverage, then apply formatting and final verification. Runtime behavior stays unchanged except for the missing client boundary and Suspense boundaries required for a valid build.

**Tech Stack:** Next.js 14 App Router, TypeScript, ESLint 8 (`next lint`), Jest, Prettier, React hooks.

**Spec:** `Frontend/docs/superpowers/specs/2026-11-28-verification-debt-design.md`

## Global Constraints

- Frontend-only; `backend/` remains read-only.
- No new dependencies.
- No new top-level Frontend folders.
- No new suppressions for boundary rules (`import/no-restricted-paths`, `no-restricted-imports`).
- Raw `fetch` remains confined to `shared/server/http.ts` and `shared/client/http.ts`; backend calls continue through `backendFetch` / `backendFetchEnvelope` with explicit `cache: "no-store"`.
- UUID-typed domain/contracts and ISO timestamp strings remain unchanged.
- Cypress test code itself is not rewritten; it is excluded from the app/build typecheck graph.
- Runtime behavior outside the two build blockers should not change.
- Do not sweep unrelated uncommitted changes into commits. Commit only exact Frontend paths owned by this slice.
- All gate commands are run from `Frontend/`.

## Review Focus

- Cypress config excluded from app typecheck: Jest matchers must resolve as Jest matchers, not Chai `Assertion`; pinned by Task 1 `npm run typecheck:full`.
- Auth pages during static prerender: `useSearchParams()` containers must be behind `Suspense`; pinned by Task 2 `npm run build`.
- Feature boundary after new public exports: client-safe `features/chat/index.ts` must not export server-only code; pinned by Task 4 `npm run lint:full` and `npm run build`.
- Toast store after relocation: `useToast`/`toast` behavior must remain identical for chat clients and existing UI consumers; chat tests must mock the new client-layer path so their toast assertions still intercept calls; pinned by Task 4 `npm test -- --runInBand --silent`.
- Hook dependency fixes: marking messages read and clearing selection/highlights must not loop or change trigger conditions; pinned by Task 5 tests and `npm run build`.

---

### Task 1: Typecheck configuration and shim removal

**Files:**

- Modify: `Frontend/tsconfig.json`
- Modify: `Frontend/tests/tsconfig.typecheck.json`
- Delete: `Frontend/tests/types/shims/*.d.ts`
- Delete: `Frontend/tests/types/compat.d.ts`
- Delete: `Frontend/tests/types/README.md`
- Delete: `Frontend/components/Chats/Message/Announcement.tsx`

**Interfaces:**

- Consumes: existing root and tests-only TypeScript configs.
- Produces: `npm run typecheck` and `npm run typecheck:full` both green with no path shims.

- [ ] **Step 1: Record the failing baseline**

Run: `npm run typecheck:full`

Expected: FAIL with many `TS2339: Property '...' does not exist on type 'Assertion'` errors and exactly one production error: `components/Chats/Message/Announcement.tsx(18,18): error TS2322`.

- [ ] **Step 2: Update root TypeScript config**

Modify `Frontend/tsconfig.json` so `compilerOptions` includes Jest and Node types and the `exclude` list excludes Cypress and build output. Use this exact final content:

```json
{
  "compilerOptions": {
    "checkJs": true,
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": false,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "target": "ES6",
    "incremental": true,
    "types": ["jest", "node"],
    "plugins": [
      {
        "name": "next"
      }
    ],
    "paths": {
      "@/*": ["./*"]
    }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules", ".next", "cypress", "cypress.config.ts"]
}
```

- [ ] **Step 3: Remove shim paths from tests config**

Modify `Frontend/tests/tsconfig.typecheck.json` to this exact final content:

```json
{
  "extends": "../tsconfig.json",
  "compilerOptions": {
    "types": ["jest", "node"],
    "baseUrl": "..",
    "paths": {
      "@/*": ["./*"]
    }
  },
  "include": ["**/*.ts", "**/*.tsx"],
  "exclude": ["../cypress", "../node_modules"]
}
```

- [ ] **Step 4: Delete stale shim files and unused Announcement**

Run:

```bash
rm -f tests/types/shims/*.d.ts tests/types/compat.d.ts tests/types/README.md
rmdir tests/types/shims tests/types 2>/dev/null || true
rm -f components/Chats/Message/Announcement.tsx
```

Before deleting Announcement, confirm it has no imports:

Run: `grep -R -n 'Announcement' --include='*.ts' --include='*.tsx' components app features tests shared`

Expected: only user-visible strings such as "Send Announcement"; no import of the component.

- [ ] **Step 5: Verify typecheck gates**

Run: `npm run typecheck`

Expected: PASS.

Run: `npm run typecheck:full`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -- Frontend/tsconfig.json Frontend/tests/tsconfig.typecheck.json Frontend/components/Chats/Message/Announcement.tsx Frontend/tests/types
git commit -m "fix(frontend): clean typecheck config and shims"
```

Note: if `Frontend/tests/types` is fully removed, `git add` still records the deletions.

---

### Task 2: Production build blockers

**Files:**

- Modify: `Frontend/features/auth/ui/components/phone-number.tsx`
- Modify: `Frontend/app/(auth)/login/page.tsx`
- Modify: `Frontend/app/(auth)/verification/page.tsx`

**Interfaces:**

- Consumes: existing `FormLoading`, `LoginFormContainer`, `Oauth`, `VerificationContainer` exports from `@/features/auth`.
- Produces: `npm run build` green with the existing suppressions still in place. Removing the suppressions is deliberately deferred to Task 6, after lint and typecheck are green; enabling build-time lint earlier would fail on the legacy findings that Tasks 3–5 have not yet fixed.

- [ ] **Step 1: Record the failing build baseline**

Run: `npm run build`

Expected: FAIL during "Collecting page data" with `TypeError: Super expression must either be null or a function` from the `react-phone-number-input` chunk.

- [ ] **Step 2: Mark phone input as client-only**

Modify the first lines of `Frontend/features/auth/ui/components/phone-number.tsx` so it starts with:

```tsx
"use client";

import * as React from "react";
```

- [ ] **Step 3: Add Suspense to the login page**

Replace the full content of `Frontend/app/(auth)/login/page.tsx` with:

```tsx
import { FormLoading, LoginFormContainer, Oauth } from "@/features/auth";
import { Suspense } from "react";

export default function Login() {
  return (
    <Suspense fallback={<FormLoading />}>
      <LoginFormContainer>
        <Oauth operation="Login" />
      </LoginFormContainer>
    </Suspense>
  );
}
```

- [ ] **Step 4: Add Suspense to the verification page**

Replace the full content of `Frontend/app/(auth)/verification/page.tsx` with:

```tsx
import { FormLoading, VerificationContainer } from "@/features/auth";
import { Suspense } from "react";

export default function VerificationPage() {
  return (
    <Suspense fallback={<FormLoading />}>
      <VerificationContainer />
    </Suspense>
  );
}
```

- [ ] **Step 5: Verify build**

Run: `npm run build`

Expected: PASS through "Generating static pages (17/17)". The "Skipping validation of types" and "Skipping linting" messages are still expected here; they are removed in Task 6.

- [ ] **Step 6: Commit**

```bash
git add -- Frontend/features/auth/ui/components/phone-number.tsx 'Frontend/app/(auth)/login/page.tsx' 'Frontend/app/(auth)/verification/page.tsx'
git commit -m "fix(frontend): unblock production build page data"
```

---

### Task 3: Expand full lint coverage and apply mechanical fixes

**Files:**

- Modify: `Frontend/package.json`
- Modify: `Frontend/app/page.tsx`
- Modify: `Frontend/components/GlobalSearch/ContactsSearchBar.tsx`
- Modify: `Frontend/components/SideBar/ChatsSearchBar.tsx`
- Modify: `Frontend/shared/ui/input.tsx`
- Modify: `Frontend/shared/ui/command.tsx`
- Auto-modified: files reported by ESLint `--fix` under `app/`, `components/`, `features/`, `lib/`, `shared/`, `tests/`

**Interfaces:**

- Consumes: existing `.eslintrc.cjs` rules.
- Produces: `lint:full` covers all source directories; no auto-fixable rule violations remain.

- [ ] **Step 1: Record the failing full-lint baseline**

Run: `npm run lint:full`

Expected: FAIL with import-order, hygiene, boundary, and hook findings.

- [ ] **Step 2: Expand lint script**

In `Frontend/package.json`, replace the `lint:full` script with:

```json
"lint:full": "next lint --dir app --dir components --dir features --dir lib --dir shared --dir tests"
```

- [ ] **Step 3: Remove stale ESLint disable comments**

Delete only the first line from each of these files:

- `Frontend/app/page.tsx`: `/* eslint-disable @typescript-eslint/no-unused-vars */`
- `Frontend/components/GlobalSearch/ContactsSearchBar.tsx`: `/* eslint-disable @typescript-eslint/no-unused-vars */`
- `Frontend/components/SideBar/ChatsSearchBar.tsx`: `/* eslint-disable @typescript-eslint/no-unused-vars */`
- `Frontend/shared/ui/input.tsx`: `/* eslint-disable @typescript-eslint/no-empty-object-type */`
- `Frontend/shared/ui/command.tsx`: `/* eslint-disable @typescript-eslint/no-empty-object-type */`

These rules are not loaded by the current ESLint config; the disable comments themselves are lint errors.

- [ ] **Step 4: Run ESLint auto-fix**

Run:

```bash
npx next lint --dir app --dir components --dir features --dir lib --dir shared --dir tests --fix
```

Expected: command may still exit 1, but import-order, duplicate-import, newline-after-import, object-shorthand, self-closing JSX, useless-fragment, and strict-equality findings are fixed.

- [ ] **Step 5: Confirm only manual findings remain**

Run:

```bash
npm run lint:full > /tmp/opencode/lint-after-autofix.txt 2>&1 || true
grep -E 'import/order|import/no-duplicates|import/newline-after-import|object-shorthand|react/self-closing-comp|react/jsx-no-useless-fragment|eqeqeq' /tmp/opencode/lint-after-autofix.txt
```

Expected: no matching lines.

- [ ] **Step 6: Commit mechanical lint cleanup**

```bash
git diff --name-only -- Frontend/app Frontend/components Frontend/features Frontend/lib Frontend/shared Frontend/tests \
  | grep -v -E 'Frontend/features/auth/actions/(login|oauth)\.ts' \
  | xargs git add --
git add -- Frontend/package.json
git commit -m "chore(frontend): expand and auto-fix full lint"
```

Important: pre-existing user changes exist in `Frontend/features/auth/actions/login.ts` and `Frontend/features/auth/actions/oauth.ts`. Do not stage `Frontend/features` wholesale; build the `git add` list from the files this task actually modified and exclude those two paths (and any deleted `Frontend/.vs/**` files).

---

### Task 4: Feature boundary fixes through public APIs

**Files:**

- Modify: `Frontend/features/chat/index.ts`
- Modify: `Frontend/app/invite/[token]/page.tsx`
- Modify: `Frontend/components/Channels/AddSubscriber.tsx`
- Modify: `Frontend/components/Channels/ChannelDropDownMenu.tsx`
- Modify: `Frontend/components/Chats/ChatSearchResults.tsx`
- Modify: `Frontend/components/Chats/ManagedChatRoom.tsx`
- Modify: `Frontend/components/Chats/ManagedComposer.tsx`
- Modify: `Frontend/components/Groups/AddMember.tsx`
- Modify: `Frontend/components/Groups/GroupDropDownMenu.tsx`
- Modify: `Frontend/components/PersonalChats/PersonalChat.tsx`
- Create: `Frontend/shared/client/toast.ts`
- Create: `Frontend/shared/client/use-toast.ts`
- Modify: `Frontend/shared/ui/use-toast.ts`
- Modify: `Frontend/features/chat/client/hooks.ts`
- Modify: `Frontend/features/chat/client/polling-transport.ts`
- Modify: `Frontend/features/chat/client/use-chat-search.ts`
- Modify: `Frontend/tests/chat/chat-search-hook.test.tsx`
- Modify: `Frontend/tests/chat/write-flows.test.tsx`

**Interfaces:**

- Consumes: `features/chat` internals and the existing toast store implementation.
- Produces: no `import/no-restricted-paths` findings; `useToast` and `toast` remain available from `@/shared/ui/use-toast` and become available from `@/shared/client/use-toast`.

- [ ] **Step 1: Record boundary failures**

Run:

```bash
npm run lint:full > /tmp/opencode/lint-boundaries.txt 2>&1 || true
grep 'no-restricted-paths' /tmp/opencode/lint-boundaries.txt
```

Expected: findings for `features/chat` internals imported by app/legacy components and `@/shared/ui/use-toast` imported by `features/chat/client`.

- [ ] **Step 2: Add client-safe chat public exports**

Append these exports to `Frontend/features/chat/index.ts`:

```ts
export { useChatSearch } from "./client/use-chat-search";
export type { ChatSearchStatus } from "./client/use-chat-search";
export type { ManagedChatViewerRole } from "./domain/managed-chat";
export { chatIdDtoSchema } from "./contract/chat.dto";
export { memberRefSchema, tokenInputSchema } from "./contract/managed-chat.inputs";
```

Do not export anything from `index.server.ts` or `server/`.

- [ ] **Step 3: Replace direct chat-internal imports**

Apply these exact replacements:

| File                                          | From                                                                                | To                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `app/invite/[token]/page.tsx`                 | `import { tokenInputSchema } from "@/features/chat/contract/managed-chat.inputs";`  | `import { tokenInputSchema } from "@/features/chat";`           |
| `components/Channels/AddSubscriber.tsx`       | `import { memberRefSchema } from "@/features/chat/contract/managed-chat.inputs";`   | `import { memberRefSchema } from "@/features/chat";`            |
| `components/Channels/ChannelDropDownMenu.tsx` | `import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";` | `import type { ManagedChatViewerRole } from "@/features/chat";` |
| `components/Chats/ChatSearchResults.tsx`      | `import type { ChatSearchStatus } from "@/features/chat/client/use-chat-search";`   | `import type { ChatSearchStatus } from "@/features/chat";`      |
| `components/Chats/ManagedChatRoom.tsx`        | direct `useChatSearch` and `ManagedChatViewerRole` imports                          | one import from `@/features/chat`                               |
| `components/Chats/ManagedComposer.tsx`        | direct `chatIdDtoSchema` and `ManagedChatViewerRole` imports                        | one import from `@/features/chat`                               |
| `components/Groups/AddMember.tsx`             | `import { memberRefSchema } from "@/features/chat/contract/managed-chat.inputs";`   | `import { memberRefSchema } from "@/features/chat";`            |
| `components/Groups/GroupDropDownMenu.tsx`     | `import type { ManagedChatViewerRole } from "@/features/chat/domain/managed-chat";` | `import type { ManagedChatViewerRole } from "@/features/chat";` |
| `components/PersonalChats/PersonalChat.tsx`   | `import { useChatSearch } from "@/features/chat/client/use-chat-search";`           | add `useChatSearch` to the existing `@/features/chat` import    |

- [ ] **Step 4: Move the toast store into the client layer**

Run:

```bash
git mv Frontend/shared/ui/use-toast.ts Frontend/shared/client/use-toast.ts
```

Create `Frontend/shared/client/toast.ts` with:

```ts
import type * as React from "react";

export type ToastActionElement = React.ReactElement;

export type ToastProps = {
  variant?: "default" | "destructive";
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: ToastActionElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
};
```

In `Frontend/shared/client/use-toast.ts`, replace:

```ts
import type { ToastActionElement, ToastProps } from "@/shared/ui/toast";

type ToasterToast = ToastProps & {
```

with:

```ts
import type { ToastActionElement, ToastProps } from "@/shared/client/toast";

export type ToasterToast = ToastProps & {
```

Recreate `Frontend/shared/ui/use-toast.ts` with:

```ts
export { reducer, toast, useToast } from "@/shared/client/use-toast";
export type { ToasterToast } from "@/shared/client/use-toast";
```

- [ ] **Step 5: Point chat clients at the client-layer toast**

Replace every occurrence of:

```ts
import { toast } from "@/shared/ui/use-toast";
```

with:

```ts
import { toast } from "@/shared/client/use-toast";
```

in:

- `Frontend/features/chat/client/hooks.ts`
- `Frontend/features/chat/client/polling-transport.ts`
- `Frontend/features/chat/client/use-chat-search.ts`

- [ ] **Step 6: Update chat test mocks to the new toast path**

In `Frontend/tests/chat/chat-search-hook.test.tsx` and `Frontend/tests/chat/write-flows.test.tsx`, replace both occurrences of `@/shared/ui/use-toast` (the `toast` import and the `jest.mock` module name) with `@/shared/client/use-toast`. These tests assert on `toast` calls made by chat clients, so mocking the old UI re-export would silently stop intercepting those calls.

Do not change mocks in `tests/auth/`, `tests/components/`, or any other test file: those modules still import the UI path.

- [ ] **Step 7: Verify boundaries and behavior**

Run: `npm run lint:full`

Expected: PASS with no `no-restricted-paths` findings.

Run: `npm test -- --runInBand --silent`

Expected: PASS, including the toast assertions in both chat test files.

- [ ] **Step 8: Commit**

```bash
git add -- Frontend/features/chat Frontend/shared/client Frontend/shared/ui Frontend/app/invite Frontend/components/Channels Frontend/components/Chats Frontend/components/Groups Frontend/components/PersonalChats Frontend/tests/chat
git commit -m "fix(frontend): route feature boundaries through public APIs"
```

---

### Task 5: Manual lint fixes for hook dependencies

**Files:**

- Modify: `Frontend/app/page.tsx`
- Modify: `Frontend/components/Chats/ChatRoom.tsx`
- Modify: `Frontend/components/Chats/ManagedChatRoom.tsx`
- Modify: `Frontend/components/PersonalChats/PersonalChat.tsx`
- Modify: `Frontend/components/Settings/Block.tsx`
- Modify: `Frontend/components/Settings/PersonalSettings.tsx`
- Modify: `Frontend/components/Settings/ProfileForm.tsx`

**Interfaces:**

- Consumes: stable `markRead` action from `useChatActions`, stable Zustand store actions.
- Produces: `npm run lint:full` green with no `react-hooks/exhaustive-deps` findings.

- [ ] **Step 1: Record hook findings**

Run:

```bash
npm run lint:full > /tmp/opencode/lint-hooks.txt 2>&1 || true
grep 'react-hooks/exhaustive-deps' /tmp/opencode/lint-hooks.txt
```

Expected: findings in the seven files listed above.

- [ ] **Step 2: Stabilize `getUser` in the home page**

In `Frontend/app/page.tsx`, change the React import and `getUser` declaration/effect to:

```tsx
import { useCallback, useEffect, useState } from "react";
```

```tsx
const getUser = useCallback(async () => {
  const result = await getViewerAction();
  if (!result.ok) {
    router.push("/login");
    return;
  }
  setViewer(result.data);
  setWhoAmI({
    user: {
      id: result.data.id,
      userType: "user",
    },
  });
}, [router, setWhoAmI]);

useEffect(() => {
  void getUser();
}, [getUser]);
```

- [ ] **Step 3: Fix ChatRoom effect deps**

In `Frontend/components/Chats/ChatRoom.tsx`, introduce a primitive id and rewrite the effect so it keeps the original trigger condition (run when the selected chat id changes, not when the whole store object changes) while satisfying the dependency rule:

```tsx
const selectedId = selected?.id;

useEffect(() => {
  if (!selectedId) return;
  const messages = useChatStore.getState().getMessages(selectedId);
  void markRead(selectedId, messages.at(-1)?.id);
}, [selectedId, markRead]);
```

- [ ] **Step 4: Destructure search in managed and personal chat rooms**

In both `Frontend/components/Chats/ManagedChatRoom.tsx` and `Frontend/components/PersonalChats/PersonalChat.tsx`, add after the `useChatSearch(...)` call:

```tsx
const { highlightedMessageId, clearHighlight } = search;
```

and replace the effect with:

```tsx
useEffect(() => {
  if (!highlightedMessageId) return;
  const timer = window.setTimeout(() => clearHighlight(), 1500);
  return () => window.clearTimeout(timer);
}, [highlightedMessageId, clearHighlight]);
```

Remove the now-unused `search.` prefixes from that effect.

- [ ] **Step 5: Stabilize blocked-user fetch**

In `Frontend/components/Settings/Block.tsx`, change the React import and wrap `fetchBlockedUsers`:

```tsx
import React, { useCallback, useEffect } from "react";
```

```tsx
const fetchBlockedUsers = useCallback(async () => {
  const response: genericResponse<BlockListResponse> = await getBlockedUsers();
  if (response.status === "fail") {
    const failApiResponse = response as failResponse;
    if (failApiResponse?.error?.statusCode === 401 || failApiResponse?.error?.statusCode === 404) {
      router.push("/login");
    } else router.push("Error");
  } else {
    const data: BlockListResponse = (response as successResponse<BlockListResponse>).data;
    const blockUsers: {
      blockedUser: BlockUser;
    }[] = data.blockList;
    const blockedUserObjects = blockUsers.map((item) => item.blockedUser);
    setBlockUsers(blockedUserObjects);
  }
}, [router, setBlockUsers]);

useEffect(() => {
  if (isShowBlock) void fetchBlockedUsers();
}, [isShowBlock, fetchBlockedUsers]);
```

- [ ] **Step 6: Fix settings effect deps**

In `Frontend/components/Settings/PersonalSettings.tsx`, introduce a primitive id and rewrite the effect so it keeps the original trigger condition while satisfying the dependency rule:

```tsx
const selectedChatId = selectedChatRoom?.id;

useEffect(() => {
  if (isShowPersonal && selectedChatId) clearSelectedChat(null);
}, [isShowPersonal, selectedChatId, clearSelectedChat]);
```

In `Frontend/components/Settings/ProfileForm.tsx`, replace:

```tsx
}, [settings, reset]);
```

with:

```tsx
}, [settings, reset, isError]);
```

- [ ] **Step 7: Verify full lint**

Run: `npm run lint:full`

Expected: PASS with no findings.

- [ ] **Step 8: Commit**

```bash
git add -- Frontend/app/page.tsx Frontend/components/Chats/ChatRoom.tsx Frontend/components/Chats/ManagedChatRoom.tsx Frontend/components/PersonalChats/PersonalChat.tsx Frontend/components/Settings/Block.tsx Frontend/components/Settings/PersonalSettings.tsx Frontend/components/Settings/ProfileForm.tsx
git commit -m "fix(frontend): satisfy hook dependency lint rules"
```

---

### Task 6: Enable build checks, format, backlog, and final gate verification

**Files:**

- Modify: `Frontend/next.config.mjs`
- Format-modified: all files reported by `npm run format`
- Modify: `Frontend/docs/superpowers/follow-ups.md`

**Interfaces:**

- Consumes: green test, lint, and typecheck state from Tasks 1–5; build already green with suppressions from Task 2.
- Produces: all gates in §5 of the spec green, including `next build` with lint and typecheck enforced.

- [ ] **Step 1: Record formatting baseline**

Run: `npm run format:check`

Expected: FAIL with a list of unformatted files.

- [ ] **Step 2: Apply Prettier**

Run: `npm run format`

Expected: Prettier writes files; no dependency changes.

- [ ] **Step 3: Verify formatting**

Run: `npm run format:check`

Expected: PASS.

- [ ] **Step 4: Remove build-time lint and type suppressions**

Remove the `eslint` and `typescript` blocks from `Frontend/next.config.mjs`. Keep every other setting unchanged. The final config object must be:

```js
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
        port: "",
        pathname: "/**",
      },
      {
        protocol: "http",
        hostname: "**",
        port: "",
        pathname: "/**",
      },
    ],
  },
  env: {
    NEXT_SERVER_IP: isDevelopment ? process.env.NEXT_SERVER_IP : process.env.SERVER_IP,
  },
};
```

This is placed last so build-time ESLint only runs after Tasks 3–5 have made the full source tree lint-clean.

- [ ] **Step 5: Update the follow-up backlog**

In `Frontend/docs/superpowers/follow-ups.md`, replace the four rows in §5 that begin with:

```markdown
| Acceptance gates are scoped to `tests`; `lint:full`, `typecheck:full`, and `format:check` remain red on legacy files. |
| Five temporary TypeScript path shims in the scoped typecheck config. |
| `typecheck:full` still has pre-existing Cypress/Jest matcher conflicts and an `Announcement.tsx` mismatch. |
| Build-time ESLint and TypeScript checks are disabled. |
```

with these resolved entries:

```markdown
| Full test, lint, typecheck, format, and build gates are green; `lint:full` covers `app/`, `components/`, `features/`, `lib/`, `shared/`, and `tests/`. | `2026-11-28-verification-debt-design.md` | Resolved |
| Temporary TypeScript path shims and compat declarations were removed. | `tests/tsconfig.typecheck.json` | Resolved |
| Root typecheck excludes Cypress config and uses Jest/Node types; the unused `Announcement.tsx` was deleted. | `tsconfig.json`, `components/Chats/Message/Announcement.tsx` | Resolved |
| Build-time ESLint and TypeScript checks are enabled; auth pages now use client/Suspense boundaries correctly. | `next.config.mjs`, `features/auth/ui/components/phone-number.tsx`, `app/(auth)/login/page.tsx`, `app/(auth)/verification/page.tsx` | Resolved |
```

Do not modify other backlog sections.

- [ ] **Step 6: Run every gate**

Run each command separately and record the output:

```bash
npm test -- --runInBand --silent
npm run lint
npm run typecheck
npm run lint:full
npm run typecheck:full
npm run format:check
npm run build
```

Expected: all seven commands exit 0.

- [ ] **Step 7: Review the complete diff**

Run: `git diff --stat` and `git diff --check`.

Expected: no whitespace errors; all changed paths are Frontend paths owned by this slice.

- [ ] **Step 8: Commit build config, formatting, and backlog updates**

Before starting Task 1, the working tree already contained unrelated user changes in `Frontend/features/auth/actions/login.ts`, `Frontend/features/auth/actions/oauth.ts`, and deleted `Frontend/.vs/**` files. Never stage those paths. Build the `git add` command from `git diff --name-only`, excluding those three areas and any other change not produced by this plan. Then run:

```bash
git commit -m "chore(frontend): enable build checks, format sources, close verification backlog"
```
