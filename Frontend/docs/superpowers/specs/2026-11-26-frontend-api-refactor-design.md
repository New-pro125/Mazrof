# Frontend API Integration Refactor — Design Spec

**Date:** 2026-11-26
**Status:** Approved for planning (design sections 1–3 approved 2026-11-26)
**Scope:** `Frontend/` only. Backend code is consumed as-is; only its configuration (CORS, OAuth redirect) may need adjusting outside this repo.

## 1. Intent and success criteria

The existing Next 14 frontend talks to a mock `json-server`, an obsolete `/api/v1` path, cookie-based auth, and a module-singleton Socket.IO client. The goal is to reorganize it into the feature/layer architecture mandated by `Frontend/AGENTS.MD` and integrate it with the real Express backend in `../backend`.

Success looks like:

1. UI is visually and structurally unchanged: same markup, text, Tailwind classes, and user-visible feedback. Files may move and props may change when wrapped in containers.
2. Server code, client code, pure code, wire shapes (DTOs), domain models, form inputs, server caching, and client caching each have exactly one home; dependencies point one way.
3. Auth flows use the real backend; no `next-auth` OAuth config, no client-written `connect.sid` / `user_type`, no hardcoded `blockerID=1`, no logged private keys, no raw `fetch` or hardcoded `localhost:4000` in feature code.
4. The first feature (`auth`) is migrated end-to-end, with characterization and layer tests green, and a repeatable playbook exists for the remaining features.
5. `npm run lint`, `npx tsc --noEmit`, and `npm test` pass for the migrated surface; boundary lint rules are never suppressed.

Explicit exceptions to "behavior-preserving": placeholder handlers (message delete/edit/forward logging to console, hardcoded IDs, secret logging) become real backend-backed operations with the same visible feedback. Loss of instant realtime is temporary: the backend has no WebSocket server, so a typed client socket adapter ships with a disconnected transport and is later fed by REST polling / Web Push.

## 2. Current state (evidence)

- 113 `.tsx` components in 18 folders; 17 route files; 59 Jest files; 4 Cypress specs.
- `services/*` calls `${NEXT_SERVER_IP}api/v1/...`, `http://localhost:4000/contactsList`, and `/chatsList`. `lib/apiHandler.ts` is the single raw-fetch wrapper; it never checks `response.ok` and stringifies bodies twice in `services/Stories/Stories.ts`.
- `auth.ts` configures NextAuth Google/GitHub but has no route and no consumer. `components/Auth/Oauth.tsx` uses plain anchors. `middleware.ts` trusts a client-written `user_type` cookie.
- `lib/socket.ts` is a mutable module singleton; `provider/SocketProvider/SocketProvider.tsx` bootstraps chats/messages on two exact paths and writes into module-level Zustand stores.
- `store/user.ts`, `store/settings.ts`, `store/inputMessage.ts`, and `hooks/use-toast.ts` are module singletons; several are hydrated from network data.
- Types in `types/user.ts` and `types/Message.d.ts` mix backend DTOs with client/store shapes.
- Several existing tests are stale: `tests/utils/apihandler.test.ts` expects a throw on `ok:false` that never occurs; ChatsList/ContactsList/GlobalSearch ContactsList tests mock nonexistent `useSelectedChatId` store hooks; `AdminDashboard.test.tsx` is fully commented out; Cypress has `it.only` entries.

Backend contract (from `../backend/src` and `../backend/README.md`):

- Base is `http://localhost:4000`; routes are `/api/auth`, `/api/chats`, `/api/stories`, `/api/media`, `/api/e2ee`, `/api/notifications` — there is no `/api/v1`.
- Success envelope: `{ success: true, data, message?, meta }`; error envelope: `{ success: false, error: { code, message, details }, meta }`. Lists live in `data`; pagination in `meta.pagination.nextCursor`; `204` has no body.
- Auth is `Authorization: Bearer <accessToken>`; refresh token is a JSON body field at `POST /api/auth/token/refresh` with rotation. OAuth begins at `GET /api/auth/oauth/{provider}` and returns a single-use `code` to `OAUTH_SUCCESS_REDIRECT`, exchanged at `POST /api/auth/token/grant`.
- IDs are UUID/uuidv7 strings, fields are camelCase, history is `limit` + `cursor` (not `page`), and there is no WebSocket/Socket.IO server (Web Push carries identifiers only).
- CORS is an allowlist: configure `APP_ORIGIN`/`APP_ORIGINS` to the Next origin.

`.eslintrc.cjs` already defines the feature/shared boundary zones, package bans, layer policies, kebab-case and named-export rules, and generation of zones from folders on disk. `package.json` lacks `typecheck`, `format`, and `format:check` scripts described in AGENTS.md §11. `next.config.mjs` disables lint and TypeScript build failures for the legacy code.

## 3. Decisions (agreed with the human partner)

| Decision      | Choice                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------- |
| Scope         | Shared foundation + `auth` vertical slice + repeatable per-feature playbook                             |
| First slice   | `auth`                                                                                                  |
| Session       | httpOnly cookie bridge; Bearer tokens never exposed to JS; `requireSession()` in `shared/server/auth`   |
| Realtime seam | Typed client event adapter with pluggable transport; disconnected in foundation, polling/Web Push later |
| UI constraint | Visual/DOM identical; files may move, props may change, JSX output may not                              |
| Stub behavior | Replace with real backend calls, preserving visible feedback                                            |
| Strategy      | Incremental strangler with ESLint-enforced boundaries, not big-bang                                     |

## 4. Architecture

### 4.1 `shared/` foundation (seed first)

- `shared/lib/`: `cn`, `ActionResult`, typed errors (`AppError`, `ContractError`, `HttpError`, `UnauthorizedError`), pure date/phone helpers. `shared/lib/errors.ts` is the only error definition site.
- `shared/config/`: zod-validated public env (`NEXT_PUBLIC_API_BASE_URL`); the only place besides `shared/server/env.ts` that reads `process.env`.
- `shared/server/`: `env.ts` (secrets), `http.ts` (`backendFetch(path, { cache, ... })` with a required cache policy), `auth.ts` (`getSession`, `requireSession`, cookie read/refresh, no next-auth OAuth).
- `shared/client/`: `http.ts` (browser gateway helper), `session.ts` (`useSession` wrapper), `socket.ts` (typed events with pluggable transport), media/key helpers moved out of `utils/`.
- `shared/ui/`: the 23 Radix/cva wrappers from `components/ui/*`, moved with their styling unchanged. No feature imports a third-party UI package directly.

Rules: `shared/` imports no feature, no `app/`, no legacy folder. `shared/ui` knows no feature.

### 4.2 `features/auth/`

Create only needed layers:

```
features/auth/
  index.ts                 client-safe public API (named exports only)
  index.server.ts          server-only public API (screens, queries, invalidation)
  domain/                  user/session entities, verification/MFA rules (pure)
  contract/                auth DTO schemas + mappers + action input schemas
  server/                  gateway.ts, cache.ts, queries.ts, commands.ts
  actions/                 use server adapters
  client/                  hooks, form schemas, session/key helpers, socket handlers if any
  ui/components/           moved presentational auth components (JSX unchanged)
  ui/containers/           client boundary wiring hooks to components
  ui/screens/              async server components composing pages
  __tests__/               cross-layer tests
```

Every server file starts with `import "server-only"`; actions with `"use server"`; containers and store/context factories with `"use client"`. No DTO reaches `domain/`, stores, or `ui/components`.

### 4.3 `app/` and root files

- Auth pages (`login`, `signup`, `verification`, `forget-password`, `reset-password`) render screens/containers only; no logic or fetching in `page.tsx`.
- `app/layout.tsx` keeps providers only. `middleware.ts` gates on presence of the httpOnly session cookie; admin/verified-email decisions come from `requireSession()` in screens/actions, never from a client-controlled cookie.
- Add a thin `app/api/auth/oauth/callback/route.ts`: exchange `code` at `POST /api/auth/token/grant`, set cookies, redirect. Configure backend `OAUTH_SUCCESS_REDIRECT` to this path (backend config change, outside this repo's code).
- Delete dead `auth.ts` (next-auth config) and `utils/Oauth.ts` once no consumer remains. `components/Auth/Oauth.tsx` keeps its rendered buttons; hrefs point to real backend OAuth routes.

### 4.4 Legacy folders

`components/`, `hooks/`, `lib/`, `services/`, `store/`, `types/`, `utils/`, `provider/` remain for non-migrated features. Existing ESLint zones forbid `features/` and `shared/` from importing them. A legacy file is touched only when its dependency is part of the current slice. Empty legacy folders are removed from `.eslintrc.cjs`'s `LEGACY` list at the end.

## 5. Data flow

### 5.1 Read

`backend JSON` → `shared/server/http.ts` (enforce cache policy, unwrap envelope, map transport errors) → `features/auth/server/gateway.ts` (`schema.parse` DTO → `toUser`/`toSession` mapper) → `server/queries.ts` (React `cache()` for per-request reuse) → `ui/screens.tsx` → plain domain props → `ui/containers` → `ui/components`.

### 5.2 Write

`ui/components` callback → `ui/containers` → `client/` hook (form values from `contract/*.inputs.ts` extended in `client/forms/`) → `actions/*.ts` (`requireSession()` → `safeParse` → `server/commands.ts` → invalidate tags) → `server/gateway.ts` (mapper → DTO body) → backend → `ActionResult<T>` → hook updates store or calls `router.refresh()`.

### 5.3 Three shapes, three owners

- DTO (wire): `features/auth/contract/*.dto.ts` with `z.infer` types; field names/casing/nullability/dates converted only in `*.mapper.ts`.
- Domain: `features/auth/domain/*.ts`, plain serializable data and pure functions; injected `now`, no `Date.now()`, no classes.
- Form values: `features/auth/contract/*.inputs.ts` shared by form and action; UI-only fields extend them in `client/forms/`.

### 5.4 Session and errors

- Login/signup actions receive validated input, call backend, set httpOnly `access_token` and `refresh_token` cookies (SameSite=Lax, secure in production), and return a domain user. `getSession()` resolves the user from `GET /api/auth/me`, memoized with React `cache()` per request. A 401 triggers one refresh-and-retry with rotation; a failed refresh clears cookies and returns `UnauthorizedError`.
- Client-side storage of the signup private key remains in sessionStorage to preserve behavior, but all key/payload console logging is removed; the code lives in `features/auth/client/`.
- Zod issues are logged in gateways as `ContractError`, never rendered to users. Actions convert expected failures to `ActionResult` with `fieldErrors`; unexpected errors go to `error.tsx`.
- Server reads of per-user data use `cache: "no-store"`. Any shared data declares TTLs/tags once in `features/auth/server/cache.ts`; only actions invalidate tags.

### 5.5 Realtime adapter

`shared/client/socket.ts` exports a typed emitter/listener API for `message:sent` / `message:receive` with a pluggable transport interface. The foundation provides a disconnected transport that preserves call signatures (no-op subscribe/send). The later chat slice supplies a polling transport backed by `GET /api/chats/:chatId/messages` with `cursor`, plus optional Web Push target registration. Components continue receiving callbacks/props, so their JSX is unchanged.

## 6. Auth slice endpoint mapping

| Current form / service              | Backend endpoint                                        | Notes                                                                                                                                                                                                    |
| ----------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SignupWithEmail`                   | `POST /api/auth/register` then `PATCH /api/auth/me`     | Register accepts `email`/`displayName`/`password`; username and phone are patched onto the profile with the returned Bearer token; password ≥12 chars; key generation stays client-side; logging removed |
| `VerifyEmailCode` / `SendEmailCode` | `POST /api/auth/email/verify`, `/email/resend`          | 6-digit code; OTP context preserved in `client/`                                                                                                                                                         |
| `LoginWithEmail`                    | `POST /api/auth/login`                                  | 202 MFA challenge: store `challengeToken` in client state; verification form then calls `/api/auth/mfa/verify` with the same markup                                                                      |
| `getWhoAmI` / `getUserId`           | `GET /api/auth/me`                                      | single source of truth; domain `SessionUser`                                                                                                                                                             |
| `resetPassword`                     | `POST /api/auth/password/forgot`                        | 202 with message; same toast                                                                                                                                                                             |
| `changePassword`                    | `POST /api/auth/password/verify-otp`, `/password/reset` | `resetToken` + `newPassword`                                                                                                                                                                             |
| `logout`                            | `POST /api/auth/logout`                                 | revoke refresh token, clear cookies                                                                                                                                                                      |
| `Oauth.tsx` anchors                 | `GET /api/auth/oauth/github`, `/google`                 | callback route exchanges code and sets cookies                                                                                                                                                           |
| 401 anywhere in auth slice          | `POST /api/auth/token/refresh`                          | body `{ refreshToken }`, rotate once                                                                                                                                                                     |

Blocked-user calls (`blockerID=1`) and other non-auth features are migrated in their own slices using the real endpoints (`/api/auth/me/blocks`, `/api/chats/...`, etc.).

## 7. Testing and verification

1. Before moving a file, add characterization tests that capture the current rendered DOM (query by role/test id, no snapshots) and current form feedback for that component. Fix stale tests so the baseline describes runtime behavior.
2. Per AGENTS.md §10:
   - `domain/`: pure unit tests, no mocks or jsdom.
   - `contract/`: mapper tests plus fixture parsing against real backend-shaped fixtures.
   - `server/`: mock `backendFetch`; assert explicit cache policy, envelope unwrapping, DTO parsing, and returned domain objects.
   - `actions/`: mock `server/commands`; cover validation errors, unauthorized, and tag invalidation.
   - `client/`: hooks via Testing Library with fake gateway/store; no real network or sockets.
   - `ui/components`: render with props, query by role. `ui/containers`: one happy path + one error with a fake hook.
3. Add `typecheck`, `format`, and `format:check` scripts to `package.json` to match AGENTS.md §11 (no new dependencies).
4. After every migrated step: `npm run lint`, `npx tsc --noEmit`, `npm test`. Boundary rules (`import/no-restricted-paths`, `no-restricted-imports`, `no-restricted-globals`, `no-restricted-syntax`, `import/no-cycle`) are never disabled.
5. Final acceptance for this spec: auth slice green, no feature/shared imports of legacy folders, no DTO in UI/store/domain, every `backendFetch` has an explicit cache policy, `index.ts` client-safe, no secret logging, and UI DOM unchanged (verified by characterization tests and manual spot-check of auth pages). Remove `eslint.ignoreDuringBuilds` and `typescript.ignoreBuildErrors` only once legacy code no longer produces errors.

## 8. Repeatable playbook for remaining features

For each feature (suggested order: contacts → chats → settings → groups → channels → stories → admin → media/notifications):

1. Characterization tests for current behavior.
2. Extract `domain/` types and pure rules.
3. Add `contract/` DTO schemas, mappers, inputs; parse real backend fixtures.
4. Add `server/` (gateway, cache, queries, commands) and/or `client/gateway.ts`.
5. Add `actions/` for mutations.
6. Move stores, hooks, socket handlers into `client/` (factory + provider for hydrated stores; no module singletons for server-fed data).
7. Split UI into `components/`, `containers/`, `screens/`; keep JSX output identical.
8. Reduce `app/` routes to thin renders; add `index.ts` / `index.server.ts`.
9. Delete legacy files; remove empty legacy entries from `.eslintrc.cjs`.

## 9. Risks and mitigations

| Risk                                                                           | Mitigation                                                                                                                             |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Backend MFA/captcha enabled by default; UI has no dedicated MFA/captcha fields | Reuse existing OTP form for MFA; add captcha token behind a client helper without changing markup; document env requirements in README |
| Backend IDs are UUIDs; mock data and sticker IDs are numbers                   | DTO mappers convert at the boundary; static sticker/gif data stays UI-only in the chat slice                                           |
| Stale tests fail for reasons unrelated to a step                               | Repair to describe actual runtime behavior in the same step; never delete coverage silently                                            |
| OAuth backend routes conditional on provider config                            | Keep buttons; set hrefs to backend routes; callback route handles the code exchange; document required backend env                     |
| Loss of realtime after removing the singleton socket                           | Typed adapter preserves component contracts; polling transport is first follow-up after auth                                           |
| Shared Data Cache leaking per-user data                                        | `no-store` for per-user reads; tags include user id; no `cookies()`/`headers()` inside `unstable_cache` callbacks                      |

## 10. Out of scope

- Backend source changes or new realtime server.
- Visual redesign or Tailwind changes.
- Full migration of non-auth features (covered only by the playbook).
- E2EE protocol implementation beyond preserving the existing signup key generation and removing key logging.
- Notification delivery internals; only the typed seam and later client target registration are in scope.

## 11. Implementation constraints discovered during planning

- Backend `register` accepts only `email`, `displayName`, `password`, and optional captcha/device context. It does **not** accept `username` or `phone`; those fields belong to `PATCH /api/auth/me` and are validated there with `^[a-z][a-z0-9_]{4,31}$` and E.164. The auth slice therefore registers with the accepted fields and immediately patches the profile with `username` and `phone` using the returned access token. The two signup validation messages for password length and username format are updated to match those backend rules; this remains the only permitted visible-copy change. Login keeps its existing 8-character rule because backend login accepts 1–128.
- Backend `AuthenticatedUser` has no role claim. The client-written `user_type` cookie and middleware's admin-route gate cannot be recreated from real session data. The auth slice removes that gate and redirects authenticated users to `/`; `/admin-dashboard` remains routed but its data integration belongs to the later admin slice.
- Captcha is optional in backend config but the UI has no captcha widget. The auth slice requires `CAPTCHA_ENABLED=false` for local integration; adding a visible widget is a separate UI task and is not part of this spec.
- Backend IDs are uuidv7 strings; contract schemas must accept UUIDv7, not only UUIDv1–v5.
- Message-only endpoints (`POST /api/auth/password/forgot`, `/api/auth/email/resend`) put their copy in the envelope `message` with `data: null`; `POST /api/auth/password/reset` returns `204`. The typed gateway must expose envelope messages so the existing toast titles/descriptions keep working; the reset toast keeps its title and uses a fixed description because the backend supplies no body.
- Browser OAuth logins for MFA-enabled users redirect to `OAUTH_MFA_REDIRECT` with a `challenge` query parameter. Local setup must point it at `/verification`; the verification container seeds its OTP context from `?challenge=` so the unchanged OTP screen can call `/api/auth/mfa/verify`.
- MFA verification codes are six digits in this UI. Backend MFA also accepts 6–64 character recovery codes; that flow stays out of scope and is documented as a limitation.
