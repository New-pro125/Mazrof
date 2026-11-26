# Deferred Minors Follow-up Design

**Status:** Draft for human review  
**Date:** 2026-11-25  
**Baseline:** merged `main` at `35c0d7c1b4dc9814ffc955b5e3276c43928578b7` (PR #10)  
**Related work:** `.superpowers/sdd/2026-11-25-codebase-quality-refactor/progress.md`, `docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md`, `docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md`

## 1. Goal

Resolve every leftover low-severity item explicitly deferred in the quality-refactor ledger, final review, and task notes, using a tooling-first convergence approach: build the gates first, then let their findings decide which code changes are justified.

The outcome is not merely a cleanup list. Every item must end with a recorded disposition — **fixed**, **kept with evidence**, or **deferred with reason** — and the tooling must make that disposition mechanically checkable in future CI runs.

## 2. Decisions established during brainstorming

- **Scope:** include concrete technical debt, tooling/CI gaps, process gaps, and all accepted Task 1–10 / final-review rulings.
- **Dependencies:** new development dependencies and CI configuration are allowed, overriding the original no-new-dependencies constraint for this follow-up only.
- **Ruling handling:** re-evaluate each accepted ruling; reverse only where a concrete benefit is proven. Preference alone is not proof.
- **Structure:** one consolidated spec and one implementation plan with phases.
- **Approach:** tooling-first convergence. CI, boundary lint, and adversarial-review checks are built before code fixes.
- **Compatibility:** public API shapes, environment variable names, and auth invariants remain non-negotiable. Database migrations require independently proven necessity.

## 3. Inventory of deferred items

### 3.1 Concrete technical debt

| ID | Source | Item | Intended disposition |
|---|---|---|---|
| C1 | Ledger lines 41 and 84 | `npm start` points at `dist/index.js`, but the build emits `dist/src/index.js`. | Fix the start target and add a post-build guard. |
| C2 | Final review grading, ledger line 82 | `WebPushNotificationSender` decodes `input.handle` directly instead of using `TargetHandleAdapter.read(platform, handle)`; legacy non-web rows can be decoded as Web Push subscriptions. | Route delivery through the adapter; skip unsupported legacy rows safely. |
| C3 | Ledger lines 48 and 73 | BullMQ `Missing key for job repeat:self-destruct-cleanup...moveToFinished` errors appear during test shutdown. | Fix test teardown ordering without changing production close semantics. |
| C4 | Ledger line 48 | Biome reports a pre-existing `SelfDestructTimer` static-only-class warning. | Convert to an injectable instance service and keep behavior identical. |
| C5 | Ledger line 61; spec §7 delivery notes | Four utility Compose images remain floating on `latest`. | Pin to manifest-verified tags and add a no-`latest` check. |
| C6 | Fresh reviewer recommendation | The final contract test proves finding IDs exist in the plan, not that they have artifacts. | Strengthen it to consume the deferred-items inventory and verify artifact paths. |

### 3.2 Tooling and process gaps

| ID | Source | Item | Intended disposition |
|---|---|---|---|
| T1 | PR #10 review context; ledger line 85 | No GitHub checks were configured on the merged PR. | Add a required GitHub Actions verification workflow. |
| T2 | Ledger line 8 | No automated dependency-boundary lint; `src/packages` was not scaffolded. | Add `dependency-cruiser`; do not scaffold `src/packages` unless a proven violation requires it. |
| T3 | Ledger lines 9–10 | `grill-me` could not be loaded; adversarial challenge was recorded only in conversation. | Add a committed inventory checker and structured reviewer prompt. |
| T4 | Ledger lines 5, 22–79 | Verification commands were manual per task. | Integrate new gates into `npm run verify` so CI and local runs agree. |

### 3.3 Rulings to re-evaluate

The implementation plan must create a decision record for each of these and record "kept" or "changed" with evidence:

- Setup ruling: no dependency-cruiser and no `src/packages` scaffold.
- Process rulings: unavailable `grill-me`; literal skill-stacking ambiguity.
- Final-review declined items: DB-clock reset expiry; precomputed MFA `valid` flag; limiter-before-auth MFA order; worker-before-requeue startup; `MediaUploadPolicy` constructed by `AppConfig`; pinned `edoburu/pgbouncer` repository; exception classes remaining at existing core error paths.
- Task-level shape rulings: real constructor signatures in Tasks 1, 3, 4, 6, 7, 8, 9, and 10; options objects where positional snippets were illustrative; no provider registry; no claim state/lease/status/migration; direct-chat `createWithMembers`; keyset cursor `deviceId`; full media extension map; optional media committer version argument; Task 11 characterization-test treatment.

A ruling may change only when tooling output, a failing test, or a measured regression demonstrates a concrete user-visible or operational benefit. Otherwise it stays unchanged and the record states the evidence supporting that decision.

## 4. Tooling-first architecture

### 4.1 GitHub Actions workflow

Add `.github/workflows/verify.yml`, triggered on pull requests and pushes to `main`.

Pipeline:

1. Check out the repository and install Node 24.
2. `npm ci`.
3. Start `postgres`, `redis`, `minio`, and `storage-init` with Docker Compose using `--wait` where supported.
4. Export test-safe configuration from `.env.example` (or copy it to `.env` in the runner); never use repository secrets for defaults.
5. Run `npm run db:migrate`.
6. Run `npm run verify`, extended to include boundary and inventory checks.
7. Run `npm run db:check`.
8. Run `npm audit --omit=dev`.

The workflow must fail on any gate. It must not publish artifacts, deploy, push, or auto-merge.

### 4.2 Dependency boundaries

Add `dependency-cruiser` as a dev dependency and an `npm run deps:check` script.

Rules:

- Forbid imports from one feature module into another feature module's `data`, `logic`, or `web` layers.
- Forbid `src/core/**` from importing `src/modules/**` except explicitly recorded baseline exceptions.
- Forbid circular dependencies.
- Report all violations in one run so a single task can address a coherent boundary group.

Baseline exceptions are allowed only when they correspond to an existing accepted ruling, such as `AppConfig` constructing `MediaUploadPolicy`. Exceptions must be listed in configuration comments and in the decision record. The exception count must not grow without a new decision record.

`src/packages` is not scaffolded as part of this spec. A later task may do so only if dependency-cruiser identifies a violation that cannot be resolved with a narrow seam.

### 4.3 Adversarial-review harness

Add a committed inventory file, for example `docs/superpowers/reviews/deferred-items.json`, with one record per C/T/ruling item:

- `id`
- `source`
- `summary`
- `status` (`fixed`, `kept`, or `deferred`)
- `rationale`
- `evidence` (test, script, doc, or commit reference)
- `task` (implementation-plan task ID)

Add `scripts/check-deferred-items.mjs`, invoked by `npm run verify`, which:

- validates the schema and unique IDs;
- rejects empty rationale or evidence;
- rejects `fixed` or `changed` statuses without an existing artifact path;
- rejects unresolved placeholder values;
- prints a structured prompt for a fresh reviewer covering all non-`kept` items.

This harness does not replace human or agent review. It makes the review input complete and repeatable.

### 4.4 Verify integration

`npm run verify` becomes:

```text
typecheck → lint → deps:check → build → test → deferred-items check
```

The order matters: static gates run before build and tests, and the inventory check runs after artifacts exist.

## 5. Defect designs

### C1 — Start entry path

- Change `package.json` `start` to `node dist/src/index.js`, the actual emitted entry.
- Add a post-build guard script that parses the `start` command, resolves the referenced file from the repository root, and fails if it does not exist.
- Test the guard with a temporary fake manifest/path; do not modify `package.json` in the test.
- Verify with a compiled boot and `/health/live` 200.

### C2 — Web Push legacy-handle guard

- Inject `TargetHandleAdapter` into `WebPushNotificationSender`.
- Replace direct `codec.decode(input.handle)` with `adapter.read(input.platform, input.handle)`.
- For an unsupported legacy platform under `webpush`, throw `UnsupportedHandleException` without decoding.
- In `NotificationDeliveryWorker`, handle `UnsupportedHandleException` as a terminal skip: log a warning with delivery id, target id, platform, and handle hash; mark the outbox row sent; do not retry and do not mark it dead.
- Keep the existing registration-time `400 UNSUPPORTED_HANDLE` behavior for new requests.
- Tests: sender rejects non-web without calling the codec; worker skips unsupported rows; integration test seeds a legacy non-web target and verifies no Web Push send occurs and the outbox row becomes sent.

### C3 — BullMQ teardown noise

- Add an opt-in cleanup path to `RepeatableCleanupWorker` that removes its job scheduler before closing the worker and queue.
- Enable that path only from `TestApp` teardown; production close behavior remains unchanged.
- Use the existing factory seams in unit tests with fake queue/worker objects.
- Confirm a full `npm test` run no longer emits `Missing key for job repeat:...moveToFinished` errors.

### C4 — `SelfDestructTimer`

- Replace the static-only class with an injectable `SelfDestructTimer` service exposing `expiryFor()` as an instance method.
- Bind it in the messages container and inject it into `MessageSendCoordinator`.
- Preserve preset values, null handling, and returned deadlines exactly.
- Update unit tests to resolve the service through the container or construct it directly; no API response changes.

### C5 — Compose image pins

- Resolve and pin `amazon/aws-cli`, `adminer`, `redis/redisinsight`, and `axllent/mailpit` to concrete tags.
- Keep environment-variable overrides and development-only credential wording unchanged.
- Extend the tooling checks to fail if any service image uses `latest`.

### C6 — Stronger contract check

- Replace the plan-only finding-ID assertion with an assertion over the deferred-items inventory.
- For each item, require an existing artifact path and a matching status/rationale.
- Preserve the existing unique-operation-ID and `ErrorCode` checks.

## 6. Ruling re-evaluation workflow

Phase 2 runs after the tooling gates are green:

1. Run `deps:check`, CI-equivalent `verify`, and the adversarial-review prompt.
2. Triage every finding into an existing inventory item or a new item with source evidence.
3. For each ruling, write a decision record containing original rationale, current proof, alternatives considered, user-visible effect, and test plan.
4. If proof exists, add one TDD task for the change. If not, mark the item `kept` with the evidence that preserves it.
5. Never change a ruling merely to match an illustrative example from the original plan.

## 7. Phasing and verification

1. **Phase 0 — Tooling baseline:** CI workflow, dependency-cruiser, inventory schema/checker, `verify` integration. Exit criterion: CI-equivalent run green and an empty or fully dispositioned baseline violation list.
2. **Phase 1 — Defects:** C1–C6, one commit each, red-green test first.
3. **Phase 2 — Rulings:** decision records first, then only proven changes.
4. **Phase 3 — Alignment:** README, `.env.example`, workflow docs, inventory finalization, fresh whole-branch review, and compiled smoke checks.

Per-task verification:

- focused failing test first, minimal implementation, focused green run;
- `npm run verify` and `npm run db:check`;
- compiled HTTP smoke for packaging, notification, auth, or error changes;
- no process left running and no temporary users left behind.

Final verification:

- `npm run verify` green with the new gates;
- `npm run db:check` clean;
- `npm audit --omit=dev` clean;
- CI workflow green on the PR;
- fresh independent reviewer finds no Critical or Important issues;
- every inventory item has a final disposition.

## 8. Delivery

- Create one branch from merged `main`.
- Open one PR; wait for CI and a fresh review.
- Do not auto-merge. The human partner chooses merge strategy and timing.
- Keep the worktree until integration is complete.

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| New dev dependency changes lockfile and audit surface | Add only `dependency-cruiser`; run `npm audit --omit=dev` and document why it is dev-only. |
| CI service startup is flaky | Use Compose `--wait`, explicit health commands, and no hidden secrets. |
| Boundary lint reveals many violations | Report all at once, add only documented baseline exceptions, and fix in coherent groups. |
| Test teardown changes hide real shutdown bugs | Keep cleanup opt-in for `TestApp`; add fake-based lifecycle tests and a full-suite log assertion. |
| Ruling reversal expands scope | Require proof and a decision record before any reversal; public contracts remain fixed. |
| Inventory becomes stale | `npm run verify` fails on missing evidence, unresolved placeholders, or unknown IDs. |

## 10. Non-goals

- No new runtime dependency.
- No broad `src/packages` rewrite unless proven necessary by boundary findings.
- No public API, environment-name, or auth-invariant changes.
- No database migration unless independently proven necessary.
- No automatic merge or deployment.

## 11. Success criteria

The follow-up is complete when:

- all C/T items are fixed or have an evidence-backed disposition;
- every accepted ruling has a decision record;
- CI, `npm run verify`, `npm run db:check`, `npm audit --omit=dev`, and compiled smokes pass;
- a fresh reviewer confirms no Critical or Important issues;
- documentation and the committed inventory match the delivered behavior.
