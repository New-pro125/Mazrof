# Frontend follow-ups (living backlog)

Items deliberately left undone after the auth refactor, the direct-chat backend integration, and the
direct-chat media integration. This document is a record, not an approved plan: each item needs its own
brainstorm/spec/plan before implementation.

Last updated: 2026-11-30. Status legend: **open** (not started), **verify** (recorded as deferred; current
status unconfirmed), **user** (requires action outside the code repo). Priority is a rough ordering hint,
not a commitment.

## Source keys

| Key    | Source                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------ |
| `M`    | `Frontend/docs/superpowers/specs/2026-11-28-media-messaging-integration-design.md` (committed)         |
| `ML`   | Local scratch ledger `.superpowers/sdd/2026-11-28-media-messaging-integration/progress.md` (untracked) |
| `C`    | `Frontend/docs/superpowers/specs/2026-11-28-backend-chat-design.md` (committed)                        |
| `CL`   | Local scratch ledger `.superpowers/sdd/2026-11-28-backend-chat/progress.md` (untracked)                |
| `AL`   | Local scratch ledger `.superpowers/sdd/2026-11-26-frontend-api-refactor/progress.md` (untracked)       |
| `CODE` | Frontend source inventory from this review; concrete paths are listed in each row                      |

Scratch ledgers are not committed, so every item below is stated in full here and does not depend on those
files surviving. Backend-only deferred items stay in `backend/docs/superpowers/reviews/deferred-items.json`
and are not duplicated here.

## 1. Media messaging (completed feature, remaining polish)

| Item                                                                                                                  | Source                                                                     | Priority | Status |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------- | ------ |
| Derive the voice-note blob MIME type from the `MediaRecorder` output instead of relying on a guessed/normalized type. | `ML:25`                                                                    | Medium   | open   |
| Normalize the optimistic message `contentType` and blank captions so previews match the settled server message.       | `ML:25`                                                                    | Medium   | open   |
| Revoke object URLs created for file and voice previews when the preview is replaced or the component unmounts.        | `ML:25`                                                                    | Medium   | open   |
| Add a real `FormData`-across-server-action boundary test (current tests mock the boundary).                           | `ML:25`                                                                    | Medium   | open   |
| Add explicit signed-URL refresh for older message pages; only selected-chat page 1 is refreshed by polling.           | `M:154`                                                                    | Medium   | open   |
| Add a client-side chat-type guard before a media send so non-direct chats cannot enter the direct-only pipeline.      | `M:156-163`; `CODE`                                                        | Medium   | open   |
| Export `sendMediaMessageAction` from `features/chat/index.ts`; today `polling-transport.ts` imports it directly.      | `CODE: features/chat/actions/chats.ts:137`, `features/chat/index.ts:22-31` | Low      | open   |

## 2. Direct-chat backend integration minors

| Item                                                                                                                                           | Source           | Priority | Status |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------- | ------ |
| `paginationMetaDtoSchema` requires `nextCursor`; generic offset-paginated meta without it would throw.                                         | `CL:53`          | Low      | open   |
| `mergeMessages` matches optimistic messages only via `incoming.clientId` vs `current[].id`; nonconforming temp ids would linger.               | `CL:54`          | Medium   | open   |
| `tests/chat/server.test.ts` write assertions cover calls 0, 1, 4, 5 only; PATCH, mark-read, reply, and no-`messageId` branches are unasserted. | `CL:61`          | Low      | open   |
| `jest.clearAllMocks()` leaves resolved implementations installed, allowing order-dependent mock leakage.                                       | `CL:62`, `CL:68` | Low      | open   |
| `fetchMessages` terminal-page fallback triggers only on absent `meta`; backend cursor responses always include `pagination.nextCursor`.        | `CL:63`          | Low      | open   |
| `tests/chat/actions.test.ts` command mock omits `editText`, `forwardText`, `openDirect`; future tests would see `undefined`.                   | `CL:67`          | Medium   | open   |
| Only four of eight chat actions have behavioral assertions; edit/forward/open/list still rely on typecheck until new work covers them.         | `CL:69`          | Medium   | verify |
| `ChatLayout.test.tsx` has a dead `useChatStore.setState` line that looks load-bearing but is not.                                              | `CL:85`          | Low      | open   |
| "Load older messages" button presence is asserted, but the click → `loadOlder(CHAT_ID)` call is not.                                           | `CL:86`          | Low      | open   |
| Sidebar preview/tombstone/zero-unread branches are not covered; live media with `body: null` renders a blank preview (UX polish deferred).     | `CL:87`          | Medium   | open   |
| `ChatLayout.test.tsx` mocks `isTombstone`, so live-media-not-tombstone is verified only by the domain test.                                    | `CL:88`          | Low      | open   |
| `EditMessage.tsx` throws on `!result.ok` without a catch or form error.                                                                        | `CL:96`          | Medium   | open   |
| `ForwardMessage.tsx` uses only `recipients[0]` even though multiple checkboxes render.                                                         | `CL:96`          | Medium   | open   |
| Error-branch casts remain in three message write-flow components.                                                                              | `CL:96`          | Low      | open   |
| SideBar mobile-class regression asserts via `container.innerHTML` because of the lint rule; brittle but compliant.                             | `CL:104`         | Low      | open   |
| Global-search branch coverage is shallow; empty-state strings are asserted but interaction branches are minimal by design.                     | `CL:105`         | Low      | open   |
| Repeated poll failures are not counted or surfaced; there is no UI consumer yet.                                                               | `CL:125`         | Low      | open   |

## 3. Auth refactor minors

| Item                                                                                                                         | Source           | Priority | Status |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------- | -------- | ------ |
| Stale `@/lib/encryption` entries remain in `tests/types/README.md`.                                                          | `AL:35`          | Low      | open   |
| Unreachable `"Request failed"` fallback in `clientFetch` (kept verbatim from the brief).                                     | `AL:35`          | Low      | open   |
| Pre-existing jsdom `fetch` noise in tests.                                                                                   | `AL:35`          | Low      | verify |
| Icon wrappers accept `ref` even though plain function components cannot forward it; no caller passes one.                    | `AL:36`          | Low      | open   |
| Email `max(254)` is not mirrored in client Zod inputs.                                                                       | `AL:37`          | Low      | open   |
| Negative username test also uses a too-short password, so rejection is ambiguous.                                            | `AL:37`          | Low      | open   |
| Key-leak test omits `publicKey` on the profile body and serialized-JSON assertions.                                          | `AL:37`          | Low      | open   |
| Thin coverage of remaining commands (PATCH body contents, key stripping, non-register cache policies).                       | `AL:38`          | Low      | open   |
| Stale "eight tests" line in the Task 7 report.                                                                               | `AL:38`          | Low      | open   |
| `"error" in result` guards can silently skip.                                                                                | `AL:39`          | Low      | open   |
| Dynamic `requireSession` import redundancy.                                                                                  | `AL:39`          | Low      | open   |
| Weak `accessToken` fixture in the no-token test; missing direct tests for unauthorized/guard branches.                       | `AL:39`          | Low      | open   |
| MFA context with null `challengeToken` silently falls back to email verification (brief-prescribed; verify intended UX).     | `AL:40`          | Medium   | verify |
| Unused `otp` prop in the verification page.                                                                                  | `AL:41`          | Low      | open   |
| Pre-existing `any` types in the moved input-field component.                                                                 | `AL:41`          | Low      | open   |
| Defensive `?? ""` in the login container.                                                                                    | `AL:41`          | Low      | open   |
| Failed profile PATCH during signup leaves the account created but re-registration blocked; accepted pushback, not a blocker. | `AL:44`, `AL:46` | Medium   | open   |
| React 18.3.1 has no `cache()`; reviewer memoization note was deferred by ruling.                                             | `AL:44`          | Low      | open   |
| Scoped-lint-script approach retained by Task 1 ruling.                                                                       | `AL:44`          | Low      | open   |
| Stale root error after a later successful resend.                                                                            | `AL:46`          | Low      | open   |
| `verifiedResetTokenDtoSchema` lives in `password.inputs.ts` instead of `*.dto.ts` (spec §5.3).                               | `AL:46`          | Low      | open   |
| In-memory OTP context is lost on refresh.                                                                                    | `AL:46`          | Medium   | open   |

## 4. Deferred feature areas (not started)

| Area                                                                                                                  | Evidence                                                                                                                                                                                                                                                                                                              | Notes                                                                                              |
| --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Groups & channels                                                                                                     | `C:172`; `components/Groups/GroupChats/GroupChats.tsx`, `components/Channels/ChannelChats/ChannelChats.tsx`, `components/Chats/ChatRoom.tsx:25-29`; legacy `services/Group/`, `services/Channel/`, `GroupSettings.tsx`, `ChannelSettings.tsx`, `ChannelDialog.tsx`, `ChannelDropDownMenu.tsx`, `MuteNotification.tsx` | **Next feature selected by the user**; needs its own brainstorm → spec → plan.                     |
| Contacts & global/chat search                                                                                         | `components/GlobalSearch/ContactsList.tsx:19-21`, `ContactsSearchBar.tsx:33-36`, `components/SideBar/ChatsSearchBar.tsx:74-80`, `components/Contacts/ContactsList.tsx`                                                                                                                                                | Stub/unavailable views; `openDirectAction` has no UI entry point.                                  |
| Stickers & GIF sends                                                                                                  | `M:156-163`; `components/Chats/InputMessage/StickersGifs.tsx:11-13`                                                                                                                                                                                                                                                   | Picker UI exists but send only shows an "Unavailable" toast.                                       |
| Ready-`mediaId` attach and standalone upload/finalize UI                                                              | `M:156-163`                                                                                                                                                                                                                                                                                                           | Backend already supports media references; frontend has no attach flow.                            |
| Image dimension extraction                                                                                            | `M:47`, `M:156-163`                                                                                                                                                                                                                                                                                                   | No `width`/`height` sent with image uploads.                                                       |
| Pins (including expiry), replies, mentions, drafts, mute, self-destruct, search, notifications/web-push, secret chats | `C:171-175`; `M:156-163`; `features/chat/domain/chat.ts`; `components/Chats/Message/MessageDialog.tsx:33,36`; `components/PersonalChats/PersonalDropDownMenu.tsx:16-18`; `components/Chats/Message/PinnedMessage.tsx`; `components/Voicecalls/Voicecall.tsx`                                                          | Schema fields exist; actions/hooks/UI wiring does not. Split into coherent slices before planning. |

## 5. Tooling and verification debt

| Item                                                                                                                                                   | Evidence                                                                                                                           | Priority |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | -------- |
| Full test, lint, typecheck, format, and build gates are green; `lint:full` covers `app/`, `features/`, `lib/`, `shared/`, and `tests/`. | `2026-11-28-verification-debt-design.md`                                                                                           | Resolved |
| Temporary TypeScript path shims and compat declarations were removed.                                                                                  | `tests/tsconfig.typecheck.json`                                                                                                    | Resolved |
| Root typecheck excludes Cypress config and uses Jest/Node types; the unused `Announcement.tsx` was deleted.                                            | `tsconfig.json`, `components/Chats/Message/Announcement.tsx`                                                                       | Resolved |
| Build-time ESLint and TypeScript checks are enabled; auth pages now use client/Suspense boundaries correctly.                                          | `next.config.mjs`, `features/auth/ui/components/phone-number.tsx`, `app/(auth)/login/page.tsx`, `app/(auth)/verification/page.tsx` | Resolved |
| Settings profile, privacy, blocks, devices, avatar, email change, and storage are now backend-integrated in this slice.                                  | `2026-11-29-settings-integration`; `features/settings/**`                                                                         | Resolved |
| Cypress `loginByApi` now uses the real backend login route and installs httpOnly session cookies; the dead duplicate helper was removed.                  | `cypress/support/commands.ts`, `cypress/e2e/api/login-helper.spec.cy.ts`                                                       | Resolved |
| README still documents json-server mocks and auth-only setup; mock fixtures remain in `services/mocks/`.                                               | `README.md:29-45`; `services/mocks/db.json`, `services/mocks/server.js`                                                            | Low      |
| Legacy input helpers and singleton stores still consumed by upload/sticker UI.                                                                         | `utils/inputMessage.ts:20-83`; `store/inputMessage.ts:14-57`                                                                       | Medium   |

Status update (2026-11-30, component-to-feature migration and Cypress debt fix): component ownership, the Settings shell, Admin, Error, Contacts, Groups,
Channels, SideBar, Voicecalls, and PersonalChats are resolved in `features/**` and `shared/ui`; the legacy `components/`, `provider/`, `store/`, and
`utils/` source folders are removed. The Cypress `/api/v1` helper gap (row above) and the `it.only` entry are resolved: `loginByApi` calls
`POST http://localhost:4000/api/auth/login`, reads `{ success, data: { user, tokens } }`, and sets the httpOnly `access_token`/`refresh_token` cookies
used by the app. A regression spec asserts the returned user and cookie flags. Cypress runtime was executed: the new login-helper spec passes, but the
legacy UI specs still have 35 failures and 5 skips against the real backend (mostly old signup/social selectors and app-level server-action failures),
so the full suite is not green.

## 6. Operator actions (outside code scope)

- Rotate `AUTH_SECRET`, `AUTH_GOOGLE_SECRET`, `AUTH_GITHUB_SECRET`, and the Google/GitHub OAuth provider credentials; update local `.env.local`. (`CL:117`)
- Scrub git history for the removed `Frontend/.env` that held live-looking secrets; code removal and ignore rules landed in `aa46060`, but rotation and history rewriting are user actions. (`AL:43`, `AL:47`)

## 7. Resolved or deliberately declined — do not re-open without new evidence

- Voice-note send/reset race: fixed in `95eef48` with an in-flight regression test (`ML:24`).
- Polling 401 handling and per-poll mark-read: fixed in `28b1e65`; dedupe/skip-optimistic follow-up in `60b4d7d` (`CL:121-129`).
- Failed profile PATCH was ruled non-blocking: a valid password still lets the user log in; only re-registration with the same email fails (`AL:44`).
- Backend-only rulings C1–C6, T1–T4, R1–R19 are tracked in `backend/docs/superpowers/reviews/deferred-items.json`.

## 8. Cypress legacy suite fixes (2026-11-30)

Status update (2026-11-30, Cypress legacy suite stabilization on `main`): the focused legacy UI stabilization plan was executed inline with TDD/runtime verification and static gates.

Resolved in this slice:

- Signup Cypress flows aligned with current RHF/validation behavior and stable selectors.
- OAuth Cypress checks made deterministic (no real provider journeys/credentials).
- Home Cypress selectors/seeding stabilized; undefined chat-result guards added in chat client/polling transport.
- Settings email-change actions accept scalar raw or schema-shaped object payloads; settings range interaction stabilized in support/helpers.
- Stories Cypress aligned to current `/stories` UI flow and stubs `GET/POST **/api/stories`; stories endpoints use `${publicConfig.apiBaseUrl}/api/stories`.

Verification evidence (2026-11-30):

- Static gates passed on final tree: `pnpm run lint`, `pnpm run typecheck`, `pnpm run lint:full`, `pnpm run typecheck:full`, `pnpm run format:check`, `pnpm exec prettier --check 'cypress/**/*.{ts,tsx}'`, `pnpm exec tsc --noEmit -p cypress/tsconfig.json`, `pnpm test --runInBand --silent` (111 suites, 527 tests), `pnpm run build`.
- Cypress runtime: `auth.spec.cy.ts` 27/27 passing, `home.spec.cy.ts` 5/5 passing, `stories.spec.cy.ts` 2/2 passing (rerun after Redis rate-limit flush cleared environment 429 cascade). Logs: `/tmp/opencode/cypress-final.log`, `/tmp/opencode/cypress-final-rerun.log`.

Remaining / explicitly deferred:

- `Frontend/cypress/e2e/ui/settings.spec.cy.ts` ignored for the rest of this plan by user direction; 2 known failing tests remain unresolved (range interaction/no-change, mocked verify redirect). Full Cypress suite is **not green** until these are addressed.
- Stories still uses the legacy client response shape and a browser fetch without bearer-token integration; it is now stubbed in Cypress and needs a real feature-slice/server-action migration before end-to-end backend verification.
