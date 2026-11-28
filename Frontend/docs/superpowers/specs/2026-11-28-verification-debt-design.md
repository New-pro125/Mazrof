# Verification debt refactor — design

Date: 2026-11-28  
Status: approved in conversation; written spec pending review  
Owner slice: Frontend verification/tooling

## 1. Objective

Make the Frontend verification gates genuinely green and trustworthy: scoped tests, scoped lint,
scoped typecheck, full lint, full typecheck, formatting, and production build must all pass without
temporary typecheck shims or build-time lint/type suppressions.

The work is a verification refactor, not a feature change. Runtime behavior should stay unchanged
except where a build blocker is a real defect (client/server boundary and Suspense boundaries).

## 2. Background and findings

### 2.1 Current gate state

- `npm test -- --runInBand --silent`, `npm run lint`, and `npm run typecheck` are green.
- `npm run lint:full` is red in ~94 files. Most findings are mechanical `import/order`,
  `import/newline-after-import`, `import/no-duplicates`, `react/self-closing-comp`, and
  `object-shorthand`; the rest include boundary violations, hook dependency warnings, and small
  hygiene fixes.
- `npm run typecheck:full` is red with ~949 errors, but almost all are a single configuration
  problem: root `tsconfig.json` includes `cypress.config.ts`, whose Cypress types make global
  `expect` resolve as Chai `Assertion` instead of the Jest matcher type.
- `npm run format:check` is red across a wide set of legacy files and config files.
- `npm run build` compiles but fails while collecting page data.

### 2.2 Root causes verified during investigation

1. **Typecheck noise:** excluding `cypress/` and `cypress.config.ts` from the root typecheck graph
   and adding Jest/Node types collapses the error set to one production error:
   `components/Chats/Message/Announcement.tsx` passes a legacy `MessageType` where
   `MessageViewContext` requires `id` and `chatId`.
2. **Stale shims:** the five path shims in `tests/tsconfig.typecheck.json` point at modules that
   are mostly gone (`SignUpForm.tsx`, `hooks/useUsers.ts`, `lib/encryption.ts`), and the
   declarations in `tests/types/compat.d.ts` are no longer needed. Removing them and excluding
   Cypress leaves only the Announcement error.
3. **Build blocker 1:** `features/auth/ui/components/phone-number.tsx` has no `"use client"`
   directive, so importing `react-phone-number-input` through the auth barrel evaluates the
   browser-only library on the server. Adding `"use client"` unblocks page-data collection.
4. **Build blocker 2:** `/login` and `/verification` render containers that call
   `useSearchParams()` without a `Suspense` boundary. `/reset-password` already uses the correct
   `Suspense` + `FormLoading` pattern. Applying that pattern to the two pages makes `next build`
   pass.
5. **Lint coverage gap:** `lint:full` currently runs plain `next lint`, which covers only Next's
   default directories (`app/`, `components/`, `lib/`, etc.). It skips `features/`, `shared/`, and
   `tests/`, even though `.eslintrc.cjs` defines boundaries for those areas. Extra lint of those
   directories is small (~35 files / ~58 findings) and should be included.

### 2.3 Boundary findings

Full lint reports `import/no-restricted-paths` violations where app/legacy components import
`features/chat` internals directly (`client/use-chat-search`, `contract/managed-chat.inputs`,
`contract/chat.dto`, `domain/managed-chat`). These must be fixed by adding deliberate exports to
`features/chat/index.ts`, not by adding new ESLint suppressions.

## 3. Goals

1. All gate commands in §5 pass.
2. No temporary TypeScript path shims or compat declarations remain.
3. `next.config.mjs` no longer disables ESLint or TypeScript during builds.
4. Full lint covers `app/`, `components/`, `features/`, `lib/`, `shared/`, and `tests/`.
5. Feature-boundary violations are resolved through public APIs.
6. Formatting is clean under the existing Prettier config.
7. Backlog items in `follow-ups.md` §5 that this work resolves are updated.

## 4. Non-goals and constraints

- No backend changes; `backend/` remains read-only.
- No new dependencies.
- No new top-level Frontend folders.
- No new suppressions for boundary rules (`import/no-restricted-paths`, `no-restricted-imports`).
- Raw `fetch` remains confined to `shared/server/http.ts` and `shared/client/http.ts`; backend calls
  continue through `backendFetch` / `backendFetchEnvelope` with explicit `cache: "no-store"`.
- UUID-typed domain/contracts and ISO timestamp strings remain unchanged.
- Cypress test code itself is not rewritten; it is excluded from the app/build typecheck graph.
- Runtime behavior outside the two build blockers should not change.
- Implementation must not sweep unrelated uncommitted changes into commits. Commit only exact
  Frontend paths owned by this slice.

## 5. Gate definition

The refactor is done only when all of these pass from `Frontend/`:

| Gate             | Command                            | Notes                                                  |
| ---------------- | ---------------------------------- | ------------------------------------------------------ |
| Tests            | `npm test -- --runInBand --silent` | Existing acceptance gate.                              |
| Scoped lint      | `npm run lint`                     | Existing `next lint --dir tests`.                      |
| Scoped typecheck | `npm run typecheck`                | Tests-only config, after shims are removed.            |
| Full lint        | `npm run lint:full`                | Expanded to all source directories listed in §6.2.     |
| Full typecheck   | `npm run typecheck:full`           | Root config with Cypress excluded and Jest/Node types. |
| Format           | `npm run format:check`             | In scope by explicit user decision.                    |
| Build            | `npm run build`                    | With build-time lint/type checks enabled.              |

## 6. Design

### 6.1 Typecheck configuration

- Root `tsconfig.json`:
  - add `"types": ["jest", "node"]`;
  - exclude `cypress/`, `cypress.config.ts`, `.next/`, and `node_modules/`.
- `tests/tsconfig.typecheck.json`:
  - keep as the tests-only gate;
  - remove all temporary `paths` entries that point to `tests/types/shims/*.d.ts`;
  - remove the local `skipLibCheck` override because the root config already sets it.
- Delete `tests/types/shims/`, `tests/types/compat.d.ts`, and `tests/types/README.md` after the
  path entries are removed.
- Delete unused `components/Chats/Message/Announcement.tsx` after confirming it has no imports.
  If an import is discovered during implementation, stop and adapt its props instead of deleting.

### 6.2 Full lint cleanup

1. Change `lint:full` in `package.json` to lint all source directories explicitly:
   `next lint --dir app --dir components --dir features --dir lib --dir shared --dir tests`.
2. Apply mechanical fixes with ESLint's `--fix` (import order, duplicates, newline-after-import,
   object shorthand, self-closing JSX). Review the generated diff before continuing.
3. Manually fix remaining hygiene findings (`eqeqeq`, unused vars, useless fragments, hook
   dependencies) with behavior-preserving changes. Hook dependency changes must be reasoned about,
   not silenced.
4. Resolve `import/no-restricted-paths` by extending `features/chat/index.ts` with explicit
   client-safe exports: `useChatSearch`, `ChatSearchStatus`, `ManagedChatViewerRole`,
   `chatIdDtoSchema`, `memberRefSchema`, and `tokenInputSchema`. If implementation reveals another
   client-safe symbol needed by a caller, add it explicitly to the barrel. Do not export
   server-only APIs from the client-safe barrel.
5. Update app/legacy component imports to use `@/features/chat` public exports.

### 6.3 Build fixes

- Add `"use client";` to `features/auth/ui/components/phone-number.tsx`.
- In `app/(auth)/login/page.tsx`, wrap `LoginFormContainer` + `Oauth` in
  `<Suspense fallback={<FormLoading />}>`, matching `reset-password`.
- In `app/(auth)/verification/page.tsx`, wrap `VerificationContainer` in
  `<Suspense fallback={<FormLoading />}>`.
- Remove `eslint.ignoreDuringBuilds` and `typescript.ignoreBuildErrors` from `next.config.mjs`.
  Keep all other Next config (remote image patterns and server IP env selection) unchanged.

### 6.4 Formatting

- Run `npm run format` from `Frontend/` once after structural edits settle.
- Verify `npm run format:check` passes.
- Review the formatting diff for accidental semantic changes; Prettier formatting only.

### 6.5 Documentation

- Update `Frontend/docs/superpowers/follow-ups.md` §5 to mark the verification-debt rows resolved
  or superseded by this spec.
- Do not reopen deferred feature work from other sections.

## 7. Testing and verification strategy

- No new product tests are required for pure config/format changes.
- For the two build fixes, rely on `npm run build` as the regression gate; existing auth tests must
  remain green.
- For boundary fixes, `lint:full` is the regression gate; existing chat/search tests must remain
  green.
- Run all gates in §5 at the end, in a clean environment, and report exact commands/results.
- Run a final code review over the complete diff before declaring done.

## 8. Risks and mitigations

| Risk                                                         | Mitigation                                                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| ESLint auto-fix touches many files.                          | Run fix in a dedicated change set; review diff; keep no behavior edits mixed into mechanical fixes. |
| Prettier sweep is large.                                     | Run once after other edits; confirm only formatting changes; verify all tests afterward.            |
| New public exports leak server-only code into client barrel. | Export only client-safe domain/contract/hook symbols; `lint:full` and `next build` must pass.       |
| Hook dependency fixes change behavior.                       | Fix at the source with behavior-preserving dependencies; no disable comments.                       |
| Unrelated user changes exist in the working tree.            | Record them before starting; stage/commit only exact paths from this slice.                         |

## 9. Decision log

- **Chosen:** make all gates green in one refactor, including `format:check`.
- **Rejected:** keeping scoped gates and leaving build suppressions/shims (leaves debt unresolved).
- **Rejected:** adding ESLint suppressions for boundary violations (contradicts architecture rules).
- **Rejected:** splitting into multiple slices (user chose the all-gates end state).
- **Correction after design approval:** expand `lint:full` to cover `features/`, `shared/`, and
  `tests/`, because otherwise "full lint" does not check the configured architecture boundaries.
