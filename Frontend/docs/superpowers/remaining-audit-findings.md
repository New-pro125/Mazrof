# Remaining frontend audit findings

Snapshot date: 2026-11-29. Branch: `main` at `97b7ff8` (ahead of `origin/main` by 9 commits).
This is a read-only audit record, not an approved plan. No implementation was started when it was written.
The pre-existing working-tree changes in `Frontend/features/auth/actions/login.ts`,
`Frontend/features/auth/actions/oauth.ts`, and deleted `Frontend/.vs/**` were left untouched.

Selected next slice by the user: **Settings integration** (profile, privacy, blocks, sessions, devices).

## 1. Binding layered-architecture rules

- Feature/layer organization, no new top-level layer folders, server/client/pure separation, DTOs stop at `contract/` and gateways, no boundary suppressions — `Frontend/AGENTS.MD:7-19`.
- Layer homes: `domain`, `contract`, `server`/`actions`, `client`, `ui/components`, `ui/containers`, `ui/screens`, thin `app/` — `Frontend/AGENTS.MD:36-49`, `Frontend/AGENTS.MD:210-216`.
- Dependency matrix and generated ESLint zones — `Frontend/AGENTS.MD:83-120`, `Frontend/.eslintrc.cjs:45-136`, `Frontend/.eslintrc.cjs:363-365`.
- Barrels: features imported only via `index.ts` / `index.server.ts`; `index.ts` client-safe; explicit named exports; no `export *` — `Frontend/AGENTS.MD:100-108`, `Frontend/.eslintrc.cjs:114-133`, `Frontend/.eslintrc.cjs:404-408`.
- `shared/` imports no feature/app/legacy code; features may not import legacy — `Frontend/AGENTS.MD:100-110`, `Frontend/.eslintrc.cjs:30-44`, `Frontend/.eslintrc.cjs:108-156`.
- Raw `fetch` banned in feature layers; `process.env` only in `shared/config/**` or `shared/server/env.ts`; server-only APIs restricted to server layers — `Frontend/AGENTS.MD:111-118`, `Frontend/.eslintrc.cjs:155-305`.
- Server files need `server-only`; actions need `"use server"` and thin `ActionResult`; server-hydrated client state uses factory + context, never module singleton; no ad-hoc `useEffect` fetching — `Frontend/AGENTS.MD:122-303`, `Frontend/AGENTS.MD:412-416`.
- Legacy folders are migration-only; new code belongs in `features/` + `shared/` — `Frontend/AGENTS.MD:374-406`.
- Enforcement gap: `lint:full` covers `app,features,lib,shared,tests`, but layer policies only apply to `features/*/<layer>/**`; feature-root files and legacy dirs are not fully covered — `Frontend/package.json:10`, `Frontend/.eslintrc.cjs:396-403`.

## 2. Backend truth

- No `/api/v1` surface exists. Real prefixes: `/health`, `/api/auth`, `/api/auth/{google,github,facebook,oidc}`, `/api/chats`, `/api/media`, `/api/stories`, `/api/e2ee`, `/api/notifications` — `backend/src/app/application.ts:107-129`, `backend/src/core/http/openapi/documented-router.ts:41-86`.
- Canonical envelope: success `{success,data,message?,meta}`, error `{success,error,meta}` — `backend/src/core/http/response/api-response.ts:63-79,123-137`.
- Auth routes: `backend/src/modules/auth/web/routes/auth.router.ts:36-285`.
- Chat routes: `backend/src/modules/messages/web/routes/messages.router.ts:139-508`.
- Media routes: `backend/src/modules/media/web/routes/media.router.ts:26-50`.
- Stories routes: `backend/src/modules/stories/web/routes/story.router.ts:26-64`.
- E2EE routes: `backend/src/modules/e2ee/web/routes/e2ee.router.ts:27-90`.
- Notification routes: `backend/src/modules/notifications/web/notifications.router.ts:24-62`.

## 3. Critical findings

### C1 — Settings/profile/block/devices still use a non-existent `/api/v1` API

Evidence:

- Legacy services: `Frontend/services/User/index.ts:6,108-142`, `Frontend/services/Settings/index.ts:7-51`.
- Live consumers: `Frontend/app/page.tsx:10,62`, `Frontend/components/Settings/Settings.tsx:5,26-47`, `Frontend/components/Settings/ProfileForm.tsx:86-90`, `Frontend/components/Settings/RadioComponent.tsx:24-30`, `Frontend/components/Settings/Storage.tsx:38-46`, `Frontend/components/Chats/InputMessage/UploadFileOptions.tsx:50-63`, `Frontend/components/Settings/Block.tsx:7,22-63`, `Frontend/components/Settings/Devices.tsx:1-16`.
- Wrong envelope handling: `Frontend/lib/apiHandler.ts:24-27`, `Frontend/types/api.d.ts:1-17`.
- Wrong schema shape: `backend/src/modules/auth/web/dto/profile.schemas.ts:12-35`, `backend/src/modules/auth/web/dto/privacy.schemas.ts:7-24`.

Impact: settings load/save and unblock fail; failures may look successful; devices stays empty. `Block.tsx` hardcodes `blockerID=1`.

Remedy: route through `backendFetch` to `/api/auth/me`, `/api/auth/me/privacy`, `/api/auth/me/blocks`, `/api/auth/sessions`; use the canonical auth/session boundary; remove unsupported fields (email change, storage limits, `"contacts"` privacy).

### C2 — `app/page.tsx` is a thick client root

Evidence: `Frontend/app/page.tsx:1-68` performs router redirect, calls `getViewerAction()` in `useEffect`, wires `SessionContext.Provider`, hydrates `useWhoAmI`, and composes legacy `components/*`.

Violates: thin `app/` and no ad-hoc client fetching/hydration in pages — `Frontend/AGENTS.MD:48`, `Frontend/AGENTS.MD:194-216`.

Remedy: move orchestration into a feature-owned client container/screen; keep `app/page.tsx` to routing/screen composition; use the canonical auth/session boundary.

### C3 — Auth form types bypass `ui/components` restrictions

Evidence: `Frontend/features/auth/ui-form-types.ts:1-12`; consumers `Frontend/features/auth/ui/components/login-form.tsx:8`, `signup-form.tsx:14`, `forget-password-form.tsx:9`, `reset-password-form.tsx:9`.

Violates: `ui/components` presentational-only and `react-hook-form` restrictions — `Frontend/AGENTS.MD:203-209`, `Frontend/AGENTS.MD:321-338`, `Frontend/.eslintrc.cjs:285-295`.

Remedy: delete the shim; pass form control/register/render props from a `ui/containers` or `client/forms` owner, or move the form-bound components there.

### C4 — Admin Dashboard calls invented endpoints

Evidence: `Frontend/services/AdminDashboard/index.ts:5-63`, `Frontend/app/admin-dashboard/page.tsx:1-4`, `Frontend/components/AdminDashboard/AdminDashboard.tsx:14-47,64-84`; no admin module mounted — `backend/src/app/application.ts:107-120`; session-only gate — `Frontend/middleware.ts:19-43`.

Impact: empty lists; cosmetic ban/filter; no role protection.

Remedy: decide product direction first: hide/remove, role-gate, or add a real backend admin module. Do not simply repoint invented paths.

### C5 — Stories use the wrong contract and response shape

Evidence: `Frontend/services/Stories/Stories.ts:5-13,251-267`, `Frontend/lib/apiHandler.ts:19`, `Frontend/app/stories/create/write/page.tsx:47-61`, `Frontend/app/stories/create/photo/page.tsx:60-69`, `Frontend/app/stories/view/page.tsx:78-114,180`; backend `backend/src/modules/stories/web/dto/story.schemas.ts:19-26`, `backend/src/modules/stories/web/story.controller.ts:21-45`, `backend/src/modules/media/web/routes/media.router.ts:36-42`.

Impact: creation redirects as success but fails; viewer stays on “No stories to display.”

Remedy: upload via `/api/media/uploads`, finalize, then `POST /api/stories {caption,mediaKey}`; parse the canonical envelope; decide feed composition strategy.

## 4. Important findings

### Architecture

- Legacy auth/session duplicates: `Frontend/services/User/index.ts:1-167`, `Frontend/lib/apiHandler.ts:1-33`, `Frontend/store/OTPContext.ts:1-9`, `Frontend/store/user.ts:1-26`; migrated counterparts `Frontend/features/auth/client/otp-store.ts:1-21`, `Frontend/features/auth/index.ts:16-39`. Migrate callers to `features/auth` + shared HTTP gateways; delete dead duplicates.
- Feature-specific code in `shared/`: `Frontend/shared/ui/auth-icons.tsx:1-85`, `Frontend/shared/client/keys.ts:1-92`, `Frontend/shared/lib/session.ts:1-10`, split from `Frontend/features/auth/domain/session.ts:1-4`. Move auth icons/keys into `features/auth`; choose one canonical `SessionUser` owner.
- Legacy module singletons: `Frontend/store/user.ts:1-26`, `Frontend/store/settings.ts:1-18`, `Frontend/store/inputMessage.ts:1-69`, `Frontend/utils/inputMessage.ts`. Violates factory+context rule — `Frontend/AGENTS.MD:190-199`, `Frontend/AGENTS.MD:250-303`. Backlog `#107`.

### Backend integration

- Contacts/global/chat search and New Message are stubs: `Frontend/components/GlobalSearch/ContactsSearchBar.tsx:34-41`, `ContactsList.tsx:18-21`, `Frontend/components/Contacts/ContactsList.tsx:3-5`, `Frontend/components/SideBar/ChatsSearchBar.tsx:82-89`; integrated but uncalled `openDirectAction` at `Frontend/features/chat/actions/chats.ts:58-67` and `Frontend/features/chat/server/gateway.ts:66-72`; backend member search only at `backend/src/modules/messages/web/routes/messages.router.ts:231-238`. Backlog `#92`.
- Sticker/GIF picker is fixture-only: `Frontend/components/Chats/InputMessage/StickersGifs.tsx:7-22,13-15`, `Frontend/data.ts:2`; send only toasts “Unavailable.” Real media path: `Frontend/components/Chats/InputMessage/UploadingAlert.tsx:64-69`, `Frontend/features/chat/server/gateway.ts:128-135`. Backlog `#93`.
- Dead menu actions: `Frontend/components/PersonalChats/PersonalDropDownMenu.tsx:15-19`, `Frontend/components/Groups/GroupDropDownMenu.tsx:83-84`, `Frontend/components/Channels/ChannelDropDownMenu.tsx:92`. Backend supports blocks (`backend/src/modules/auth/web/routes/auth.router.ts:133-164`), mute and forward (`backend/src/modules/messages/web/routes/messages.router.ts:357-364,501-508`), no announcement route. Backlog `#91`, `#96`.
- Mock tooling remains: `Frontend/package.json:13`, `Frontend/services/mocks/server.js:2-21`, `Frontend/README.md:31-37`, `Frontend/.env.example:6-7`, `Frontend/next.config.mjs:24-28`; real config `Frontend/shared/config/env.ts:3-11`. Backlog `#106`.

## 5. Minor findings

### Architecture

- `Frontend/features/chat/index.ts:39-40` exports unused contract schemas from `Frontend/features/chat/contract/chat.dto.ts:5` and `managed-chat.inputs.ts:5,23`. Remove them.
- `Frontend/lib/cookiesActions.ts:1-28` is effectively dead (only `Frontend/tests/lib/cookiesActions.test.ts:3`) and uses `await cookies()` despite Next 14’s synchronous API. Delete both, or move real behavior into `shared/server/auth.ts`.

### Backend integration

- Group/channel creation visibility radios are decorative: `Frontend/components/Groups/GroupDialog.tsx:109-121`, `Frontend/components/Channels/ChannelDialog.tsx:106-131`; real visibility is applied later at `Frontend/features/chat/server/managed-chats.ts:59-69`, `Frontend/components/Groups/GroupSettings.tsx:49-55`. Backlog `#91`.
- Sidebar preview is local-only and blank after reload: `Frontend/components/SideBar/ChatsList.tsx:16-49`; backend shape `backend/src/modules/messages/web/chat-view.presenter.ts:7-26`; frontend DTO `Frontend/features/chat/contract/chat.dto.ts:16-30`. Backlog `#51`.
- Cypress login helpers still target `/api/v1`: `Frontend/cypress/support/commands.ts:95-108`, `Frontend/cypress/support/api.commands.ts:4-20`; usages `cypress/e2e/ui/home.spec.cy.ts:6`, `settings.spec.cy.ts:4`.

## 6. Already compliant / not debt

- `server-only` and `"use server"` directives present across `features/*/server/*.ts` and `features/*/actions/*.ts`.
- Feature barrels are explicit, client-safe, and split into `index.ts` / `index.server.ts` — `Frontend/features/auth/index.ts:1-39`, `Frontend/features/chat/index.ts:1-40`.
- Closed verification/import-boundary work not re-reported — `Frontend/docs/superpowers/follow-ups.md:100-105`.
- Shared HTTP plumbing correct — `Frontend/shared/server/http.ts:29-75`, `Frontend/shared/client/http.ts:10-23`, `Frontend/shared/config/env.ts:3-11`.
- Auth gateway, session refresh, OAuth callback, core 1:1 chat, managed chats, and media send are genuinely integrated.
- No production `backendFetch` call sites use `/api/v1`, admin, `/api/e2ee`, or `/api/notifications`.

## 7. Open decisions

- Open backlog rows: `#51`, `#91-96`, `#106-107`; also `#94-95` remain open but were not re-reported. Verify-only: `#48`, `#66`, `#76`. Resolved/declined: `#100-105`, `#114-119`.
- `#91` is partly stale: groups/channels now have real integration, but menu actions and creation-time visibility remain.
- Decide: Admin Dashboard removal/role-gating/backend scope; global search endpoint; stories feed composition; whether `/api/e2ee` and `/api/notifications` are intentionally backend-only; canonical `SessionUser` owner; legacy lint coverage; unsupported settings fields; legacy UI feature-shell owner.

## 8. Gates and integration constraints

From `Frontend/`, the required gates are:

1. `npm test -- --runInBand --silent`
2. `npm run lint`
3. `npm run typecheck`
4. `npm run lint:full`
5. `npm run typecheck:full`
6. `npm run format:check`
7. `npm run build`

Constraints for the original audit: `backend/` read-only; no new dependencies; no new top-level Frontend folders; no new boundary-rule suppressions; raw `fetch` confined to `shared/server/http.ts` / `shared/client/http.ts`; backend calls through `backendFetch` / `backendFetchEnvelope` with explicit `cache: "no-store"`; commit only exact paths; no push or PR.

## 9. Decision log for the selected slice (2026-11-29)

The user selected **Settings integration** as the next slice and made these decisions during brainstorming:

1. Unsupported controls should get real backend support rather than being removed.
2. Of the unsupported capabilities, add exactly: avatar/photo upload, email change with verification, and persistent storage-limit preferences. Do **not** add `"contacts"` privacy; remove that UI option.
3. Use Approach A: extend the existing backend `auth` module with `/api/auth/me/*` subresources and add a frontend `features/settings` feature. Cross-module media access must go through a `core` port.
4. Storage-limit preferences are client-side upload gates only; backend `MEDIA_MAX_BYTES` remains the authoritative hard cap. No media→auth dependency is added.
5. Bootstrap the settings provider in the session-gated root layout, not by converting `app/page.tsx` to a server component and not by fetching on mount.
6. Email change verifies the new address, does not require a current password, bumps `sessionVersion`, revokes refresh tokens, and forces re-login on success.
7. Contacts privacy is removed from the UI; `screenName` maps to backend `displayName` with no new backend field.
8. The current session is shown as “This device” and is not revocable from the devices list.
9. Old avatar objects are not deleted in this slice unless the media service already exposes a safe release operation.
10. Cypress settings specs are updated in this slice.
11. `lib/apiHandler.ts` stays because Admin/Stories still use it; `store/user.ts` stays because `app/page.tsx` still hydrates the viewer from it.
12. Backend `AGENTS.md` is now in scope: modules depend on `core` only, new routes use `DocumentedRouter` + Zod + `ApiResponse`, migrations are generated (never hand-edited after apply), and `npm run verify` is required.

The design spec follows in `2026-11-29-settings-integration-design.md`.

## 10. Post-slice status (2026-11-29)

The settings integration slice resolves C1 and the settings/profile/privacy/blocks/devices portion of the architecture findings: legacy settings consumers now route through `features/settings`, `backendFetch`, and the real `/api/auth/me*`, `/api/auth/me/privacy`, `/api/auth/me/blocks`, `/api/auth/me/storage-preferences`, `/api/auth/me/avatar`, `/api/auth/me/email-change`, and `/api/auth/sessions` endpoints. C2-C5 and every remaining Important/Minor row above stay open.

The Cypress login helper `/api/v1` gap remains open separately: `cypress/support/commands.ts:95-108` and `cypress/support/api.commands.ts:4-20` still target the removed route. This note is a status record only; the historical audit body is unchanged.

## 11. Post-migration status (2026-11-30)

The component-to-feature migration resolves component ownership and the UI-shell-owner decision recorded above: the Settings shell, Admin, Error, Contacts,
Groups, Channels, SideBar, Voicecalls, and PersonalChats now live in `Frontend/features/**` with `Frontend/shared/ui` primitives. The legacy `components/`,
`provider/`, `store/`, and `utils/` source folders are removed, `components` is gone from `LEGACY`, and `lint:full` covers `app`, `features`, `lib`, `shared`,
and `tests`. The historical audit body above is unchanged.

Still OPEN: the Cypress `/api/v1` helper gap in `Frontend/cypress/support/commands.ts:95-108` and
`Frontend/cypress/support/api.commands.ts:4-20`, and the Cypress `it.only` at `Frontend/cypress/e2e/ui/home.spec.cy.ts:163`. Cypress runtime was not executed
in the migration gates; only `npx prettier --check 'cypress/**/*.{ts,tsx}'` and `npx tsc --noEmit -p cypress/tsconfig.json` were run. Other Important/Minor
rows above are unchanged.
