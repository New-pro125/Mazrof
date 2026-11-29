# Component-to-feature migration design

Date: 2026-11-29
Status: approved design; implementation plan pending
Scope: `Frontend/` only; behavior-preserving architecture migration plus deferred frontend Minors

## 1. Intent and success criteria

Move every file under `Frontend/components/` into the feature slice that owns it, relocate the legacy dependencies those files need into the owning feature or `shared/`, colocate their tests, and delete `components/` once nothing imports it.

Success looks like:

- `Frontend/components/` contains no files and is removed; `components` is removed from `LEGACY` in `Frontend/.eslintrc.cjs`.
- Every migrated component lives in `features/<feature>/ui/components`, `ui/containers`, or the rare `ui/screens` layer, with a kebab-case filename and a PascalCase named export.
- `app/` composes features through their public barrels; no app or feature file uses `@/components/...` or a deep feature import.
- Cross-feature dependencies are one-way and expressed through public barrels or app-level composition; there are no import cycles and no boundary-rule suppressions.
- Legacy dependencies needed by migrated components (`store/`, `types/`, `services/`, `lib/`, `provider/`, `utils/`, `data.ts`) are relocated behavior-preservingly into the owning feature or `shared/`. Remaining legacy folders may exist only if they still serve unrelated, untouched code (for example Stories services).
- Tests that characterize migrated components live in the owning feature's `__tests__/` folder; imports and Jest mocks are updated to public feature paths.
- All deferred frontend Minors from the settings integration ledger are fixed and covered where behavior changes.
- Frontend gates pass: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`, `npm run lint:full`, `npm run typecheck:full`, `npm run format:check`, `npm run build`.
- No push, PR, or merge. Protected dirty paths stay untouched and unstaged.

## 2. Decisions already made

1. One spec and one phased plan cover all component groups; no sub-slices.
2. Every domain group gets or joins a feature slice with full ownership: `admin`, `auth`, `chat`, `channels`, `contacts`, `error`, `global-search`, `groups`, `personal-chats`, `settings`, `side-bar`, `voicecalls`.
3. Shell-only composition belongs in `app/`; cross-feature menus and room dispatch are passed as props/slots rather than creating circular feature imports.
4. Dependencies required by migrated components are relocated behavior-preservingly into the owning feature or `shared/`; unrelated legacy code is not swept into this slice.
5. Component tests are colocated in each feature's `__tests__/` folder; global tests are updated to feature barrels.
6. All deferred frontend Minors are folded into the relevant feature tasks.
7. Commits use exact paths; protected dirty paths are never staged.

## 3. Ownership and file-placement map

| Legacy group | Owning feature | Destination and notes |
| --- | --- | --- |
| `components/AdminDashboard/` | new `admin` | `ui/components/admin-dashboard.tsx`; admin service/types move into `admin/contract`, `admin/domain`, `admin/client/gateway.ts`. |
| `components/Auth/` | `auth` | Folder is empty; no source move. Its tests move to `features/auth/__tests__/ui/`. |
| `components/Chats/` | `chat` | Message/markup pieces in `ui/components/`; `ChatRoom`, `ManagedChatRoom`, `ManagedComposer`, `ChatLayout`, `InfoChatBar`, and input-message orchestration in `ui/containers/`. |
| `components/Chats/Message/` | `chat` | Presentational message pieces in `ui/components/message/`; action dialogs in `ui/containers/message/`. |
| `components/Chats/InputMessage/` | `chat` | Presentational pieces in `ui/components/input-message/`; composer/upload/recording orchestration in `ui/containers/input-message/`. |
| `components/Channels/` | new `channels` | Dialogs, menus, and member controls in `ui/components/`; `ChannelChats` in `ui/containers/`. |
| `components/Contacts/` | new `contacts` | `ui/components/` plus contacts sidebar container. |
| `components/Error/` | new `error` | `ui/components/error-page.tsx`; imported by `app/error.tsx` and `app/Error/page.tsx` through the public barrel. |
| `components/GlobalSearch/` | new `global-search` | `ui/components/` plus global-search sidebar container; local domain search-result shapes replace legacy `types/channel`, `types/group`, `types/user` imports. |
| `components/Groups/` | new `groups` | Dialogs, menus, member controls in `ui/components/`; `GroupChats` in `ui/containers/`. |
| `components/PersonalChats/` | new `personal-chats` | `PersonalChat` container and `PersonalDropDownMenu` component. |
| `components/Settings/` | `settings` | Legacy shell panels in `ui/components/`; keep behavior while switching remaining direct service calls to the existing settings public API. |
| `components/SideBar/` | new `side-bar` | Shell pieces in `ui/components/`; `SideBar` container composed from `app/page.tsx`. Generated avatar is promoted to `shared/ui/generated-avatar.tsx` because Stories also uses it. |
| `components/Voicecalls/` | new `voicecalls` | `ui/components/voicecall.tsx`; exported for chat's info bar. |

`app/page.tsx` keeps its existing viewer/session bootstrap but imports public feature barrels only. A small local `app/chat-room.tsx` shell owns the direct-vs-managed dispatch and `markRead` effect. It passes optional `directRoom`, `groupMenu`, and `channelMenu` slots to `chat`, so `chat` never imports `personal-chats`, `groups`, or `channels`. This breaks the current `chat ↔ personal-chats` and `chat ↔ groups/channels` cycles while preserving rendered output and behavior.

## 4. Layer placement and public API rules

- `ui/components`: presentational only; props in, callbacks out; no client hooks, stores, navigation, or fetching.
- `ui/containers`: the `"use client"` boundary; may use feature `client/` hooks, shared client helpers, and `next/navigation`.
- `ui/screens`: reserved for async server components; this slice only uses it if a moved page-level component is genuinely server-rendered.
- `domain/`: plain domain shapes and pure functions moved from `types/*` and `utils/*`.
- `contract/`: DTO schemas/mappers moved from `services/*` where a boundary exists; DTOs never leave the layer.
- `client/`: stores, providers, hooks, and browser gateways moved from `store/*`, `provider/*`, and `utils/*`.
- `server/`: only when a moved dependency is genuinely server-only; use `index.server.ts` for any server-facing exports.
- `index.ts`: explicit named exports only, no `export *`, client-safe. Cross-feature imports and `app/` use only this file. Inside a feature, imports are relative.
- `index.server.ts`: server-only exports; no client code imports it.

## 5. Dependency relocation

Relocate only what migrated components actually need:

- `store/inputMessage.ts` → `features/chat/client/input-message-store.tsx`.
- `provider/MessageProvider/*` → `features/chat/client/message-provider.tsx`; update the Jest manual mock path.
- `types/inputMessage.ts` → `features/chat/domain/input-message.ts`; pure helpers from `utils/inputMessage.ts` split between `features/chat/domain/` (message-specific) and `shared/lib/` (generic file helpers).
- `utils/icons.tsx` → `shared/ui/icons.tsx` (used by at least three features).
- `store/user.ts` → `features/auth/client/viewer-store.tsx`; `app/page.tsx` imports it through `features/auth`.
- `store/settings.ts`-compatible UI-state hooks and block/session calls are already in `features/settings`; the remaining legacy Settings shell files use that public API, and `services/User` block functions are deleted after their last caller moves.
- `lib/apiHandler.ts` and `types/request.ts` → `shared/client/http.ts` (with the request type colocated there) for the Admin gateway; update `tests/lib/apihandler.test.ts`.
- `data.ts` sticker/GIF data → `features/chat/client/stickers-data.ts` if it remains live after the move.
- `types/SideBar.ts` shell props → `shared/lib/shell-props.ts` (three-feature promotion).
- `utils/settings.ts` and `utils/genAvatar.ts` → the owning feature's `domain/` or `shared/lib/` as appropriate.

Unrelated legacy folders (for example Stories services) may remain; they are explicit non-goals.

## 6. Test relocation

- Move `tests/components/<Group>/*` into `features/<feature>/__tests__/ui/` (or `__tests__/containers/`), preserving test intent and rewriting imports/mocks to feature barrels.
- Keep existing feature-level tests (`tests/auth`, `tests/chat`, `tests/settings`, `tests/shared`) in place unless they import a moved legacy path.
- Move `tests/components/Auth/*` to `features/auth/__tests__/ui/`.
- Move `tests/components/Stories/*` to `tests/app/stories/` because they target `app/stories/*`, not a component slice.
- Update `tests/chat/legacy-removal.test.tsx`, `tests/settings/*`, `tests/__mocks__/provider/MessageProvider`, Cypress specs, and any global assertions that reference `@/components/...`.
- Add or preserve characterization coverage for every moved behavior-changing Minor in §8. No snapshots.

## 7. Import and lint strategy

- No compatibility barrels under `components/`; migration commits update all imports in the same phase as the moved files.
- `app/` and features import other features only through `features/<f>/index.ts`; `import/no-cycle` and `import/no-restricted-paths` must stay clean without suppressions.
- `LEGACY` in `.eslintrc.cjs` is trimmed only when a folder is actually deleted. Never suppress boundary rules.
- Prettier formats all moved files; no hand-formatting.

## 8. Deferred frontend Minors included

The following ledger items are in scope; backend-only Minors are not.

- **Task 5:** remove duplicate/unused `userIdSchema` vs `blockUserSchema`; keep one schema in `settings/contract` and use it in actions/tests. Remove the no-op `revalidateTag` call only if reads remain `no-store`; otherwise make invalidation meaningful with a test. Strengthen direct command/invalidation assertions where the migration touches those tests. Correct the report-only action-count wording as documentation accuracy, not a code change.
- **Task 6:** remove unnecessary `useMemo` from the constant actions object; replace brittle exact `Object.keys` ordering assertions with set/property assertions.
- **Task 7:** unify visible status wording and ARIA roles (`role="alert"` for errors), and make the MB label follow slider drags and failed saves; cover both with component tests.
- **Task 9:** strengthen block/session failure assertions so they do not exercise a test-local closure; remove the empty metadata span; add pending/disabled state to unblock/revoke buttons with tests.
- **Task 10:** remove dead `useWhoCanAttributes` draft-state mapping from the migrated PrivacySecurity panel; replace the inert barrel mock in `upload-gate.test.tsx` with an assertion that actually observes the public export; correct the added-vs-modified report wording as documentation accuracy, not a code change.
- **Task 11:** fix the follow-ups/audit status wording so resolved settings areas and the still-open Cypress helper gap are not conflated.
- **Task 1–4 and other backend Minors:** deferred; not part of this frontend slice.

## 9. Sequencing

1. Seed `shared/` primitives and relocate legacy dependencies needed by the first features; update all callers and tests. Keep gates green.
2. Migrate `settings` legacy shell files and fix all settings Minors.
3. Migrate `chat` and its message/input-message trees; introduce the app-level chat shell slots to break cycles.
4. Migrate `personal-chats`, `channels`, `groups`, `voicecalls`, and `side-bar`; wire the app shell slots.
5. Migrate `contacts`, `global-search`, `error`, `admin`, and auth shell tests.
6. Relocate all component tests, update Cypress/global tests, delete `components/`, trim `LEGACY`, and fix docs Minors.
7. Run all gates, review the whole diff, and commit exact paths per phase. Do not push, merge, or open a PR.

Each phase is behavior-preserving, has characterization tests before destructive moves, and ends with the focused suite plus full gates green.

## 10. Risks and mitigations

- **Import cycles:** app-level slots and one-way feature barrels; `import/no-cycle` is the gate.
- **Mock path breakage:** update Jest manual mocks and barrel mocks in the same commit as the move.
- **Accidental behavior drift:** characterization tests before moves; keep endpoint/envelope semantics unchanged for relocated gateways.
- **Oversized commits:** phase by feature group with exact-path commits; never stage protected dirty paths.
- **Legacy folder residue:** track remaining legacy imports explicitly; only delete a folder when zero live callers remain.
- **Formatting churn:** run Prettier through the project script; do not hand-format moved files.

## 11. Non-goals

- Backend changes and backend deferred Minors.
- Stories/Admin backend redesign beyond behavior-preserving gateway relocation.
- New visual design, design-system files, or user-visible feature changes beyond the listed Minors.
- Cypress runtime debugging beyond import/spec updates.
- Push, PR, merge, or worktree deletion.

## 12. References

- Approved design flow: this conversation's brainstorming decisions.
- Prior slice ledger: `.superpowers/sdd/2026-11-29-settings-integration/progress.md`.
- Architecture rules: `Frontend/AGENTS.MD`.
- Boundary config: `Frontend/.eslintrc.cjs`.
- Prior spec precedent: `Frontend/docs/superpowers/specs/2026-11-29-settings-integration-design.md`.
