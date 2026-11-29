# Task 5 report — Frontend settings contract, server, and action layers

## Status

DONE_WITH_CONCERNS — implementation, tests, and commit are complete. Two full frontend gates
fail only on pre-existing, out-of-scope files (details below); all Task 5 files pass every gate.

## What was implemented

Created the `Frontend/features/settings` layers required by the brief:

- `domain/settings.ts`: `ViewerSettings`, `PrivacySettings`, `BlockedUser`, `SessionItem`,
  `StoragePreferences`, `SettingsSnapshot`.
- `contract/`: zod 3 schemas and mappers (`me.ts` with all backend Task 4 fields including
  `avatarKey`, `avatarUrl`, `avatarUrlExpiresAt`, `pendingEmail`; `privacy.ts`, `blocks.ts`,
  `sessions.ts`, `storage.ts`), plus `inputs.ts` for all action inputs. All validation uses
  `z.string().uuid()/.email()/.url()/.datetime()`; no zod 4 APIs.
- `server/gateway.ts`: every read/write through `backendFetch`/`backendFetchEnvelope<unknown>`
  with explicit `cache: "no-store"` and explicit `token`; all responses parsed via a local
  `parse()` helper that throws `ContractError`.
- `server/cache.ts`: user-scoped `settings:<userId>` tag and `revalidateTag` invalidation.
- `server/queries.ts`: `getSettingsSnapshot()` calls `requireSession()` then `getAccessToken()`
  and loads all five DTOs in parallel through mappers into a domain snapshot.
- `server/commands.ts`: all ten write commands from the brief; every command invalidates the
  user tag; `verifyEmailChangeCommand` also calls `clearSessionCookies()` because verification
  bumps `sessionVersion`; DTOs are mapped to domain objects before crossing the boundary.
- `actions/`: seven files with ten actions (`profile`, `privacy`, `blocks`, `sessions`,
  `avatar`, `email-change`, `storage`), each following validate → requireSession → getAccessToken
  → command → `ActionResult<T>` with `toActionError` for thrown failures. Block/session/avatar
  actions accept scalar ids (as named in the brief and used by the downstream plan) and validate
  them by wrapping in `userIdSchema` / `sessionIdSchema` / `avatarSchema`.
- No `index.ts`/`index.server.ts`, no barrels, no UI/provider files, no backend/docs/manifest/lock
  changes, no new dependencies, no lint suppressions, no raw `fetch`.

## Tests

Three focused test files were created under `Frontend/tests/settings/`: `contract.test.ts`,
`server.test.ts`, `actions.test.ts`. They cover the brief's exact cases plus malformed DTOs,
partial-update validation, all five no-store reads, ContractError wrapping, missing-token
unauthorized behavior, cache invalidation, cookie clearing on email verification, DTO→domain
mapping in commands, validation of every action, missing-token handling, and typed error mapping.

### Focused RED (before implementation)

Command: `cd Frontend && npm test -- --runInBand --silent tests/settings`

```
FAIL tests/settings/server.test.ts
  ● Test suite failed to run
    Cannot find module '../../features/settings/server/cache' from 'tests/settings/server.test.ts'
FAIL tests/settings/actions.test.ts
  ● Test suite failed to run
    Configuration error: Could not locate module @/features/settings/server/commands
FAIL tests/settings/contract.test.ts
  ● Test suite failed to run
    Cannot find module '../../features/settings/contract/blocks' from 'tests/settings/contract.test.ts'
Test Suites: 3 failed, 3 total
Tests:       0 total
Exited with code 1
```

### Focused GREEN (after implementation)

Command: `cd Frontend && npm test -- --runInBand --silent tests/settings`

```
PASS tests/settings/actions.test.ts
PASS tests/settings/server.test.ts
PASS tests/settings/contract.test.ts
Test Suites: 3 passed, 3 total
Tests:       22 passed, 22 total
Snapshots:   0 total
Time:        0.543 s
```

One intermediate GREEN run failed one action test (`blockUserAction(id)` received no command call)
because scalar-id actions were initially validating a raw object; the actions were corrected to
wrap scalar ids in the object schemas, matching the brief's parameter names and the downstream
plan (`unblockUserAction(id)`), and the final GREEN above passed.

## Full frontend gates (final run, from `Frontend/`)

| Gate | Command | Result |
| --- | --- | --- |
| Tests | `npm test -- --runInBand --silent` | PASS — 96 suites, 470 tests, 0 snapshots |
| Lint (tests) | `npm run lint` | PASS — "No ESLint warnings or errors" |
| Typecheck (tests) | `npm run typecheck` | PASS — no output, exit 0 |
| Full lint | `npm run lint:full` | FAIL — only pre-existing errors in `features/auth/actions/login.ts` and `features/auth/actions/oauth.ts` (6 `import/order` errors from the untouched working-tree changes); plus pre-existing warning in `components/Settings/Storage.tsx:58`. No Task 5 file reported. |
| Full typecheck | `npm run typecheck:full` | PASS — no output, exit 0 |
| Format check | `npm run format:check` | FAIL — only `docs/superpowers/plans/2026-11-29-settings-integration.md` and `docs/superpowers/specs/2026-11-29-settings-integration-design.md` (pre-existing; also fail when checked from `HEAD`). No Task 5 file reported. |
| Build | `npm run build` | PASS — "Compiled successfully", 17/17 static pages, only the pre-existing `Storage.tsx` no-console warning |

The first full-gate run (before the final fixes) also surfaced type errors caused by zod 3's
`z.infer` under `strict: false`, which turns inferred object properties optional; the brief's
`{ ...dto }` mapper spreads therefore did not typecheck. Mappers were changed to explicit
field-by-field mapping with identical runtime behavior, and `cache.ts` was given the mandatory
`import "server-only"` first line required by `Frontend/AGENTS.MD`. All reported errors in the
final run are unrelated to Task 5.

## Commit

`173af99 feat(frontend): add settings contract server and actions` (amended once after self-review
to simplify `updateProfileCommand` to use `toViewerSettings` instead of duplicating mapper logic;
commit message unchanged). 21 files, 1236 insertions. Pre-existing working-tree changes in
`Frontend/features/auth/actions/login.ts`, `Frontend/features/auth/actions/oauth.ts`, and deleted
`Frontend/.vs/**` were left untouched and unstaged. No push/PR/merge.

## Files changed

- `Frontend/features/settings/domain/settings.ts`
- `Frontend/features/settings/contract/{me,privacy,blocks,sessions,storage,inputs}.ts`
- `Frontend/features/settings/server/{gateway,cache,queries,commands}.ts`
- `Frontend/features/settings/actions/{profile,privacy,blocks,sessions,avatar,email-change,storage}.ts`
- `Frontend/tests/settings/{contract,server,actions}.test.ts`

## Self-review findings

- Completeness: all seven action files, all ten commands, all six contract files, all four server
  files, and the domain type file are present; no files outside the brief were created.
- Quality: commands and contract mappers now own DTO→domain conversion in one place; gateway uses
  the shared HTTP helpers with explicit tokens and no-store; cache invalidation is centralized.
- Discipline: no boundary lint suppressions, no raw fetch, no zod 4 API usage, no DTOs passed to
  UI (no UI in scope), no backend changes, no dependency changes. `git status` after commit shows
  only the pre-existing unstaged changes.
- Testing: tests assert real behavior (paths, cache policy, token, parse failures, mappings,
  cookie clearing, validation, typed errors), not just mock invocation counts.

## Issues / concerns

1. `npm run lint:full` and `npm run format:check` are red because of pre-existing out-of-scope
   files. Fixing them would require touching the protected auth working-tree changes or docs
   files, so they were deliberately left alone; both failures were reported to the controller.
2. The brief's `actions/blocks.ts`, `actions/sessions.ts`, and `actions/avatar.ts` signatures name
   scalar ids while requiring object schemas; resolved by validating wrapped scalars, consistent
   with the downstream plan's `unblockUserAction(id)` usage.
3. The brief's mapper spread code was adapted to explicit field mapping because zod 3 + `strict:
   false` infers optional properties; runtime behavior is unchanged.
