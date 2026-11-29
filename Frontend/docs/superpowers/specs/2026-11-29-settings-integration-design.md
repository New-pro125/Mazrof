# Settings integration design

Date: 2026-11-29
Status: approved design; implementation plan pending
Scope: full-stack, with `backend/` now writable for this slice

## 1. Intent and success criteria

Replace the legacy Settings stack (`services/Settings`, `services/User`, `lib/apiHandler`, `store/settings`, and `components/Settings/*`) with a layered `Frontend/features/settings` feature backed by real `/api/auth` endpoints, and add the backend capabilities the current UI expects but the API does not yet have: avatar upload wiring, verified email change, and persistent storage-limit preferences.

Success looks like:

- Profile, privacy, blocks, sessions, avatar, email change, and storage preferences load and save against real backend routes using the canonical `{success,data,...}` envelope.
- No Settings surface calls `/api/v1`, sends raw `fetch`, reads `NEXT_SERVER_IP`, or assumes `{status,data}`.
- Unsupported `"contacts"` privacy is gone; `screenName` is mapped to backend `displayName`.
- An email change verifies the new address before replacing the current one and forces re-authentication after commit.
- All backend and frontend gates pass, including `backend` `npm run verify` and the seven `Frontend/` gates.
- The remaining audit findings stay recorded in `Frontend/docs/superpowers/remaining-audit-findings.md` for later slices.

## 2. Decisions already made

1. Unsupported controls get real backend support rather than removal, except `"contacts"` privacy.
2. Backend additions are limited to: avatar/photo upload wiring, email change with verification, and persistent storage-limit preferences.
3. Placement is Approach A: extend the existing backend `auth` module with `/api/auth/me/*` subresources; add `Frontend/features/settings`.
4. Cross-module media access goes through a `core` port; `auth` never imports `media`.
5. Storage preferences are client-side upload gates only. Backend `MEDIA_MAX_BYTES` remains the hard cap; no media→auth dependency is added.
6. The settings provider is bootstrapped in an async, session-gated `app/layout.tsx`. `app/page.tsx` is not converted to a server component in this slice.
7. Email change verifies the new address, requires no current password (OAuth-safe), bumps `sessionVersion`, revokes refresh tokens, and forces re-login on success.
8. Contacts privacy is removed from the UI; backend visibility stays `everyone|nobody`.
9. The current session is labeled “This device” and cannot be revoked from the devices list.
10. Old avatar objects are not deleted in this slice; a later slice may add cleanup if the media service exposes a safe release operation.
11. Cypress settings specs are updated.
12. `lib/apiHandler.ts` remains because Admin/Stories still use it. `store/user.ts` remains because `app/page.tsx` still hydrates the viewer from it.
13. Backend rules from `backend/AGENTS.md` apply: modules depend on `core` only, controllers use `DocumentedRouter` + Zod + `ApiResponse`, migrations are generated and reviewed, and `npm run verify` is required.

## 3. Backend design

### 3.1 Persistence

In `backend/src/core/database/schema/auth.schema.ts` and the schema barrel:

- `user_storage_preferences`: `userId` PK/FK to `users`, `auto_download_size_limit` integer not null default 50, `max_limit_file_size` integer not null default 50, `created_at`/`updated_at`, and a check that both values are between 1 and 500 inclusive.
- `email_change_requests`: `id` uuidv7 PK, `userId` FK, `email` (pending normalized address), `code_hash`, `expires_at`, `attempts` default 0, `consumed_at`, `requested_ip`, `created_at`/`updated_at`. Add a partial unique index on active rows per user, an index on pending email, and reuse the configured OTP TTL/attempt/cooldown values.
- Keep `users.avatarKey` as the stored private object key. Do not store signed URLs.

Generate one Drizzle migration with `npm run db:generate`; review the SQL; never edit an applied migration.

### 3.2 Ports, repositories, and services

Add in the auth module:

- `StoragePreferenceRepository` port + Postgres implementation + `StoragePreferenceService` returning lazy defaults 50/50.
- `EmailChangeRepository` port + Postgres implementation + `EmailChangeService`. It reuses the existing password hasher, OTP generator, TTL/attempt/cooldown config, and email sender, but keeps change-request codes separate from initial-verification codes.
- Avatar presentation through the existing `core` media-access port. A small `AvatarService` validates that a `mediaId` is ready, owned, and image content type, then writes the server-derived object key through the user repository.
- Extend the `/api/auth/me` presentation to include `avatarUrl`, `avatarUrlExpiresAt`, and `pendingEmail` in addition to the existing user fields. The signed URL is produced at presentation time through the core media port; `avatarKey` remains opaque to clients.

### 3.3 Routes and contracts

All routes are bearer-authenticated and registered through `DocumentedRouter` with Zod schemas and `ApiResponse`.

| Method | Path | Body | Success | Notes |
| --- | --- | --- | --- | --- |
| `GET` | `/api/auth/me` | — | 200 enriched me | Adds `avatarUrl`, `avatarUrlExpiresAt`, `pendingEmail`. |
| `PATCH` | `/api/auth/me` | `{displayName?,username?,bio?,phone?}` | 200 enriched me | Unchanged write contract; `screenName` is not added. |
| `GET` | `/api/auth/me/privacy` | — | 200 privacy | Existing `everyone|nobody` + boolean contract. |
| `PATCH` | `/api/auth/me/privacy` | privacy subset | 200 privacy | Existing contract; rejects `contacts`. |
| `GET` | `/api/auth/me/blocks` | — | 200 blocked users | Existing contract. |
| `POST` | `/api/auth/me/blocks` | `{userId}` | 204 | Existing contract. |
| `DELETE` | `/api/auth/me/blocks/:userId` | — | 204 | Existing contract. |
| `GET` | `/api/auth/sessions` | — | 200 sessions | Existing contract. |
| `DELETE` | `/api/auth/sessions/:id` | — | 204 | Existing contract. |
| `POST` | `/api/auth/me/avatar` | `{mediaId: uuid}` | 200 enriched me | Ready, owned, image media only. |
| `DELETE` | `/api/auth/me/avatar` | — | 200 enriched me | Clears `avatarKey`. |
| `POST` | `/api/auth/me/email-change` | `{email}` | 202 message | Stores pending email, sends OTP to new address, doubles as resend. |
| `POST` | `/api/auth/me/email-change/verify` | `{code}` | 204 | Commits new email and revokes sessions. |
| `GET` | `/api/auth/me/storage-preferences` | — | 200 preferences | Lazy defaults 50/50. |
| `PATCH` | `/api/auth/me/storage-preferences` | `{autoDownloadSizeLimit?,maxLimitFileSize?}` | 200 preferences | Integers 1–500; empty body rejected. |

No new public error codes are introduced. Invalid avatar references, non-image media, and out-of-range storage values map to `VALIDATION_ERROR`; unknown or not-owned media maps to `NOT_FOUND`; email/pending-email uniqueness failures map to `CONFLICT`; OTP failures and cooldown map to the existing `OTP_*` and `RATE_LIMITED` codes.

### 3.4 Email-change invariants

- Normalize the new email the same way registration does; reject it if it matches the current email.
- Check uniqueness against both current `users.email` and active pending emails; uniqueness races surface as `409 CONFLICT`.
- The current email and `emailVerifiedAt` are not changed until verification succeeds.
- Verification is transactional: consume the OTP, replace `users.email`, clear pending state, set `emailVerifiedAt`, bump `sessionVersion`, and revoke refresh tokens.
- No password check is required, so OAuth-only accounts can change email.
- Reusing the request endpoint before expiry reissues the code under the existing cooldown rules and invalidates older active codes.

### 3.5 Avatar invariants

- Accept a `mediaId`, never a client-supplied object key or signed URL.
- Validate readiness, ownership, and image content type through the core media port. Pending, foreign, quarantined, or non-image media is rejected.
- Store only the server-derived object key in `users.avatarKey`.
- Present a short-lived signed URL in `/me` responses; clients must not treat it as permanent.
- Old-object deletion is out of scope for this slice.

### 3.6 Documentation

Update `backend/README.md` so `avatarKey` is no longer described as read-only and the new routes/preferences are documented. No new environment variables are expected; if any are added, update `.env.example` too.

## 4. Frontend design

### 4.1 New feature: `Frontend/features/settings/`

Create only the needed layer folders; no new top-level Frontend folders.

- `domain/`: `ViewerSettings`, `PrivacySettings`, `BlockedUser`, `SessionItem`, `StoragePreferences`, `EmailChangeState`; pure normalization from legacy names (`screenName` → `displayName`).
- `contract/`: DTO schemas and mappers for me/profile, privacy, blocks, sessions, storage preferences, avatar, and email change. DTOs never leave `contract/`.
- `server/`: `gateway.ts` using `backendFetch`/`backendFetchEnvelope` with explicit `cache: "no-store"` and `requireSession()`; `cache.ts` owns per-user tags and invalidation; `queries.ts` and `commands.ts` contain server use cases; `index.server.ts` exposes only layout/screen-facing reads.
- `actions/`: thin `"use server"` `ActionResult` adapters for profile, privacy, blocks, sessions, avatar, email change, and storage preferences.
- `client/`: factory + context settings store, hooks, form schemas, and client gateway reads. Server-hydrated state is never a module singleton.
- `ui/components/`: presentational profile form, privacy radios, block list, devices list, storage sliders, avatar control, and email-change form.
- `ui/containers/`: client boundary that exports `SettingsProvider` and connects hooks/actions to components; this is what the server layout imports.

`index.ts` stays client-safe and exports only domain types, actions, provider, and hooks. `index.server.ts` exports server queries. No `export *`; no deep cross-feature imports.

### 4.2 Provider bootstrap

`app/layout.tsx` becomes async and session-gated:

- If `getSession()` returns no session, render `children` unchanged.
- If a session exists, read a settings snapshot through `features/settings/index.server.ts` and render `<SettingsProvider initial={snapshot}>{children}</SettingsProvider>`. The snapshot contains profile/me, privacy, blocks, sessions, storage preferences, and pending-email state.
- A settings-read failure renders the provider with safe defaults plus an `initialError`; the Settings UI shows a retry state instead of crashing the whole shell.

`app/page.tsx` keeps its current client orchestration in this slice. The only change there is replacing the legacy `<Settings />` mount with the migrated settings container. The thick-root finding remains open in the findings file.

### 4.3 State and data flow

Read: server query → DTO parse/map → domain props → `SettingsProvider` → container → presentational component.

Write: component callback → container → action → command → gateway → backend → invalidate tags → `ActionResult` → provider/hook update. `server/cache.ts` defines one tag builder per user that includes the user id (`settingsCache.tags.all(userId)`); mutations invalidate that tag. Use `router.refresh()` only when the layout-level snapshot must change or after an email-change redirect; do not use it as a substitute for store updates.

### 4.4 UI behavior changes

- Profile: submit `displayName`, `username`, `bio`, `phone`; remove email, photo base64, and `screenName` persistence. Map the existing screen-name field to `displayName`.
- Avatar: replace base64 handling with presigned upload → finalize → `POST /me/avatar`; display through `avatarUrl` from `/me`.
- Privacy: remove the `contacts` option; use `profilePhotoVisibility`, `lastSeenVisibility`, `storiesVisibility`, and boolean `readReceiptsEnabled`; hydrate from `GET /me/privacy`.
- Blocks: remove `blockerID=1`; list backend shape (`id`, `username`, `displayName`, `avatarKey`, `blockedAt`); unblock only removes optimistically after a successful `204`.
- Devices: render sessions from `GET /api/auth/sessions`; label the session with `current: true` as “This device” and disable its revoke button.
- Storage: persist the two sliders through `/me/storage-preferences`; `UploadFileOptions.tsx` reads the provider value returned by the query rather than the render-time Zustand snapshot, fixing the first-selection stale read.
- Email change: submit the new address, show verification UI in the existing OTP flow, and redirect to login with a clear “email changed, sign in again” state after `204`.

Migrate active `store/settings.ts` consumers (including Settings surfaces, SideBar, ChatsSearchBar, UploadingAlert, Nav, Logout, and display components) to the new `useSettings` hook. Delete `store/settings.ts` and `services/Settings/index.ts` only after their last caller is gone. `services/User/index.ts` loses its block functions; its other unused exports remain for a later cleanup slice. `lib/apiHandler.ts` stays.

## 5. Error handling

- Gateways translate `HttpError`, `UnauthorizedError`, and contract parse failures; actions return `ActionResult` using `shared/lib/action-result.ts`.
- Field-level validation errors from Zod are surfaced through `fieldErrors` in forms.
- `204` responses are treated as success with `null` data; they never remove UI state on a 400/500.
- OTP cooldown uses the backend `Retry-After`/`RATE_LIMITED` response.
- Email-change commit forces re-login rather than attempting to reuse a token invalidated by `sessionVersion`.
- Settings-read failure in the layout degrades to provider defaults + retry state; it does not blank the app shell.

## 6. Testing strategy

### Backend

- Extend `tests/integration/auth/profile.test.ts` for avatar ready/owned/image validation, clearing, and signed URL presentation.
- Add email-change integration tests: OTP sent to new address, cooldown, uniqueness, wrong code, successful commit, `sessionVersion` bump, and old refresh token rejection.
- Add storage-preference tests: defaults, patch, 1–500 validation, empty-body rejection.
- Update OpenAPI contract/parity tests for every new route and DTO field.

### Frontend

- Add gateway, action, contract, and provider tests under `tests/settings/`, mocking `backendFetch`/`backendFetchEnvelope` in the style of `tests/auth/server.test.ts`.
- Update `ProfileForm`, `RadioComponent`, `Storage`, `UploadFileOptions`, `Verification`, and UI-container tests to use `ActionResult` + canonical envelopes instead of `{status,data}` service mocks.
- Add block and session happy/error-path tests that assert no optimistic removal on failure.
- Add a regression test for the upload-gate first-selection bug.
- Update `cypress/e2e/ui/settings.spec.cy.ts` to stop asserting email persistence, `screenName`, and `contacts`.

### Gates

- Backend: `npm run verify`, plus smoke tests for at least one success and one error path on each new endpoint.
- Frontend: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`, `npm run lint:full`, `npm run typecheck:full`, `npm run format:check`, `npm run build`.

## 7. Rollout and cleanup

1. Backend schema, ports, services, controllers, routes, docs, and tests.
2. Frontend contract/server/actions/client layers and provider.
3. Migrate settings UI and active store consumers.
4. Update Jest/Cypress tests.
5. Delete migrated legacy files only after their last caller is gone.
6. Run all gates. Commit only exact changed paths. Do not push or open a PR.

## 8. Risks and mitigations

- **Email takeover:** mitigated by OTP to the new address, pending state, uniqueness checks, and session revocation on commit.
- **Stale token after email change:** expected; UI redirects to login instead of retrying with the invalid token.
- **Signed URL expiry:** clients treat `avatarUrl` as short-lived and refresh through `/me`; no signed URL is persisted.
- **Migration drift:** generate and review the SQL; run `npm run db:check`.
- **Broad store migration:** migrate active `store/settings.ts` consumers mechanically and delete the store only after zero callers remain.
- **Accidental scope creep:** Admin Dashboard, Stories, search, stickers, E2EE/notifications, MFA settings UI, server-side storage enforcement, and the thick `app/page.tsx` refactor remain separate slices.

## 9. Non-goals

- Thick `app/page.tsx` refactor.
- Admin Dashboard, Stories, contacts/global search, stickers, E2EE/notifications.
- MFA settings UI and password-change UI beyond existing auth actions.
- `"contacts"` privacy backend support.
- Server-side enforcement of per-user storage limits.
- Deletion of old avatar objects.
- Removal of `/api/v1` usage outside Settings (Admin/Stories remain).
- Push, PR, or branch merge.

## 10. References

- Audit record: `Frontend/docs/superpowers/remaining-audit-findings.md`.
- Frontend architecture rules: `Frontend/AGENTS.MD`.
- Backend architecture rules: `backend/AGENTS.md`.
- Backend API guide: `backend/README.md`.
