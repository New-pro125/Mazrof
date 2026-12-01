# SDD ledger — plan: Frontend/docs/superpowers/plans/2026-11-30-stories-backend-integration.md

## Rulings
- Ruling: Task 2 media resolve endpoint will be `POST /api/media/resolve` with body `{ objectKey: string }`, guarded by the same auth/verified/rate-limit pattern as other `/api/media` routes. — Why: stories store opaque object keys, no existing by-key route exists, POST body avoids URL-encoding issues for keys with slashes. — Cost if wrong: small route/contract change in frontend action/gateway and tests.
- Ruling: Stories viewer will use `/stories/view?ownerId=<id>` (query param) as canonical deep-link; `/stories/view` without ownerId shows a sensible empty/redirect state. — Why: preserves existing route file and is easy to link from feed rings; avoids dynamic-segment migration churn. — Cost if wrong: route/test updates if we later prefer `/stories/[ownerId]`.
- Ruling: My-stories management lives on `/stories` (own-story entry opens management panel/section) rather than a new route. — Why: smallest Core UX change, keeps feed as main surface. — Cost if wrong: minor UI restructuring.
- Ruling: Feed endpoint auth uses `requireAuth` like existing stories read routes; do not add `requireVerifiedEmail` unless existing stories read routes require it (they do not). — Why: matches `GET /api/stories` and `GET /api/stories/users/:userId` in current router. — Cost if wrong: guard adjustment + test update.
- Ruling: Plan task paths that conflict with `Frontend/AGENTS.MD` (e.g. Task 6 `ui/hooks/`) follow AGENTS. Stories client hooks live in `features/stories/client/`, not `ui/hooks/`. — Why: AGENTS is binding repo instruction and `ui/hooks` is outside the ESLint layer matrix (unzoned hole). — Cost if wrong: minor file moves/import updates.

## Preflight scan

| Pair / Task | Check | Finding | Ruling |
|---|---|---|---|
| Task 1 ↔ Task 3 | Feed DTO shape | Backend returns owner+stories; frontend contract must parse same fields. | Aligned by Task 1 DTO and Task 3 Zod schema; reviewer checks. |
| Task 2 ↔ Task 3/7 | Media resolve contract | Frontend needs downloadUrl/contentType/expiresAt; backend must expose them. | Task 2 must return at least objectKey, downloadUrl, contentType, sizeBytes, expiresAt. |
| Task 1 ↔ Task 2 | Shared auth/media patterns | Different modules, no file conflict. | No conflict. |
| Task 3 ↔ Task 4/5 | Command/action signatures | Actions consume commands; names must match. | Task 3 produces command names listed; Task 4/5 consume exact names. |
| Task 5 ↔ Task 8 | Create flow uses upload+create | Task 8 UI must call Task 5 action/flow, not legacy service. | Task 8 depends on Task 5; no legacy import allowed. |
| Task 6 ↔ Task 7 | Feed opens viewer | Route/selection contract must match. | Use `ownerId` query param ruling. |
| Task 8 ↔ Task 9 | Create routes consolidated | Old photo/write pages may be removed or redirected; tests/cypress must update. | Task 9 owns legacy cleanup; Task 8 may leave thin wrappers if needed. |
| Task 9 ↔ all | Legacy service removal | Removing `services/Stories/Stories.ts` breaks old imports. | Task 9 only after all new flows wired; grep before delete. |
| Plan ↔ Global Constraints | pnpm-only, no build while dev live, exact staging | No contradiction found. | Enforced in every task dispatch. |
| Spec ↔ Plan | Feed additive, no contacts graph, Core UX, image/video+text | No contradiction found. | Spec is authority. |

## Parked (non-blocking follow-ups)

- Task 1: Feed `owner.avatarUrl` currently maps stored `users.avatar_key` (raw object key) rather than a presigned/download URL. Confirm frontend contract expects object key or resolve it via media resolve flow when wiring Task 3/6/7. (review minor)
- Task 1: Add anonymous 401 integration test for `GET /api/stories/feed`. (review minor)
- Task 1: Add feed coverage for expired-story exclusion, multi-story-per-owner grouping/order, and `displayName`/`avatarUrl` shape assertions. (review minor)
- Task 1: `StoryMapper.toFeedGroups` assumes rows are ordered by owner group due SQL ordering; keep coupling in mind if query changes. (review ⚠️)
- Task 2: `signDownloadByKey` error message changed from avatar-specific to generic "Media object not found" (shared path, no tests depend on old wording); acceptable but not strictly additive. (review minor)
- Task 2: OpenAPI 400/404 descriptions for resolve don't exactly match runtime messages. (review minor)
- Task 2: Object-key validator duplicated from stories schema to preserve module boundary; may drift if stories schema evolves. (review minor)
- Task 2: Resolve happy-path test asserts `X-Amz-Signature=` (presigner-format brittle); no explicit 429/quarantined-key coverage. (review minor)
- Task 3: Backend validation constants duplicated in frontend stories contract (lengths/regex/status); match today but can drift. (review minor)
- Task 3: Server commands exported from `index.server.ts` (lint-convention, matches existing features) rather than `index.ts`; downstream tasks must import from `@/features/stories/index.server` or direct paths. (review minor)
- Task 5: Media submit dedupe is process-local for successful submissions (128-entry completed cache) and not a distributed idempotency guarantee; orphaned media possible if story creation fails after finalize. (review/fix-round concern, out of scope)
- Task 8: `crypto.randomUUID()` fallback is a module-level counter, so it is not globally unique across page reloads; acceptable because dedupe is user-scoped and primary path uses `randomUUID()`. (review minor)
- Task 8: Several "*State" booleans in `use-create-story`/`use-story-feed` could be read from stale closures inside async callbacks; current flows re-render before further interaction, so no user-visible defect today. (review minor)
- Task 8: Feature barrel (`features/stories/index.ts`) exports the create container, so test mocks must account for create/delete action modules loaded transitively; direct-path imports would decouple this. (review minor)
- Task 8: `accept` list and caption `maxLength` are hardcoded in the form even though contract constants exist; could drift if validation constants change. (review minor)
- Task 8: Rejected-action-promise coverage asserts retry behavior but not that a fresh `clientId` is used after the rejection. (review minor)
- Task 9: Cypress stubs the Next server-action Flight response envelope rather than backend HTTP endpoints (server-side `backendFetch` is not visible to browser intercepts); action discrimination relies on `next-action` header/body and first-seen order. Acceptable adaptation; Next/React upgrades or action-order changes could require spec updates. (review minor)
- Task 9: Viewer expiry effect passes unbounded `remaining` to `window.setTimeout`; a corrupt far-future `expiresAt` would be clamped by browsers to ~1 ms and remove the story. Production TTL is ≤24h so not impacting today; clamp and re-check on wake is cheap hardening. (review minor)
- Task 9: Cypress uses a dedicated hardcoded auth user with no automated teardown (manual DB cleanup after runtime verification). Repeatability depends on idempotent registration. (review minor)

## Task log

- [x] **Task 1: Backend Stories feed read model and endpoint** — commit `cc9dd3a` (`feat(stories): add additive stories feed endpoint`)
  - Implementer: `opencode/big-pickle` (session `ses_dd33bdc54ffedxneGjCblXKAAw`)
  - Tests: RED 2/13 failing (404 for missing `/api/stories/feed`), GREEN 13/13 focused, 774/774 full backend suite, typecheck clean, lint clean in changed files.
  - Spec review: ✅ Spec compliant. Code quality: **Approved**. No Critical/Important findings.
  - Minors/⚠️ parked above; no blocking issues.
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-1-report.md`
  - Review diff: `.superpowers/sdd/2026-11-30-stories-backend-integration/review-5c227c5..cc9dd3a.diff`

- [x] **Task 2: Backend media resolve-by-object-key endpoint** — commit `fe1a639` (`feat(media): add object-key resolve endpoint for stories`)
  - Implementer: `opencode/big-pickle` (session `ses_dd3282e3cffe6n5imxukm2CMeg`)
  - Tests: RED 4/15 failing (404/undefined for missing route+openapi), GREEN 15/15 focused, 777/777 full backend suite, typecheck clean, lint clean.
  - Spec review: ✅ Spec compliant. Code quality: **Approved**. No Critical/Important findings.
  - Minors parked above; no blocking issues.
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-2-report.md`
  - Review diff: `.superpowers/sdd/2026-11-30-stories-backend-integration/review-a126a12..fe1a639.diff`

- [x] **Task 3: Frontend stories contract/domain/server slice** — commit `bfa520a` (`feat(stories): add frontend stories domain and server slice`)
  - Implementer: `opencode/big-pickle` (session `ses_dd314846dffeEVEXxtwYiOhJ29`)
  - Tests: RED module-not-found for contract/server, GREEN 18/18 focused, 545/545 full frontend suite, typecheck/lint/format clean.
  - Spec review: ✅ Spec compliant. Code quality: **Approved**. No Critical/Important findings.
  - Minors parked above; no blocking issues.
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-3-report.md`
  - Review diff: `.superpowers/sdd/2026-11-30-stories-backend-integration/review-fe1a639..bfa520a.diff`

- [x] **Task 4: Frontend stories server actions** — commit `6ebe70f` (`feat(stories): add stories server actions`)
  - Implementer: `opencode/big-pickle` (session `ses_dd30abc71ffe5wzR6gk2EYcbh3`)
  - Tests: RED module-not-found for actions, GREEN 19/19 focused, 564/564 full frontend suite, typecheck/lint/format clean.
  - Spec review: ✅ Spec compliant. Code quality: **Approved**. No Critical/Important findings.
  - Minor: validation-failure tests could uniformly assert requireSession not called; auth guard duplication matches existing pattern. No blockers.
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-4-report.md`
  - Review diff: `.superpowers/sdd/2026-11-30-stories-backend-integration/review-bfa520a..6ebe70f.diff`

- [x] **Task 5: Frontend media upload/create story flow** — commits `b0eb568` (`feat(stories): support media-backed story creation`), `179e6ee` (`fix(stories): scope media submit guard to authenticated user`)
  - Implementer: `opencode/big-pickle` (sessions `ses_dd30668efffeIy5MJN0L4Dmrse`, resumed for fix round)
  - Tests: RED 11/11 missing export; GREEN 11/11 focused, 575/575 full frontend suite. Fix round RED 4/15 for new auth/dedupe cases; GREEN 15/15 focused, 579/579 full frontend suite; typecheck/lint/format clean.
  - Spec review: initially **Needs fixes** (Important: pre-auth unscoped dedupe cache could return cached protected data/cross-user collision). Fix round re-review: **Approved** — all 4 findings fixed, no new issues.
  - Parked concern above (process-local success dedupe/orphaned media on post-finalize create failure).
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-5-report.md`
  - Review diffs: `.superpowers/sdd/2026-11-30-stories-backend-integration/review-6ebe70f..b0eb568.diff`, `.superpowers/sdd/2026-11-30-stories-backend-integration/review-b0eb568..179e6ee.diff`

- [x] **Task 6: Frontend feed UI and route wiring** — commits `3c4d20c` (`feat(stories): add backend-backed stories feed UI`), `be58381` (`fix(stories): move feed hook to client and harden self-filtering`)
  - Implementer: `opencode/big-pickle` (session `ses_dd26c4e21ffe00nALqS4tche9Z`, resumed for fix round)
  - Tests: RED module-not-found; GREEN 6/6 focused, 583/583 full frontend suite. Fix round focused 10/10, 585/585 full suite; lint/typecheck/format clean.
  - Spec review: initially **Needs fixes** (Important: hook in unzoned `ui/hooks/` violating AGENTS; own-stories failure could duplicate own ring). Fix round re-review: **Approved** (all 3 findings fixed; root `SessionProvider` addition assessed additive/safe).
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-6-report.md`
  - Review diffs: `review-179e6ee..3c4d20c.diff`, `review-3c4d20c..be58381.diff`

- [x] **Task 7: Frontend story viewer** — commits `8c85426` (`feat(stories): add core stories viewer`), `2e6fb35` (`fix(stories): harden story viewer media recovery`)
  - Implementer: `opencode/big-pickle` (session `ses_dd25ae535ffe6JVJuNFqcFL18q`, resumed for fix round)
  - Tests: RED module-not-found; GREEN 14/14 focused, 599/599 full frontend suite. Fix round 17/17 focused, 602/602 full suite; lint/typecheck/format clean.
  - Spec review: initially **Needs fixes** (Important: resolved media cached past presign expiry + no media `onError`, could render broken media). Fix round re-review: **Approved** (cache expiry re-resolve, bounded onError retry, video-control tap-zone trim, expiry-advance test).
  - Parked minors: static "Disappears in 24 hours" copy; no full focus trap; per-key retry budget session-wide (accepted).
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-7-report.md`
  - Review diffs: `review-be58381..8c85426.diff`, `review-8c85426..2e6fb35.diff`

- [x] **Task 8: Frontend create flow and my-stories management** — commit `4bd5da8` (`feat(stories): add create flow and my stories management`)
  - Implementer: `opencode/big-pickle` (session `ses_dcfa42269ffeKLoaSoInnhfhlF`)
  - Tests: RED 7 failing across 3 suites; GREEN 17/17 focused, 103/103 story-area, 616/616 full frontend suite; typecheck/lint/format clean.
  - Spec review: ✅ Spec compliant. Code quality: **Approved** (no Critical/Important; clientId lifecycle, double-submit guard, and optimistic delete rollback all verified).
  - Parked minors above; no blocking issues. Legacy photo/write routes and Cypress spec intentionally left for Task 9.
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-8-report.md`
  - Review diff: `review-2e6fb35..4bd5da8.diff`

- [x] **Task 9: Legacy cleanup, Cypress rewrite, and verification** — commit `7da9805` (`feat(stories): integrate backend stories slice and core ux`)
  - Implementer: `opencode/big-pickle` (session `ses_dcf950dd7ffehNL3FBOFGtR1JZ`)
  - Tests: RED 3 suites module-not-found after legacy source deletion; GREEN 11/11 targeted, 116/116 suites + 610/610 full Jest. All static gates and `pnpm run build` passed with dev server stopped. Focused Cypress 3/3 passed at runtime (`/tmp/opencode/stories-cypress-final.log`).
  - Spec review: ✅ Spec compliant. Code quality: **Approved** (no Critical/Important; legacy removal complete, Cypress stubbing adaptation honest and documented). Minors parked above.
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/task-9-report.md`
  - Review diff: `review-4bd5da8..7da9805.diff`

TODO:
- [x] **Final whole-branch review** — reviewed by `opencode/big-pickle` (session `ses_dcf7797ccffeX4c3GwpAU6K5kS`); **Ready to merge: With fixes** (2 Important findings: viewer manual-retry budget, feed integration test gaps; no Critical issues).
  - Fix wave: commits `e1c029c` (`fix(stories): give viewer manual retry a fresh element retry budget`), `a3b1f7e` (`fix(stories): order feed stories newest-first for playback; add feed integration tests`)
  - Verification: Frontend full suite 116/116 suites, 611/611 tests; static gates pass; Backend stories integration 17/17 tests pass; Cypress coverage seam documented.
  - Parked minors triaged: acceptable to defer per ledger rulings.
  - Report: `.superpowers/sdd/2026-11-30-stories-backend-integration/final-review-fix-report.md`
