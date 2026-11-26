# Deferred Minors Follow-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add convergence gates, resolve every deferred minor from the quality-refactor work, and record an evidence-backed disposition for every accepted ruling without changing public contracts.

**Architecture:** Build the tooling gates first (inventory checker, CI, dependency boundaries, Compose image pin check), then fix the six concrete defects behind focused TDD tasks, then re-evaluate every accepted ruling through an explicit decision record. `npm run verify` becomes the single local and CI gate; no change lands unless its artifact, test, and disposition are present.

**Tech Stack:** Node 24, TypeScript 7.0.2, ESM, Express 5, Inversify 8, Drizzle ORM, BullMQ 6, Vitest 5, Biome 2, dependency-cruiser 18, GitHub Actions, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md`

## Global Constraints

- Baseline is local `main` at `48a917e`; merged upstream baseline is `35c0d7c1b4dc9814ffc955b5e3276c43928578b7`.
- Before Task 1, create the delivery branch from the current local `main`: `git switch -c followup/deferred-minors`.
- Public API shapes, environment variable names, and auth invariants are non-negotiable.
- No database migration unless a task independently proves one is necessary; this plan proves none.
- No new runtime dependency. The only permitted added package is development-only `dependency-cruiser@18.9.0`.
- `src/packages` is not scaffolded; a later task may do so only if dependency-cruiser proves a narrow seam cannot resolve a violation.
- Ensure a test-safe `.env` exists before `npm test` or `npm run verify`; in a clean checkout, create one from `.env.example` once, but never overwrite an existing `.env`.
- Start PostgreSQL, Redis, MinIO, and `storage-init` before `npm test` or `npm run verify`: `docker compose up -d postgres redis minio storage-init`.
- Use `@/...` aliases with explicit `.js` extensions in TypeScript relative imports; use single quotes, semicolons, trailing commas, and two-space indentation.
- Domain/data layers must not import Express types or HTTP status codes; feature modules must not import other feature modules.
- Every inventory record must have a unique ID, a non-placeholder rationale, an existing evidence artifact, and a `Task N` owner.
- CI must be green before merge. Do not auto-merge, deploy, publish, push from a workflow, or change repository secrets.
- `docs/superpowers/**` is gitignored; force-add new docs under that path with `git add -f`.
- Stop every API process and Compose service started for verification; leave no temporary `smoke-%` users.

## Review Focus

- **Legacy non-web notification rows under `webpush`:** must be skipped once without decoding as Web Push, without retry/dead-letter, and without calling the provider. Pinned by Task 9 unit and integration tests.
- **`npm start` after a clean build:** must resolve the emitted `dist/src/index.js`; a stale `dist/index.js` must be caught before smoke tests. Pinned by Task 5 guard test and Task 11 compiled boot.
- **Gate integrity:** CI, dependency boundaries, Compose pins, and the deferred inventory must fail when a required artifact or disposition is absent. Pinned by Task 1–4 negative tests.
- **Test teardown ordering:** repeatable job schedulers must be removed before workers and queues close; production close semantics stay unchanged. Pinned by Task 8 fake-queue order test and full-suite log assertion.
- **Ruling reversals:** must not change API, env, or auth behavior. Pinned by Task 10 disposition test, Task 6 OpenAPI contract test, and Task 11 HTTP smoke.

---

## File Structure

| File | Responsibility |
|---|---|
| `docs/superpowers/reviews/deferred-items.json` | Machine-checkable inventory of all C/T/R items with status, rationale, evidence, and task. |
| `scripts/check-deferred-items.mjs` | Validates the inventory and prints a fresh-reviewer prompt for non-`kept` items. |
| `tests/unit/tooling/deferred-items-check.test.ts` | Positive and negative tests for the inventory checker. |
| `.github/workflows/verify.yml` | Required PR/push verification workflow; no deploy or auto-merge. |
| `tests/unit/tooling/ci-workflow.test.ts` | Pins workflow triggers, Node 24, services, migrations, gates, and safety constraints. |
| `.dependency-cruiser.js` | Feature-boundary, core-boundary, and circular-dependency rules with recorded exceptions. |
| `tests/unit/tooling/dependency-boundaries.test.ts` | Pins boundary config, scripts, and baseline exception records. |
| `scripts/check-compose-images.mjs` | Fails when any Compose service image uses a floating `latest` tag. |
| `tests/unit/tooling/compose-images.test.ts` | Positive/negative Compose check tests plus real Compose file check. |
| `scripts/check-start-entry.mjs` | Parses `package.json` `scripts.start` and verifies the referenced built entry exists. |
| `tests/unit/tooling/start-entry.test.ts` | Positive/negative start-guard tests. |
| `tests/unit/openapi/final-contract-check.test.ts` | Keeps operation/error contract checks and adds inventory artifact checks. |
| `src/modules/messages/logic/entities/self-destruct-timer.ts` | Injectable instance service replacing the static-only class. |
| `src/modules/messages/logic/message-send-coordinator.ts` | Consumes the injected `SelfDestructTimer`. |
| `src/modules/messages/logic/repeatable-cleanup.worker.ts` | Adds opt-in scheduler removal for test teardown. |
| `src/modules/messages/messages.module.ts` | Exposes a test-only shutdown hook that uses the opt-in cleanup path. |
| `src/modules/messages/messages.types.ts` | Adds the `SelfDestructTimer` DI token. |
| `src/modules/messages/messages.container.ts` | Binds `SelfDestructTimer`. |
| `tests/helpers/test-app.ts` | Calls the test-only cleanup hook before application disposal. |
| `src/modules/notifications/data/web-push-notification-sender.ts` | Reads handles through `TargetHandleAdapter`. |
| `src/modules/notifications/logic/notification-delivery.worker.ts` | Treats `UnsupportedHandleException` as a terminal skip. |
| `src/modules/notifications/notifications.container.ts` | No change: the existing `TargetHandleAdapter` binding supplies the new sender dependency. |
| `tests/unit/notifications/web-push-notification-sender.test.ts` | Proves non-web handles are rejected before codec decode. |
| `tests/unit/notifications/notification-delivery.worker.test.ts` | Proves terminal skip behavior. |
| `tests/integration/notifications/web-push-legacy-handle.test.ts` | Seeds a legacy opaque target and proves no provider call plus `sent` status. |
| `docs/superpowers/reviews/ruling-dispositions.md` | Re-evaluation record for all 19 accepted rulings. |
| `README.md`, `AGENTS.md` | Updated script lists, verification description, CI behavior, and corrected start path. |

---

### Task 1: Deferred inventory and reviewer gate

**Files:**
- Create: `docs/superpowers/reviews/deferred-items.json`
- Create: `scripts/check-deferred-items.mjs`
- Create: `tests/unit/tooling/deferred-items-check.test.ts`
- Modify: `package.json`

**Interfaces:**
- Consumes: approved spec at `docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md`.
- Produces: `npm run deferred:check` CLI that exits `0` only for a complete inventory and prints `{ "role": "fresh-reviewer", ... }` to stdout; every later task updates the same JSON records.

- [ ] **Step 1: Write the failing checker test**

Create `tests/unit/tooling/deferred-items-check.test.ts` with exactly:

```ts
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const INVENTORY = 'docs/superpowers/reviews/deferred-items.json';
const roots: string[] = [];

type InventoryItem = Record<string, unknown>;

function rootWithInventory(records: unknown): string {
  const root = mkdtempSync(join(tmpdir(), 'deferred-items-'));
  roots.push(root);
  mkdirSync(join(root, 'docs/superpowers/reviews'), { recursive: true });
  writeFileSync(join(root, INVENTORY), JSON.stringify(records, null, 2));

  return root;
}

function runCheck(root: string) {
  return spawnSync(process.execPath, ['scripts/check-deferred-items.mjs', '--root', root], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('deferred items checker', () => {
  it('accepts the committed inventory and prints a reviewer prompt', () => {
    const result = runCheck(process.cwd());

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('"role":"fresh-reviewer"');
    expect(result.stdout).toContain('"objective":');
  });

  it('rejects a missing expected ID and a placeholder rationale', () => {
    const items = JSON.parse(readFileSync(INVENTORY, 'utf8')) as InventoryItem[];
    const invalid = items
      .filter((item) => item.id !== 'C1')
      .map((item) => (item.id === 'C2' ? { ...item, rationale: 'TBD' } : item));
    const result = runCheck(rootWithInventory(invalid));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('missing deferred item C1');
    expect(result.stderr).toContain('placeholder rationale for C2');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/tooling/deferred-items-check.test.ts`

Expected: FAIL because `scripts/check-deferred-items.mjs` and `docs/superpowers/reviews/deferred-items.json` do not exist.

- [ ] **Step 3: Create the baseline inventory**

Create `docs/superpowers/reviews/deferred-items.json` with exactly:

```json
[
  {
    "id": "C1",
    "source": "quality-refactor ledger lines 41, 84",
    "summary": "npm start targets dist/index.js while build emits dist/src/index.js",
    "status": "deferred",
    "rationale": "Scheduled for Task 5: fix the start target and add a post-build guard.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 5"
  },
  {
    "id": "C2",
    "source": "quality-refactor final review, ledger line 82",
    "summary": "Web Push sender decodes legacy non-web handles directly",
    "status": "deferred",
    "rationale": "Scheduled for Task 9: route delivery through TargetHandleAdapter and skip unsupported legacy handles.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 9"
  },
  {
    "id": "C3",
    "source": "quality-refactor ledger lines 48, 73",
    "summary": "BullMQ repeat-key missing-job errors appear during test shutdown",
    "status": "deferred",
    "rationale": "Scheduled for Task 8: remove schedulers before closing workers in the test cleanup path.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 8"
  },
  {
    "id": "C4",
    "source": "quality-refactor ledger line 48",
    "summary": "SelfDestructTimer is a static-only class reported by Biome",
    "status": "deferred",
    "rationale": "Scheduled for Task 7: convert it to an injectable instance service with identical behavior.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 7"
  },
  {
    "id": "C5",
    "source": "quality-refactor ledger line 61 and PR #10 notes",
    "summary": "Four utility Compose images float on latest",
    "status": "deferred",
    "rationale": "Scheduled for Task 4: pin manifest-verified tags and add a compose image check.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 4"
  },
  {
    "id": "C6",
    "source": "fresh reviewer recommendation after PR #10",
    "summary": "Final contract test proves finding IDs exist in a plan, not that artifacts exist",
    "status": "deferred",
    "rationale": "Scheduled for Task 6: assert the inventory has real artifacts and dispositions.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 6"
  },
  {
    "id": "T1",
    "source": "PR #10 review context and ledger line 85",
    "summary": "No GitHub checks were configured on the merged PR",
    "status": "deferred",
    "rationale": "Scheduled for Task 2: add a required GitHub Actions verify workflow.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 2"
  },
  {
    "id": "T2",
    "source": "quality-refactor ledger line 8",
    "summary": "No automated dependency-boundary lint and no src/packages scaffold",
    "status": "deferred",
    "rationale": "Scheduled for Task 3: add dependency-cruiser without scaffolding src/packages.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 3"
  },
  {
    "id": "T3",
    "source": "quality-refactor ledger lines 9-10",
    "summary": "grill-me could not be loaded and adversarial challenge was only conversational",
    "status": "deferred",
    "rationale": "Scheduled for Task 1: add the committed inventory, checker, and structured reviewer prompt.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 1"
  },
  {
    "id": "T4",
    "source": "quality-refactor ledger lines 5, 22-79",
    "summary": "Verification commands were manual per task",
    "status": "deferred",
    "rationale": "Scheduled for Task 5: finish integrating every new gate into npm run verify.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-deferred-minors-followup-design.md",
      "docs/superpowers/plans/2026-11-25-deferred-minors-followup.md"
    ],
    "task": "Task 5"
  },
  {
    "id": "R1",
    "source": "setup ruling, quality-refactor ledger line 8",
    "summary": "No dependency-cruiser and no src/packages scaffold in the original refactor",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: re-evaluate with the no-new-dependencies constraint explicitly overridden.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R2",
    "source": "process ruling, quality-refactor ledger line 9",
    "summary": "grill-me was unavailable and conversational rulings were used instead",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: compare the original challenge gap with the new inventory harness.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R3",
    "source": "process ruling, quality-refactor ledger line 10",
    "summary": "Literal skill-stacking ambiguity was resolved in favor of the approved plan",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: verify no user-visible behavior depends on the interpretation.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R4",
    "source": "final-review declined item 1, ledger line 83",
    "summary": "DB-clock reset expiry and rule shape were kept",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require evidence of clock disagreement before reversing.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R5",
    "source": "final-review declined item 2, ledger line 83",
    "summary": "MFA persistence adapter accepts a precomputed valid flag",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that moving TOTP verification into persistence is safer.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R6",
    "source": "final-review declined item 3, ledger line 83",
    "summary": "Protected MFA routes keep limiter-before-auth order",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that reversing order preserves error precedence and buckets.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R7",
    "source": "final-review declined item 4, ledger line 83",
    "summary": "Notification worker starts before requeuePending",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof of a startup-drain failure before reversing.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R8",
    "source": "final-review declined item 5, ledger line 83",
    "summary": "AppConfig constructs the module-owned MediaUploadPolicy",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require a proven boundary violation that a narrow seam cannot fix.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R9",
    "source": "final-review declined item 6, ledger line 83",
    "summary": "Compose keeps the pinned edoburu/pgbouncer image repository",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that an alternate image honors the Compose contract.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R10",
    "source": "final-review declined item 7, ledger line 83",
    "summary": "Exception classes remain at existing core error import paths",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require a proven runtime or maintenance benefit before moving imports.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R11",
    "source": "Task-level shape ruling, ledger lines 19, 29-70",
    "summary": "Real constructor signatures were kept instead of illustrative snippets",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that a new signature improves behavior without breaking DI.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R12",
    "source": "Task-level shape ruling, ledger lines 29-70",
    "summary": "Options objects were kept where plan snippets used illustrative positional arguments",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require a measured readability or correctness benefit before changing shapes.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R13",
    "source": "Task 7 pre-flight ruling, ledger line 16 and 50",
    "summary": "No notification provider registry was introduced",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that two configured providers need runtime selection.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R14",
    "source": "Task 7 ruling, ledger line 52",
    "summary": "No claim state, lease, status field, or migration was added to the outbox",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require an independently proven migration necessity.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R15",
    "source": "Task 6 ruling, ledger lines 44-48",
    "summary": "Direct-chat creation calls createWithMembers",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that a different seam improves admission behavior.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R16",
    "source": "Task 8 ruling, ledger lines 56-60",
    "summary": "Keyset pagination cursor is deviceId ordered ascending",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof of unstable ordering or index misuse.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R17",
    "source": "Task 9 ruling, ledger lines 61-65",
    "summary": "Full existing media extension map was preserved",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that removing extensions preserves API behavior.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R18",
    "source": "Task 9 ruling, ledger line 63",
    "summary": "MediaScanCommitter.commit keeps an optional version argument",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that the optional parameter causes a defect.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  },
  {
    "id": "R19",
    "source": "Task 11 ruling, ledger lines 70-72",
    "summary": "Final contract tests were treated as characterization tests after a RED environment fix",
    "status": "deferred",
    "rationale": "Scheduled for Task 10: require proof that a stricter RED phase adds coverage.",
    "evidence": [
      "docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md",
      "docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md"
    ],
    "task": "Task 10"
  }
]
```

- [ ] **Step 4: Implement the checker**

Create `scripts/check-deferred-items.mjs` with exactly:

```js
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const EXPECTED_IDS = [
  'C1',
  'C2',
  'C3',
  'C4',
  'C5',
  'C6',
  'T1',
  'T2',
  'T3',
  'T4',
  'R1',
  'R2',
  'R3',
  'R4',
  'R5',
  'R6',
  'R7',
  'R8',
  'R9',
  'R10',
  'R11',
  'R12',
  'R13',
  'R14',
  'R15',
  'R16',
  'R17',
  'R18',
  'R19',
];
const STATUSES = new Set(['fixed', 'kept', 'deferred']);
const PLACEHOLDER = /TBD|TODO|FIXME|\?\?\?|pending|unknown/i;

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const root = resolve(argument('--root') ?? process.cwd());
const inventoryPath = join(root, 'docs/superpowers/reviews/deferred-items.json');
const problems = [];
let items = [];

try {
  items = JSON.parse(readFileSync(inventoryPath, 'utf8'));
  if (!Array.isArray(items)) {
    problems.push('inventory must be a JSON array');
    items = [];
  }
} catch (error) {
  problems.push(`cannot read ${inventoryPath}: ${error instanceof Error ? error.message : String(error)}`);
}

if (items.length > 0) {
  const ids = [];

  items.forEach((item, index) => {
    const id = typeof item === 'object' && item !== null && item.id;
    ids.push(id);

    if (typeof id !== 'string') {
      problems.push(`record ${index} has no string id`);
      return;
    }

    if (!STATUSES.has(item.status)) {
      problems.push(`${id} has unsupported status ${String(item.status)}`);
    }

    if (typeof item.rationale !== 'string' || item.rationale.trim().length === 0) {
      problems.push(`${id} has no rationale`);
    } else if (PLACEHOLDER.test(item.rationale)) {
      problems.push(`placeholder rationale for ${id}`);
    }

    if (typeof item.task !== 'string' || !/^Task \d+$/.test(item.task)) {
      problems.push(`${id} has no valid task owner`);
    }

    if (!Array.isArray(item.evidence) || item.evidence.length === 0) {
      problems.push(`${id} has no evidence`);
      return;
    }

    for (const evidence of item.evidence) {
      if (typeof evidence !== 'string' || !existsSync(join(root, evidence))) {
        problems.push(`${id} references missing evidence ${String(evidence)}`);
      }
    }

    if (
      item.status === 'fixed' &&
      !item.evidence.some((evidence) => typeof evidence === 'string' && evidence.startsWith('tests/'))
    ) {
      problems.push(`${id} is fixed without a test artifact`);
    }
  });

  for (const id of EXPECTED_IDS) {
    if (!ids.includes(id)) {
      problems.push(`missing deferred item ${id}`);
    }
  }

  for (const id of new Set(ids)) {
    if (ids.filter((candidate) => candidate === id).length > 1) {
      problems.push(`duplicate deferred item ${id}`);
    }
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`deferred-items check failed: ${problem}`);
  }
  process.exitCode = 1;
} else {
  const prompt = {
    role: 'fresh-reviewer',
    objective:
      'Challenge every non-kept deferred item against the spec, tests, and current source before merge.',
    items: items
      .filter((item) => item.status !== 'kept')
      .map((item) => ({
        id: item.id,
        summary: item.summary,
        status: item.status,
        rationale: item.rationale,
        evidence: item.evidence,
        task: item.task,
      })),
  };
  process.stdout.write(`${JSON.stringify(prompt, null, 2)}\n`);
}
```

- [ ] **Step 5: Wire the check into verify**

Edit `package.json` scripts to add the new script and append the gate:

```json
"deferred:check": "node scripts/check-deferred-items.mjs",
"verify": "npm run typecheck && npm run lint && npm run build && npm run test && npm run deferred:check"
```

- [ ] **Step 6: Run the focused test and the real checker**

Run: `npx vitest run tests/unit/tooling/deferred-items-check.test.ts && npm run deferred:check`

Expected: PASS; output contains `"role": "fresh-reviewer"` and no error lines from the checker.

- [ ] **Step 7: Mark T3 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'T3');
item.status = 'fixed';
item.rationale = 'The inventory schema, checker, and structured reviewer prompt are delivered with this task.';
item.evidence = ['scripts/check-deferred-items.mjs', 'tests/unit/tooling/deferred-items-check.test.ts'];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 8: Commit**

```bash
git add package.json scripts/check-deferred-items.mjs tests/unit/tooling/deferred-items-check.test.ts
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "test(tooling): gate deferred item dispositions"
```

---

### Task 2: GitHub Actions verify workflow

**Files:**
- Create: `.github/workflows/verify.yml`
- Create: `tests/unit/tooling/ci-workflow.test.ts`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: `npm run verify` from Task 1.
- Produces: required PR/push check named `verify / verify`; CI runs every local gate.

- [ ] **Step 1: Write the failing workflow test**

Create `tests/unit/tooling/ci-workflow.test.ts` with exactly:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = () => readFileSync('.github/workflows/verify.yml', 'utf8');

describe('verify workflow', () => {
  it('runs the full verification matrix on pull requests and main pushes', () => {
    const yaml = workflow();
    const required = [
      'pull_request:',
      'branches: [main]',
      'permissions:',
      'contents: read',
      'node-version: 24',
      'npm ci',
      'cp .env.example .env',
      'docker compose up -d --wait postgres redis minio',
      'docker compose up -d storage-init',
      'npm run db:migrate',
      'npm run verify',
      'npm run db:check',
      'npm audit --omit=dev',
    ];

    for (const token of required) {
      expect(yaml, `${token} is missing from the workflow`).toContain(token);
    }
  });

  it('does not auto-merge, deploy, publish, or depend on secrets', () => {
    const yaml = workflow();

    expect(yaml).not.toContain('auto-merge');
    expect(yaml).not.toContain('deploy');
    expect(yaml).not.toContain('upload-artifact');
    expect(yaml).not.toContain('secrets.');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/tooling/ci-workflow.test.ts`

Expected: FAIL because `.github/workflows/verify.yml` does not exist.

- [ ] **Step 3: Create the workflow**

Create `.github/workflows/verify.yml` with exactly:

```yaml
name: verify

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

concurrency:
  group: verify-${{ github.ref }}
  cancel-in-progress: true

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - name: Check out repository
        uses: actions/checkout@v4

      - name: Install Node 24
        uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Export test-safe environment
        run: cp .env.example .env

      - name: Start dependency services
        run: |
          docker compose up -d --wait postgres redis minio
          docker compose up -d storage-init

      - name: Apply migrations
        run: npm run db:migrate

      - name: Verify
        run: npm run verify

      - name: Check schema drift
        run: npm run db:check

      - name: Audit runtime dependencies
        run: npm audit --omit=dev

      - name: Stop dependency services
        if: always()
        run: docker compose down -v
```

- [ ] **Step 4: Run the focused test**

Run: `npx vitest run tests/unit/tooling/ci-workflow.test.ts`

Expected: PASS (2 tests).

- [ ] **Step 5: Mark T1 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'T1');
item.status = 'fixed';
item.rationale = 'Pull requests and main pushes now run the full verify matrix before merge.';
item.evidence = ['.github/workflows/verify.yml', 'tests/unit/tooling/ci-workflow.test.ts'];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 6: Commit**

```bash
git add .github/workflows/verify.yml tests/unit/tooling/ci-workflow.test.ts
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "ci: verify pull requests and main pushes"
```

---

### Task 3: Dependency boundary lint

**Files:**
- Create: `.dependency-cruiser.js`
- Create: `tests/unit/tooling/dependency-boundaries.test.ts`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: TypeScript path aliases in `tsconfig.json`.
- Produces: `npm run deps:check`, which must pass before build and tests in `npm run verify`.

- [ ] **Step 1: Write the failing boundary config test**

Create `tests/unit/tooling/dependency-boundaries.test.ts` with exactly:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('dependency boundaries', () => {
  it('forbids cross-feature imports, core-to-module imports, and cycles', () => {
    const config = readFileSync('.dependency-cruiser.js', 'utf8');

    for (const token of [
      "name: 'no-cross-feature-imports'",
      "^src/modules/([^/]+)/",
      "'^src/modules/$1/'",
      "name: 'no-core-to-modules'",
      '^src/core/http/principal\\.reader\\.ts$',
      '^src/core/config/app\\.config\\.ts$',
      "name: 'no-circular'",
    ]) {
      expect(config, `${token} is missing from the boundary config`).toContain(token);
    }
  });

  it('runs dependency-cruiser as a verify gate before build', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
      scripts: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(pkg.scripts['deps:check']).toBe(
      'depcruise --config .dependency-cruiser.js --ts-config tsconfig.json src',
    );
    expect(pkg.devDependencies['dependency-cruiser']).toBe('18.9.0');

    const order = [
      pkg.scripts.verify?.indexOf('npm run deps:check') ?? -1,
      pkg.scripts.verify?.indexOf('npm run build') ?? -1,
    ];
    expect(order[0]).toBeGreaterThan(-1);
    expect(order[1]).toBeGreaterThan(order[0] ?? -1);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/tooling/dependency-boundaries.test.ts`

Expected: FAIL because `.dependency-cruiser.js` and `deps:check` do not exist.

- [ ] **Step 3: Install the dev dependency**

Run: `npm install --save-dev --save-exact dependency-cruiser@18.9.0`

Expected: `package.json` and `package-lock.json` updated; no runtime dependency changed.

- [ ] **Step 4: Create the boundary config**

Create `.dependency-cruiser.js` with exactly:

```js
export default {
  forbidden: [
    {
      name: 'no-cross-feature-imports',
      comment: 'Feature modules depend on core, never on another feature module.',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/', pathNot: '^src/modules/$1/' },
    },
    {
      name: 'no-core-to-modules',
      comment:
        'Core may not depend on feature modules except the two recorded baseline seams.',
      severity: 'error',
      from: {
        path: '^src/core/',
        pathNot: [
          '^src/core/http/principal\\.reader\\.ts$',
          '^src/core/config/app\\.config\\.ts$',
        ],
      },
      to: { path: '^src/modules/' },
    },
    {
      name: 'no-circular',
      comment: 'Circular dependencies make container wiring and initialization order fragile.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
```

The two exceptions are the accepted rulings R10 (`PrincipalReader` consumes the auth user type) and R8 (`AppConfig` constructs `MediaUploadPolicy`). Do not add other exceptions in this task.

- [ ] **Step 5: Add the script and verify gate**

Edit `package.json` scripts to:

```json
"deps:check": "depcruise --config .dependency-cruiser.js --ts-config tsconfig.json src",
"verify": "npm run typecheck && npm run lint && npm run deps:check && npm run build && npm run test && npm run deferred:check"
```

- [ ] **Step 6: Run the focused test and the real boundary check**

Run: `npx vitest run tests/unit/tooling/dependency-boundaries.test.ts && npm run deps:check`

Expected: PASS with no dependency-cruiser violations. If a violation appears, add it to `docs/superpowers/reviews/ruling-dispositions.md` in Task 10 and fix it with a narrow seam there; do not weaken the rule in this task.

- [ ] **Step 7: Mark T2 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'T2');
item.status = 'fixed';
item.rationale = 'Dependency-cruiser now enforces module boundaries with two recorded exceptions.';
item.evidence = ['.dependency-cruiser.js', 'tests/unit/tooling/dependency-boundaries.test.ts'];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 8: Commit**

```bash
git add .dependency-cruiser.js package.json package-lock.json tests/unit/tooling/dependency-boundaries.test.ts
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "test(tooling): enforce dependency boundaries"
```

---

### Task 4: Pin floating Compose utility images

**Files:**
- Modify: `docker-compose.yml`
- Create: `scripts/check-compose-images.mjs`
- Create: `tests/unit/tooling/compose-images.test.ts`
- Modify: `package.json`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: Compose service file at repository root.
- Produces: `npm run compose:check`, placed after `deps:check` in `npm run verify`.

- [ ] **Step 1: Write the failing Compose check test**

Create `tests/unit/tooling/compose-images.test.ts` with exactly:

```ts
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const roots: string[] = [];

function rootWithCompose(image: string): string {
  const root = mkdtempSync(join(tmpdir(), 'compose-images-'));
  roots.push(root);
  writeFileSync(join(root, 'docker-compose.yml'), `services:\n  tool:\n    image: ${image}\n`);

  return root;
}

function runCheck(root: string) {
  return spawnSync(process.execPath, ['scripts/check-compose-images.mjs', '--root', root], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('compose image check', () => {
  it('rejects a floating latest tag', () => {
    const result = runCheck(rootWithCompose('adminer:latest'));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('floating image adminer:latest');
  });

  it('accepts a pinned image and the repository compose file', () => {
    const pinned = runCheck(rootWithCompose('adminer:5.4.2'));
    const repository = runCheck(process.cwd());

    expect(pinned.status, pinned.stderr).toBe(0);
    expect(repository.status, repository.stderr).toBe(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/tooling/compose-images.test.ts`

Expected: FAIL because `scripts/check-compose-images.mjs` does not exist and Compose still uses `latest`.

- [ ] **Step 3: Implement the checker**

Create `scripts/check-compose-images.mjs` with exactly:

```js
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const root = resolve(argument('--root') ?? process.cwd());
const composePath = join(root, 'docker-compose.yml');
const problems = [];
let lines = [];

try {
  lines = readFileSync(composePath, 'utf8').split(/\r?\n/);
} catch (error) {
  problems.push(`cannot read ${composePath}: ${error instanceof Error ? error.message : String(error)}`);
}

for (const [index, line] of lines.entries()) {
  const match = /^\s*image:\s*(\S+)\s*$/.exec(line);
  const image = match?.[1];

  if (image?.endsWith(':latest')) {
    problems.push(`line ${index + 1}: floating image ${image}`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`compose image check failed: ${problem}`);
  }
  process.exitCode = 1;
}
```

- [ ] **Step 4: Pin the four images**

Edit `docker-compose.yml` lines so the image declarations are exactly:

```yaml
    image: amazon/aws-cli:2.32.0
```

```yaml
    image: adminer:5.4.2
```

```yaml
    image: redis/redisinsight:2.70
```

```yaml
    image: axllent/mailpit:v1.34.0
```

All four tags were verified with `docker manifest inspect` on 2026-11-25. Preserve every port, environment override, profile, and credential comment around them.

- [ ] **Step 5: Add the script and verify gate**

Edit `package.json` scripts to:

```json
"compose:check": "node scripts/check-compose-images.mjs",
"verify": "npm run typecheck && npm run lint && npm run deps:check && npm run compose:check && npm run build && npm run test && npm run deferred:check"
```

- [ ] **Step 6: Run focused checks and Compose validation**

Run:

```bash
npx vitest run tests/unit/tooling/compose-images.test.ts
npm run compose:check
docker compose config -q
```

Expected: all PASS with no floating-image errors.

- [ ] **Step 7: Mark C5 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'C5');
item.status = 'fixed';
item.rationale = 'The four utility images are pinned to manifest-verified tags and a verify gate rejects latest.';
item.evidence = ['docker-compose.yml', 'scripts/check-compose-images.mjs', 'tests/unit/tooling/compose-images.test.ts'];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 8: Commit**

```bash
git add docker-compose.yml package.json scripts/check-compose-images.mjs tests/unit/tooling/compose-images.test.ts
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "fix(tooling): pin utility compose images"
```

---

### Task 5: Correct the packaged start entry and finish verify integration

**Files:**
- Modify: `package.json`
- Create: `scripts/check-start-entry.mjs`
- Create: `tests/unit/tooling/start-entry.test.ts`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: compiled output from `npm run build`.
- Produces: `npm run start:check` after build in `npm run verify`; `npm start` boots `dist/src/index.js`.

- [ ] **Step 1: Write the failing start-guard test**

Create `tests/unit/tooling/start-entry.test.ts` with exactly:

```ts
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const roots: string[] = [];

function rootWithStart(start: string, entryExists: boolean): string {
  const root = mkdtempSync(join(tmpdir(), 'start-entry-'));
  roots.push(root);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { start } }));

  if (entryExists) {
    mkdirSync(join(root, 'dist/src'), { recursive: true });
    writeFileSync(join(root, 'dist/src/index.js'), 'console.log("ok");\n');
  }

  return root;
}

function runCheck(root: string) {
  return spawnSync(process.execPath, ['scripts/check-start-entry.mjs', '--root', root], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('start entry check', () => {
  it('rejects a start target that is not emitted by the build', () => {
    const result = runCheck(rootWithStart('node dist/index.js', false));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('dist/index.js does not exist after build');
  });

  it('accepts the emitted entry and the repository start script after build', () => {
    const fixture = runCheck(rootWithStart('node dist/src/index.js', true));
    const repository = runCheck(process.cwd());

    expect(fixture.status, fixture.stderr).toBe(0);
    expect(repository.status, repository.stderr).toBe(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/tooling/start-entry.test.ts`

Expected: FAIL because `scripts/check-start-entry.mjs` does not exist and the repository start target is stale.

- [ ] **Step 3: Implement the guard**

Create `scripts/check-start-entry.mjs` with exactly:

```js
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const root = resolve(argument('--root') ?? process.cwd());
const manifestPath = join(root, 'package.json');
const problems = [];
let start;

try {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  start = manifest.scripts?.start;
} catch (error) {
  problems.push(`cannot read ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`);
}

if (typeof start !== 'string') {
  problems.push('package.json has no scripts.start');
} else {
  const match = /^node\s+(\S+)\s*$/.exec(start.trim());

  if (!match) {
    problems.push(`scripts.start must be "node <entry>", received ${start}`);
  } else {
    const entry = match[1];

    if (isAbsolute(entry) || entry.startsWith('..')) {
      problems.push(`start entry ${entry} must stay inside the repository`);
    } else if (!existsSync(join(root, entry))) {
      problems.push(`${entry} does not exist after build`);
    }
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`start entry check failed: ${problem}`);
  }
  process.exitCode = 1;
}
```

- [ ] **Step 4: Fix the start script and finish verify order**

Edit `package.json` scripts to:

```json
"start": "node dist/src/index.js",
"start:check": "node scripts/check-start-entry.mjs",
"verify": "npm run typecheck && npm run lint && npm run deps:check && npm run compose:check && npm run build && npm run start:check && npm run test && npm run deferred:check"
```

- [ ] **Step 5: Run focused checks and a real guarded build**

Run:

```bash
npm run build
npx vitest run tests/unit/tooling/start-entry.test.ts
npm run start:check
```

Expected: PASS. The real check must find `dist/src/index.js`.

- [ ] **Step 6: Mark C1 and T4 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const updates = {
  C1: {
    rationale: 'npm start now targets the emitted dist/src/index.js and a post-build guard prevents drift.',
    evidence: ['package.json', 'scripts/check-start-entry.mjs', 'tests/unit/tooling/start-entry.test.ts'],
  },
  T4: {
    rationale: 'npm run verify now includes typecheck, lint, deps:check, compose:check, build, start:check, tests, and deferred:check.',
    evidence: ['package.json', '.github/workflows/verify.yml', 'tests/unit/tooling/ci-workflow.test.ts'],
  },
};
for (const [id, update] of Object.entries(updates)) {
  const item = items.find((record) => record.id === id);
  item.status = 'fixed';
  item.rationale = update.rationale;
  item.evidence = update.evidence;
}
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 7: Commit**

```bash
git add package.json scripts/check-start-entry.mjs tests/unit/tooling/start-entry.test.ts
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "fix: start the compiled entry point"
```

---

### Task 6: Strengthen the final contract check against the inventory

**Files:**
- Modify: `tests/unit/openapi/final-contract-check.test.ts`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: inventory produced in Task 1 and updated by Tasks 2–5.
- Produces: contract test that fails when a deferred item lacks an artifact or disposition.

- [ ] **Step 1: Add the failing inventory assertion**

Edit `tests/unit/openapi/final-contract-check.test.ts`:

1. Change the first import to:

```ts
import { existsSync, readFileSync } from 'node:fs';
```

2. Append this block after the existing `quality refactor coverage` block:

```ts
interface DeferredItem {
  readonly id: string;
  readonly status: string;
  readonly rationale: string;
  readonly evidence: readonly string[];
  readonly task: string;
}

describe('deferred minors inventory', () => {
  const expectedIds = [
    'C1',
    'C2',
    'C3',
    'C4',
    'C5',
    'C6',
    'T1',
    'T2',
    'T3',
    'T4',
    'R1',
    'R2',
    'R3',
    'R4',
    'R5',
    'R6',
    'R7',
    'R8',
    'R9',
    'R10',
    'R11',
    'R12',
    'R13',
    'R14',
    'R15',
    'R16',
    'R17',
    'R18',
    'R19',
  ];

  it('records every deferred item with an existing artifact and disposition', () => {
    const items = JSON.parse(
      readFileSync('docs/superpowers/reviews/deferred-items.json', 'utf8'),
    ) as DeferredItem[];
    const ids = items.map((item) => item.id).sort();

    expect(ids).toEqual([...expectedIds].sort());
    expect(items.find((item) => item.id === 'C6')?.status).toBe('fixed');

    for (const item of items) {
      expect(['fixed', 'kept', 'deferred']).toContain(item.status);
      expect(item.task).toMatch(/^Task \d+$/);
      expect(item.rationale).not.toMatch(/TBD|TODO|FIXME|\?\?\?|pending|unknown/i);
      expect(item.evidence.length).toBeGreaterThan(0);

      for (const path of item.evidence) {
        expect(existsSync(path), `${item.id} references missing artifact ${path}`).toBe(true);
      }
    }
  });
});
```

- [ ] **Step 2: Run the focused test to verify it fails**

Run: `npx vitest run tests/unit/openapi/final-contract-check.test.ts`

Expected: FAIL because `C6` is still `deferred` in the inventory at this point. The rest of the new block already passes because every baseline evidence path exists.

- [ ] **Step 3: Mark C6 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'C6');
item.status = 'fixed';
item.rationale = 'The final contract test now validates inventory coverage and real artifact paths.';
item.evidence = [
  'tests/unit/openapi/final-contract-check.test.ts',
  'docs/superpowers/reviews/deferred-items.json',
];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 4: Run the strengthened contract test**

Run: `npx vitest run tests/unit/openapi/final-contract-check.test.ts`

Expected: PASS (4 tests). The existing 46 finding-ID assertion, unique operation-ID assertion, and `ErrorCode` assertion remain unchanged.

- [ ] **Step 5: Commit**

```bash
git add tests/unit/openapi/final-contract-check.test.ts
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "test: verify deferred artifacts in final contract"
```

---

### Task 7: Convert SelfDestructTimer to an injectable service

**Files:**
- Modify: `src/modules/messages/logic/entities/self-destruct-timer.ts`
- Modify: `src/modules/messages/logic/message-send-coordinator.ts`
- Modify: `src/modules/messages/messages.types.ts`
- Modify: `src/modules/messages/messages.container.ts`
- Create: `tests/unit/messages/self-destruct-timer.test.ts`
- Modify: `tests/unit/messages/message-send-coordinator.test.ts`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: `SelfDestructPreset` from `@/modules/messages/logic/entities/self-destruct-preset.js`.
- Produces: `SelfDestructTimer.expiryFor(preset, now?)` as an instance method; `MESSAGES_TYPES.SelfDestructTimer` binding.

- [ ] **Step 1: Write the failing timer test**

Create `tests/unit/messages/self-destruct-timer.test.ts` with exactly:

```ts
import { describe, expect, it } from 'vitest';
import { SelfDestructTimer } from '@/modules/messages/logic/entities/self-destruct-timer.js';

describe('SelfDestructTimer', () => {
  it('preserves the preset deadlines and null handling as an instance service', () => {
    const timer = new SelfDestructTimer();
    const now = new Date('2026-11-25T10:00:00.000Z');

    expect(timer.expiryFor(null, now)).toBeNull();
    expect(timer.expiryFor('24h', now)).toEqual(new Date('2026-11-26T10:00:00.000Z'));
    expect(timer.expiryFor('7d', now)).toEqual(new Date('2026-12-02T10:00:00.000Z'));
    expect(timer.expiryFor('90d', now)).toEqual(new Date('2027-02-23T10:00:00.000Z'));
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/messages/self-destruct-timer.test.ts`

Expected: FAIL because `expiryFor` is static and unavailable on the instance.

- [ ] **Step 3: Convert the timer**

Replace `src/modules/messages/logic/entities/self-destruct-timer.ts` with exactly:

```ts
import { injectable } from 'inversify';
import type { SelfDestructPreset } from '@/modules/messages/logic/entities/self-destruct-preset.js';

/** Maps API presets to server-computed deadlines. */
@injectable()
export class SelfDestructTimer {
  readonly seconds: Readonly<Record<SelfDestructPreset, number>> = {
    '24h': 86_400,
    '7d': 604_800,
    '90d': 7_776_000,
  };

  expiryFor(preset: SelfDestructPreset | null, now: Date = new Date()): Date | null {
    return preset === null ? null : new Date(now.getTime() + this.seconds[preset] * 1000);
  }
}
```

- [ ] **Step 4: Inject the timer into the coordinator**

In `src/modules/messages/logic/message-send-coordinator.ts`:

1. Keep the existing import of `SelfDestructTimer`.
2. Add the injected dependency as the final constructor parameter:

```ts
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
    @inject(MESSAGES_TYPES.SelfDestructTimer) private readonly timer: SelfDestructTimer,
  ) {}
```

3. Replace the static call in `expiryFor()`:

```ts
    return this.timer.expiryFor(membership?.selfDestructPreset ?? null);
```

- [ ] **Step 5: Bind the service**

In `src/modules/messages/messages.types.ts`, add after `SelfDestructCleanupWorker`:

```ts
  SelfDestructTimer: Symbol.for('Messages.SelfDestructTimer'),
```

In `src/modules/messages/messages.container.ts`, add this import:

```ts
import { SelfDestructTimer } from '@/modules/messages/logic/entities/self-destruct-timer.js';
```

Add this binding immediately before the `MessageSendCoordinator` binding:

```ts
    this.bind<SelfDestructTimer>(MESSAGES_TYPES.SelfDestructTimer)
      .to(SelfDestructTimer)
      .inSingletonScope();
```

- [ ] **Step 6: Update the coordinator unit fixture**

In `tests/unit/messages/message-send-coordinator.test.ts`, add this line after `const logger = { warn: vi.fn() };`:

```ts
  const timer = { expiryFor: vi.fn(() => null) };
```

Replace the coordinator constructor tail with:

```ts
    notifications as never,
    logger as never,
    timer as never,
  );
```

Add `timer` to the returned object:

```ts
    notifications,
    logger,
    timer,
```

Append this test inside the existing `describe` block:

```ts
  it('uses the injected timer for the membership self-destruct preset', async () => {
    const { coordinator, members, messages, timer } = setup();
    const expiresAt = new Date('2026-11-26T10:00:00.000Z');
    members.find.mockResolvedValueOnce({ selfDestructPreset: '24h' } as never);
    timer.expiryFor.mockReturnValueOnce(expiresAt);

    await coordinator.sendText('user1', 'chat1', { body: 'hello' });

    expect(timer.expiryFor).toHaveBeenCalledWith('24h');
    expect(messages.create).toHaveBeenCalledWith(expect.objectContaining({ expiresAt }));
  });
```

- [ ] **Step 7: Run focused tests and lint**

Run:

```bash
npx vitest run tests/unit/messages/self-destruct-timer.test.ts tests/unit/messages/message-send-coordinator.test.ts
npm run lint
```

Expected: PASS; Biome no longer reports the static-only-class warning.

- [ ] **Step 8: Mark C4 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'C4');
item.status = 'fixed';
item.rationale = 'SelfDestructTimer is injectable, bound in the messages container, and preserves all preset deadlines.';
item.evidence = [
  'src/modules/messages/logic/entities/self-destruct-timer.ts',
  'tests/unit/messages/self-destruct-timer.test.ts',
  'tests/unit/messages/message-send-coordinator.test.ts',
];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 9: Commit**

```bash
git add src/modules/messages tests/unit/messages
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "refactor(messages): inject SelfDestructTimer"
```

---

### Task 8: Remove repeatable scheduler noise in test teardown

**Files:**
- Modify: `src/modules/messages/logic/repeatable-cleanup.worker.ts`
- Modify: `src/modules/messages/messages.module.ts`
- Modify: `tests/helpers/test-app.ts`
- Modify: `tests/unit/messages/repeatable-cleanup-worker.test.ts`
- Add: `tests/unit/messages/test-shutdown-wiring.test.ts`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: BullMQ `Queue.removeJobScheduler(repeatKey)`.
- Produces: `RepeatableCleanupWorker.closeForTests()` and `MessagesModule.prepareForTestShutdown()`; production `close()` keeps its existing behavior.

- [ ] **Step 1: Add the failing teardown tests**

In `tests/unit/messages/repeatable-cleanup-worker.test.ts`:

1. Replace `interface FakeQueue` with:

```ts
interface FakeQueue {
  name: string;
  upsertJobScheduler: ReturnType<typeof vi.fn>;
  removeJobScheduler: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}
```

2. In `createQueue()`, change the fake to:

```ts
    const queue: FakeQueue = {
      name: 'test-cleanup',
      upsertJobScheduler: vi.fn(async () => undefined),
      removeJobScheduler: vi.fn(async () => true),
      close: vi.fn(async () => undefined),
    };
```

3. Append this test inside the existing `describe` block:

```ts
  it('removes the job scheduler before closing worker and queue for tests', async () => {
    const worker = new TestWorker({});
    await worker.start();
    const queue = state.queues[0];
    const runner = state.workers[0];

    await worker.closeForTests();

    expect(queue?.removeJobScheduler).toHaveBeenCalledWith('test-cleanup-run');

    const order = [
      queue?.removeJobScheduler.mock.invocationCallOrder[0] ?? 0,
      runner?.close.mock.invocationCallOrder[0] ?? 0,
      queue?.close.mock.invocationCallOrder[0] ?? 0,
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
```

Create `tests/unit/messages/test-shutdown-wiring.test.ts` with exactly:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('test shutdown wiring', () => {
  it('uses the opt-in scheduler cleanup before application disposal', () => {
    const helper = readFileSync('tests/helpers/test-app.ts', 'utf8');
    const module = readFileSync('src/modules/messages/messages.module.ts', 'utf8');

    expect(helper).toContain('prepareForTestShutdown()');
    expect(helper.indexOf('prepareForTestShutdown()')).toBeLessThan(
      helper.indexOf('this.application.stop()'),
    );
    expect(module).toContain('prepareForTestShutdown()');
    expect(module).toContain('closeForTests()');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/unit/messages/repeatable-cleanup-worker.test.ts tests/unit/messages/test-shutdown-wiring.test.ts`

Expected: FAIL because `closeForTests()` and `prepareForTestShutdown()` do not exist.

- [ ] **Step 3: Add the opt-in cleanup path**

In `src/modules/messages/logic/repeatable-cleanup.worker.ts`, add this interface after `RepeatableCleanupWorkerOptions`:

```ts
export interface RepeatableCleanupCloseOptions {
  readonly removeScheduler?: boolean | undefined;
}
```

Replace `close()` with:

```ts
  async close(options: RepeatableCleanupCloseOptions = {}): Promise<void> {
    const worker = this.worker;
    const queue = this.queue;
    this.worker = null;
    this.queue = null;

    if (options.removeScheduler === true && queue) {
      await queue.removeJobScheduler(this.options.repeatKey);
    }

    if (worker) {
      await worker.close();
    }

    if (queue) {
      await queue.close();
    }
  }

  /** Test-only: remove the repeat scheduler before closing the worker to avoid stale repeat jobs. */
  async closeForTests(): Promise<void> {
    await this.close({ removeScheduler: true });
  }
```

- [ ] **Step 4: Wire the test-only path**

In `src/modules/messages/messages.module.ts`, add this method before `dispose()`:

```ts
  /** Test-only shutdown hook; production disposal calls plain close(). */
  async prepareForTestShutdown(): Promise<void> {
    await this.container
      .get<SelfDestructCleanupWorker>(MESSAGES_TYPES.SelfDestructCleanupWorker)
      .closeForTests();
    await this.container
      .get<PinCleanupWorker>(MESSAGES_TYPES.PinCleanupWorker)
      .closeForTests();
  }
```

In `tests/helpers/test-app.ts`, add these imports:

```ts
import type { MessagesModule } from '@/modules/messages/messages.module.js';
```

Replace `close()` with:

```ts
  async close(): Promise<void> {
    await this.application.getModule<MessagesModule>('messages')?.prepareForTestShutdown();
    await this.application.stop();
  }
```

- [ ] **Step 5: Run focused tests**

Run: `npx vitest run tests/unit/messages/repeatable-cleanup-worker.test.ts tests/unit/messages/test-shutdown-wiring.test.ts`

Expected: PASS (4 tests).

- [ ] **Step 6: Run the full suite and assert the noise is gone**

Run:

```bash
npm test > /tmp/opencode/deferred-minors-test.log 2>&1 || { tail -n 60 /tmp/opencode/deferred-minors-test.log; exit 1; }
if grep -q 'Missing key for job repeat:' /tmp/opencode/deferred-minors-test.log; then
  grep 'Missing key for job repeat:' /tmp/opencode/deferred-minors-test.log
  exit 1
fi
tail -n 8 /tmp/opencode/deferred-minors-test.log
```

Expected: full suite passes with no `Missing key for job repeat:` lines.

- [ ] **Step 7: Mark C3 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'C3');
item.status = 'fixed';
item.rationale = 'Test teardown removes repeatable schedulers before closing workers; production close is unchanged.';
item.evidence = [
  'src/modules/messages/logic/repeatable-cleanup.worker.ts',
  'src/modules/messages/messages.module.ts',
  'tests/helpers/test-app.ts',
  'tests/unit/messages/repeatable-cleanup-worker.test.ts',
];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 8: Commit**

```bash
git add src/modules/messages tests/helpers/test-app.ts tests/unit/messages
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "test(messages): clean repeatable schedulers on teardown"
```

---

### Task 9: Guard Web Push delivery of legacy handles

**Files:**
- Modify: `src/modules/notifications/data/web-push-notification-sender.ts`
- Modify: `src/modules/notifications/logic/notification-delivery.worker.ts`
- No change: `src/modules/notifications/notifications.container.ts` (the existing adapter binding is reused).
- Modify: `tests/unit/notifications/web-push-notification-sender.test.ts`
- Modify: `tests/unit/notifications/notification-delivery.worker.test.ts`
- Create: `tests/integration/notifications/web-push-legacy-handle.test.ts`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: `TargetHandleAdapter.read(platform, handle): ReadHandle` and `UnsupportedHandleException`.
- Produces: delivery-time rejection of unsupported platforms with terminal skip; registration-time `400 UNSUPPORTED_HANDLE` remains unchanged.

- [ ] **Step 1: Add failing sender and worker tests**

In `tests/unit/notifications/web-push-notification-sender.test.ts`:

1. Replace imports with:

```ts
import { describe, expect, it, vi } from 'vitest';
import { DomainException } from '@/core/errors/domain.error.js';
import type { NotificationDelivery } from '@/core/notifications/notification-sender.js';
import { UnsupportedHandleException } from '@/modules/notifications/data/notification-errors.js';
import { WebPushNotificationSender } from '@/modules/notifications/data/web-push-notification-sender.js';
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';
```

2. In `setup()`, replace `const codec = new WebPushSubscriptionCodec();` and the sender construction with:

```ts
  const codec = new WebPushSubscriptionCodec();
  const adapter = new TargetHandleAdapter(codec);
  const logger = { warn: vi.fn() };
  const sender = new WebPushNotificationSender(client as never, adapter, logger as never);
```

3. Return the adapter as well:

```ts
  return { sender, client, codec, adapter, logger };
```

4. Append this test inside the existing `describe` block:

```ts
  it('rejects a legacy non-web handle without decoding it as a Web Push subscription', async () => {
    const { sender, client, codec } = setup();
    const decode = vi.spyOn(codec, 'decode');

    await expect(
      sender.send({ ...delivery, platform: 'ios', handle: 'legacy-ios-token' }),
    ).rejects.toBeInstanceOf(UnsupportedHandleException);

    expect(decode).not.toHaveBeenCalled();
    expect(client.sendNotification).not.toHaveBeenCalled();
  });
```

In `tests/unit/notifications/notification-delivery.worker.test.ts`:

1. Add this import:

```ts
import { UnsupportedHandleException } from '@/modules/notifications/data/notification-errors.js';
```

2. Append this test inside the first `describe` block:

```ts
  it('marks an unsupported legacy handle sent without retrying or dead-lettering', async () => {
    const { worker, targets, sender, outbox, logger } = setup();
    targets.findActiveById.mockResolvedValueOnce({ ...target, platform: 'ios' });
    sender.send.mockRejectedValueOnce(new UnsupportedHandleException('ios'));

    await expect(worker.process(job(0))).resolves.toBeUndefined();

    expect(outbox.markSent).toHaveBeenCalledWith('row1', expect.any(Date));
    expect(outbox.markFailed).not.toHaveBeenCalled();
    expect(outbox.markDead).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        deliveryId: 'row1',
        targetId: 'target1',
        platform: 'ios',
        handleHash: target.handleHash,
      }),
      'Skipping unsupported notification target',
    );
  });
```

- [ ] **Step 2: Add the failing integration test**

Create `tests/integration/notifications/web-push-legacy-handle.test.ts` with exactly:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as webpush from 'web-push';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import { PostgresNotificationOutboxRepository } from '@/modules/notifications/data/postgres-notification-outbox.repository.js';
import { PostgresNotificationTargetRepository } from '@/modules/notifications/data/postgres-notification-target.repository.js';
import { WebPushClient } from '@/modules/notifications/data/web-push.client.js';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from '../messages/messaging-api.fixture.js';

const ENV_NAMES = [
  'NOTIFICATION_PROVIDER',
  'NOTIFICATION_VAPID_SUBJECT',
  'NOTIFICATION_VAPID_PUBLIC_KEY',
  'NOTIFICATION_VAPID_PRIVATE_KEY',
] as const;

describe('legacy notification handles under webpush', () => {
  let app: TestApp | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    vi.restoreAllMocks();
  });

  it('marks a legacy non-web outbox row sent without calling the provider', async () => {
    const keys = webpush.generateVAPIDKeys();
    const original = new Map(ENV_NAMES.map((name) => [name, process.env[name]]));

    try {
      process.env.NOTIFICATION_PROVIDER = 'webpush';
      process.env.NOTIFICATION_VAPID_SUBJECT = 'mailto:ops@example.test';
      process.env.NOTIFICATION_VAPID_PUBLIC_KEY = keys.publicKey;
      process.env.NOTIFICATION_VAPID_PRIVATE_KEY = keys.privateKey;
      const send = vi
        .spyOn(WebPushClient.prototype, 'sendNotification')
        .mockResolvedValue(undefined);

      app = await TestApp.create();
      await app.clearDatabase();
      const fixture = new MessagingApiFixture(app);
      const user = await fixture.verifiedUser('LegacyHandleUser');
      const config = app.container.get<AppConfig>(CORE_TYPES.Config);
      const key = config.notifications.encryptionKey;

      if (!key) {
        throw new Error('notification target encryption key was not configured');
      }

      const cipher = new NotificationTargetCipher(key);
      const sealed = cipher.encrypt('legacy-ios-token');
      const targets = new PostgresNotificationTargetRepository(app.db);
      const target = await targets.createWithinLimit(user.id, 10, {
        userId: user.id,
        platform: 'ios',
        ...sealed,
        label: null,
      });

      expect(target?.platform).toBe('ios');
      if (!target) {
        throw new Error('legacy target was not seeded');
      }

      const outbox = new PostgresNotificationOutboxRepository(app.db);
      const eventId = await outbox.nextEventId();
      const [seeded] = await outbox.createMany([
        {
          eventId,
          targetId: target.id,
          userId: user.id,
          type: 'message_created',
          payload: {
            chatId: eventId,
            messageId: eventId,
            senderId: user.id,
            occurredAt: new Date().toISOString(),
          },
        },
      ]);

      expect(seeded).toBeDefined();
      if (!seeded) {
        throw new Error('outbox row was not seeded');
      }

      await app.close();
      app = await TestApp.create();
      const repository = new PostgresNotificationOutboxRepository(app.db);

      let status = '';
      for (let attempt = 0; attempt < 40; attempt += 1) {
        status = (await repository.findById(seeded.id))?.status ?? '';
        if (status === 'sent') {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      expect(status).toBe('sent');
      expect(send).not.toHaveBeenCalled();
    } finally {
      for (const name of ENV_NAMES) {
        const value = original.get(name);
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
    }
  });
});
```

- [ ] **Step 3: Run the focused tests to verify they fail**

Run: `npx vitest run tests/unit/notifications/web-push-notification-sender.test.ts tests/unit/notifications/notification-delivery.worker.test.ts tests/integration/notifications/web-push-legacy-handle.test.ts`

Expected: FAIL because the sender still uses the codec directly and the worker has no terminal skip.

- [ ] **Step 4: Route the sender through the adapter**

Replace `src/modules/notifications/data/web-push-notification-sender.ts` with exactly:

```ts
import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type {
  NotificationDelivery,
  NotificationSender,
} from '@/core/notifications/notification-sender.js';
import { ProviderDeliveryFailedException } from '@/modules/notifications/data/notification-errors.js';
import type { WebPushClient } from '@/modules/notifications/data/web-push.client.js';
import type { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

const PUSH_TTL_SECONDS = 86_400;

/** Sends IDs-only Web Push messages through the provider-agnostic sender port. */
@injectable()
export class WebPushNotificationSender implements NotificationSender {
  constructor(
    @inject(NOTIFICATION_TYPES.WebPushClient) private readonly client: WebPushClient,
    @inject(NOTIFICATION_TYPES.TargetHandleAdapter) private readonly adapter: TargetHandleAdapter,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {}

  async send(input: NotificationDelivery): Promise<void> {
    const handle = this.adapter.read(input.platform, input.handle);

    if (handle.kind !== 'web') {
      throw new Error('Web Push sender requires a web subscription handle');
    }

    const payload = JSON.stringify({
      type: input.type,
      chatId: input.chatId,
      messageId: input.messageId,
      senderId: input.senderId,
      ...(input.mentionedUserId === null ? {} : { mentionedUserId: input.mentionedUserId }),
      occurredAt: input.occurredAt,
    });

    try {
      await this.client.sendNotification(handle.subscription, payload, {
        TTL: PUSH_TTL_SECONDS,
        topic: input.deliveryId.replaceAll('-', ''),
      });
    } catch (error) {
      const statusCode = this.client.statusCodeOf(error);
      const context: {
        deliveryId: string;
        targetId: string;
        handleHash: string;
        platform: string;
        statusCode?: number;
      } = {
        deliveryId: input.deliveryId,
        targetId: input.targetId,
        handleHash: input.handleHash,
        platform: input.platform,
      };

      if (statusCode !== undefined) {
        context.statusCode = statusCode;
      }

      this.logger.warn(context, 'Web Push delivery failed');
      throw new ProviderDeliveryFailedException(error);
    }
  }
}
```

- [ ] **Step 5: Add the terminal skip to the worker**

In `src/modules/notifications/logic/notification-delivery.worker.ts`, add this import:

```ts
import { UnsupportedHandleException } from '@/modules/notifications/data/notification-errors.js';
```

Replace the `catch (error)` body start with this branch before the existing failure logic:

```ts
    } catch (error) {
      if (error instanceof UnsupportedHandleException) {
        this.logger.warn(
          {
            deliveryId: row.id,
            targetId: target.id,
            platform: target.platform,
            handleHash: target.handleHash,
          },
          'Skipping unsupported notification target',
        );
        await this.outbox.markSent(row.id, new Date());

        return;
      }

      const message = error instanceof Error ? error.message : 'Unknown sender failure';
```

Keep the rest of the retry/dead-letter code unchanged.

- [ ] **Step 6: Confirm container injection**

`src/modules/notifications/notifications.container.ts` already binds `TargetHandleAdapter` and `WebPushNotificationSender`, so Inversify resolves the new constructor dependency automatically. Verify the existing binding is unchanged:

```ts
    this.bind<WebPushNotificationSender>(NOTIFICATION_TYPES.WebPushNotificationSender)
      .to(WebPushNotificationSender)
      .inSingletonScope();
```

Do not edit the container. The sender replacement in Step 4 removes the now-unused `WebPushSubscriptionCodec` import from the sender file only; the codec remains bound for the adapter and repository tests.

- [ ] **Step 7: Run focused tests**

Run: `npx vitest run tests/unit/notifications tests/integration/notifications/web-push-legacy-handle.test.ts`

Expected: PASS, including the new integration test with no `WebPushClient.sendNotification` call.

- [ ] **Step 8: Verify registration-time behavior is unchanged**

Run: `npx vitest run tests/integration/notifications/notification-target-api.test.ts`

Expected: PASS; `POST /api/notifications/targets` with `ios` under `webpush` still returns `400 UNSUPPORTED_HANDLE`.

- [ ] **Step 9: Mark C2 fixed**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
const item = items.find((record) => record.id === 'C2');
item.status = 'fixed';
item.rationale = 'Delivery now reads handles through TargetHandleAdapter and terminal-skips unsupported legacy rows.';
item.evidence = [
  'src/modules/notifications/data/web-push-notification-sender.ts',
  'src/modules/notifications/logic/notification-delivery.worker.ts',
  'tests/unit/notifications/web-push-notification-sender.test.ts',
  'tests/unit/notifications/notification-delivery.worker.test.ts',
  'tests/integration/notifications/web-push-legacy-handle.test.ts',
];
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 10: Commit**

```bash
git add src/modules/notifications tests/unit/notifications tests/integration/notifications
git add -f docs/superpowers/reviews/deferred-items.json
git commit -m "fix(notifications): guard legacy web push handles"
```

---

### Task 10: Re-evaluate and record every accepted ruling

**Files:**
- Create: `docs/superpowers/reviews/ruling-dispositions.md`
- Create: `tests/unit/tooling/ruling-dispositions.test.ts`
- Modify: `docs/superpowers/reviews/deferred-items.json`

**Interfaces:**
- Consumes: original quality-refactor spec/plan and the completed tooling/defect gates.
- Produces: final `kept` disposition for R1–R19; no API, env, auth, or migration change.

- [ ] **Step 1: Write the failing disposition test**

Create `tests/unit/tooling/ruling-dispositions.test.ts` with exactly:

```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface InventoryItem {
  readonly id: string;
  readonly status: string;
  readonly evidence: readonly string[];
}

describe('ruling dispositions', () => {
  const ids = [
    'R1',
    'R2',
    'R3',
    'R4',
    'R5',
    'R6',
    'R7',
    'R8',
    'R9',
    'R10',
    'R11',
    'R12',
    'R13',
    'R14',
    'R15',
    'R16',
    'R17',
    'R18',
    'R19',
  ];

  it('records one kept decision for every accepted ruling', () => {
    const items = JSON.parse(
      readFileSync('docs/superpowers/reviews/deferred-items.json', 'utf8'),
    ) as InventoryItem[];
    const record = readFileSync('docs/superpowers/reviews/ruling-dispositions.md', 'utf8');
    const rulings = items.filter((item) => item.id.startsWith('R'));

    expect(rulings.map((item) => item.id).sort()).toEqual([...ids].sort());

    for (const id of ids) {
      const item = rulings.find((candidate) => candidate.id === id);
      expect(record, `${id} has no decision record`).toContain(`### ${id}`);
      expect(item?.status).toBe('kept');
      expect(item?.evidence).toContain('docs/superpowers/reviews/ruling-dispositions.md');
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/unit/tooling/ruling-dispositions.test.ts`

Expected: FAIL because the decision record does not exist and R items are still `deferred`.

- [ ] **Step 3: Gather tooling proof**

Run:

```bash
npm run deps:check
npm run compose:check
npm run start:check
npm run deferred:check > /tmp/opencode/deferred-review-prompt.json
npx vitest run tests/unit/openapi/final-contract-check.test.ts
```

Expected: all PASS. The reviewer prompt at `/tmp/opencode/deferred-review-prompt.json` contains only C/T items whose status is not `kept`; every R item remains a documented decision, not a tooling violation.

- [ ] **Step 4: Write the decision records**

Create `docs/superpowers/reviews/ruling-dispositions.md` with exactly:

```md
# Ruling dispositions

Baseline: merged `main` at `35c0d7c` plus the approved follow-up spec at `48a917e`.

Rule: a ruling changes only when tooling output, a failing test, or a measured regression proves a concrete user-visible or operational benefit. No such proof was found for the items below, so each is **kept** with evidence.

### R1

- Original: no dependency-cruiser and no `src/packages` scaffold in the original refactor.
- Re-evaluation: the follow-up explicitly overrides the no-new-dependency constraint, so dependency-cruiser is now a gate (Task 3), but `deps:check` reports no cross-feature or core-to-module violation that a package move would fix.
- Alternatives considered: add dependency-cruiser only (delivered) versus scaffold `src/packages`; the latter adds broad rewrites with no gate-found violation.
- User-visible effect: none. Public imports and runtime behavior are unchanged.
- Test plan: `npm run deps:check` and `tests/unit/tooling/dependency-boundaries.test.ts` must pass with exactly two recorded exceptions.
- Disposition: **kept**; do not scaffold `src/packages`.

### R2

- Original: `grill-me` could not be loaded, so adversarial challenge was recorded in the ledger.
- Re-evaluation: Task 1 replaced the unavailable tool with a committed inventory checker and structured reviewer prompt; this provides the repeatable review input without a new dependency.
- Alternatives considered: restore the unavailable `grill-me` skill (not loadable) versus commit a deterministic harness; the harness is chosen.
- User-visible effect: none.
- Test plan: `npm run deferred:check` prints the reviewer prompt and `tests/unit/tooling/deferred-items-check.test.ts` passes.
- Disposition: **kept**; the new harness, not a restored `grill-me` skill, is the process gate.

### R3

- Original: literal skill-stacking ambiguity was resolved in favor of the approved plan and spec.
- Re-evaluation: the follow-up keeps one spec and one plan; tooling tests pin the resulting workflow. No user-facing behavior depends on the interpretation.
- Alternatives considered: literal skill stacking versus one approved spec and plan; one spec and plan remain authoritative.
- User-visible effect: none.
- Test plan: CI workflow, inventory, and contract tests pin the single-spec workflow without changing runtime behavior.
- Disposition: **kept**.

### R4

- Original: password-reset expiry uses the database clock inside the claim rule.
- Re-evaluation: no test or incident shows clock disagreement, and a migration or alternate clock source would add risk without evidence.
- Alternatives considered: keep the DB clock versus inject an application clock or add schema state; no defect justifies the latter.
- User-visible effect: reset behavior stays unchanged, including single-use consumption and TTL rejection.
- Test plan: password-reset unit and integration tests plus the full suite must pass.
- Disposition: **kept**.

### R5

- Original: the MFA persistence adapter accepts a precomputed `valid` flag.
- Re-evaluation: TOTP/recovery verification remains in `MfaService`; moving it into persistence would weaken layering without a proven correctness gain.
- Alternatives considered: precomputed `valid` flag (kept) versus verifying TOTP inside the repository; the latter mixes domain logic into persistence.
- User-visible effect: MFA challenge behavior stays unchanged.
- Test plan: MFA unit and integration tests must pass unchanged.
- Disposition: **kept**.

### R6

- Original: protected MFA routes keep limiter-before-auth order.
- Re-evaluation: reversing order would change rate-bucket accounting and error precedence. No test proves a better order.
- Alternatives considered: limiter-before-auth (kept) versus auth-first; auth-first changes bucket ownership and error precedence.
- User-visible effect: existing `RateLimit` headers and error precedence remain stable.
- Test plan: MFA route tests, including the `RateLimit`-header assertion, must pass.
- Disposition: **kept**.

### R7

- Original: the notification worker starts before `requeuePending()`.
- Re-evaluation: the startup-drain test passes with this order; reversing it previously caused pending rows to requeue before a consumer existed.
- Alternatives considered: worker-before-requeue (kept) versus requeue-before-worker; the latter caused 30s hook timeouts in the original work.
- User-visible effect: pending notifications still drain once after boot.
- Test plan: the startup-drain integration test and full suite must pass.
- Disposition: **kept**.

### R8

- Original: `AppConfig` constructs the module-owned `MediaUploadPolicy`.
- Re-evaluation: `deps:check` records this as one of two explicit exceptions. A core DI symbol would add indirection without fixing a violation.
- Alternatives considered: current construction (kept) versus a new core DI token for the module policy; no gate-found violation requires the token.
- User-visible effect: media type/size policy stays byte-for-byte identical.
- Test plan: `deps:check` with the recorded exception plus media config and version tests must pass.
- Disposition: **kept** with the recorded boundary exception.

### R9

- Original: Compose keeps pinned `edoburu/pgbouncer:v1.24.1-p1`.
- Re-evaluation: `docker compose config -q` passes and the alternate upstream image was previously shown not to honor this file's environment contract.
- Alternatives considered: keep the verified pinned repository (kept) versus switch to `pgbouncer/pgbouncer`; the latter ignores `DB_HOST`/`POOL_MODE` in this Compose file.
- User-visible effect: local PgBouncer port and transaction pooling remain unchanged.
- Test plan: `docker compose config -q`, `npm run compose:check`, and a manifest check must pass.
- Disposition: **kept**; only the four floating utility images were pinned in Task 4.

### R10

- Original: exception classes remain at their existing core error import paths while status ownership moved to module catalogs.
- Re-evaluation: moving roughly fifty imports adds churn without behavior change; `deps:check` records the one type-only core exception and the catalog tests pin statuses.
- Alternatives considered: keep import paths (kept) versus relocate exception classes; relocation adds churn with no status or code change.
- User-visible effect: no error code or status changes.
- Test plan: error catalog tests and the full suite must pass.
- Disposition: **kept**.

### R11

- Original: real constructor signatures were kept instead of illustrative plan snippets.
- Re-evaluation: constructor changes would break Inversify bindings and tests without a proven capability gain. Task 7 intentionally adds one narrow dependency to remove the static-only warning.
- Alternatives considered: keep real signatures (kept) versus rewrite to illustrative snippets; the latter risks DI breakage. The Task 7 timer change is a separate C4 fix.
- User-visible effect: none.
- Test plan: typecheck plus coordinator and timer unit tests must pass.
- Disposition: **kept** for Tasks 1–10 shapes; Task 7 change is separately covered by C4.

### R12

- Original: options objects were kept where plan snippets used illustrative positional arguments.
- Re-evaluation: current signatures are typechecked and documented; no measured readability or correctness gain justifies churn.
- Alternatives considered: options objects (kept) versus positional snippets; positional rewrites add churn without a proven gain.
- User-visible effect: none.
- Test plan: typecheck and focused unit suites must pass.
- Disposition: **kept**.

### R13

- Original: no notification provider registry was introduced.
- Re-evaluation: configuration selects exactly one provider at boot. A registry would add runtime selection with no configured second provider.
- Alternatives considered: single boot-time provider (kept) versus runtime registry; no second provider exists to select.
- User-visible effect: `NOTIFICATION_PROVIDER` semantics remain unchanged.
- Test plan: notification config and container tests must pass.
- Disposition: **kept**.

### R14

- Original: no claim state, lease, status field, or migration was added to the notification outbox.
- Re-evaluation: no reproducer shows duplicate delivery that the existing unique index and worker drain cannot handle; migrations require independent proof.
- Alternatives considered: keep current schema (kept) versus add claim state and a migration; no duplicate-delivery reproducer exists.
- User-visible effect: outbox schema and API unchanged.
- Test plan: outbox integration tests and `npm run db:check` must pass.
- Disposition: **kept**.

### R15

- Original: direct-chat creation calls `createWithMembers`.
- Re-evaluation: the existing seam preserves admission behavior and repository tests; no alternate seam improves it.
- Alternatives considered: `createWithMembers` (kept) versus a new direct-chat admission seam; no behavior gain was measured.
- User-visible effect: direct-chat creation responses unchanged.
- Test plan: chat admission integration tests must pass.
- Disposition: **kept**.

### R16

- Original: E2EE device keyset cursor is `deviceId` ordered ascending.
- Re-evaluation: pagination tests pass with the existing unique `(user_id, device_id)` index and no migration; no instability was measured.
- Alternatives considered: `deviceId` ascending (kept) versus a different cursor or order; no unstable ordering was observed.
- User-visible effect: `meta.pagination.nextCursor` shape unchanged.
- Test plan: E2EE pagination integration tests and `npm run db:check` must pass.
- Disposition: **kept**.

### R17

- Original: the full existing media extension map was preserved.
- Re-evaluation: narrowing the map would change accepted uploads; no compatibility benefit was proven.
- Alternatives considered: full map (kept) versus a narrowed allowlist; narrowing changes accepted uploads.
- User-visible effect: upload acceptance unchanged.
- Test plan: media key-factory and config tests must pass.
- Disposition: **kept**.

### R18

- Original: `MediaScanCommitter.commit()` keeps an optional version argument.
- Re-evaluation: pending rows have no stored version, and version pinning tests pass with the optional argument.
- Alternatives considered: optional version (kept) versus required version; pending rows cannot supply a stored version before finalize.
- User-visible effect: finalize responses unchanged.
- Test plan: committer pending-row and media version tests must pass.
- Disposition: **kept**.

### R19

- Original: final contract tests were characterization tests after fixing the GitHub OAuth environment gap.
- Re-evaluation: Task 6 strengthens the contract with inventory artifacts; a stricter RED phase would not add coverage beyond the environment stub already pinned.
- Alternatives considered: characterization tests with the env stub (kept) versus a stricter RED phase; the added inventory assertion in Task 6 supplies the missing coverage.
- User-visible effect: OpenAPI document unchanged.
- Test plan: the strengthened final contract test and full suite must pass.
- Disposition: **kept**.
```

- [ ] **Step 5: Mark every R item kept**

Run:

```bash
node --input-type=module <<'NODE'
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'docs/superpowers/reviews/deferred-items.json';
const items = JSON.parse(readFileSync(path, 'utf8'));
for (const item of items) {
  if (!item.id.startsWith('R')) {
    continue;
  }
  item.status = 'kept';
  item.rationale = 'No tooling output, failing test, or measured regression proved a benefit in changing this accepted ruling.';
  item.evidence = ['docs/superpowers/reviews/ruling-dispositions.md'];
}
writeFileSync(path, `${JSON.stringify(items, null, 2)}\n`);
NODE
```

- [ ] **Step 6: Run the disposition and inventory checks**

Run: `npx vitest run tests/unit/tooling/ruling-dispositions.test.ts && npm run deferred:check`

Expected: PASS. The reviewer prompt now contains only fixed C/T items, which the fresh reviewer must challenge before merge.

- [ ] **Step 7: Commit**

```bash
git add tests/unit/tooling/ruling-dispositions.test.ts
git add -f docs/superpowers/reviews/ruling-dispositions.md docs/superpowers/reviews/deferred-items.json
git commit -m "docs: record accepted ruling dispositions"
```

---

### Task 11: Documentation alignment, final verification, and delivery

**Files:**
- Modify: `README.md`
- Modify: `AGENTS.md`
- No change: `.env.example` (no environment variable names or defaults changed)

**Interfaces:**
- Consumes: all tasks above.
- Produces: a green PR with CI, complete docs, fresh review, compiled smoke evidence, and no leftover processes or users.

- [ ] **Step 1: Update the README script list**

Replace lines 893–909 of `README.md` with:

```bash
npm run dev        # tsx watch
npm run clean      # remove dist
npm run typecheck  # tsc --noEmit
npm test           # run Vitest integration tests
npm run test:watch # vitest watch mode
npm run build      # clean + tsc + tsc-alias (no source maps)
npm run start      # node dist/src/index.js
npm run start:check  # verify the packaged entry exists after build
npm run lint       # biome check
npm run check      # biome check --write
npm run deps:check   # enforce module dependency boundaries
npm run compose:check # reject floating Compose utility images
npm run deferred:check # validate deferred-item dispositions and print review prompt
npm run verify     # typecheck + lint + deps + compose + build + start + test + deferred items
npm run db:generate  # generate SQL from the Drizzle schema
npm run db:migrate   # apply pending Drizzle migrations
npm run db:check     # detect schema drift
npm run db:studio    # open Drizzle Studio (development only)
npm run db:reset     # drop local schemas and rebuild from migrations
```

Append after the script block:

```md
Pull requests and pushes to `main` run `.github/workflows/verify.yml`. The workflow installs Node 24, starts PostgreSQL/Redis/MinIO with Docker Compose, applies migrations, runs `npm run verify`, checks schema drift, and audits runtime dependencies. It does not deploy, publish, or merge.
```

- [ ] **Step 2: Update AGENTS.md commands and definition of done**

Replace lines 28–35 of `AGENTS.md` with:

```bash
npm test            # run Vitest integration tests
npm run test:watch  # run Vitest in watch mode
npm run typecheck   # tsc --noEmit (app + tests)
npm run lint        # biome check
npm run check       # biome check --write
npm run build       # tsc + tsc-alias
npm run verify      # typecheck + lint + deps + compose + build + start + test + deferred items
npm run start       # run dist/src/index.js
```

Replace definition-of-done item 1 with:

```md
1. Run `npm run verify` (typecheck, lint, dependency boundaries, Compose pins, build, start entry, tests, and deferred-item dispositions).
```

- [ ] **Step 3: Confirm no environment drift**

Run:

```bash
git diff -- .env.example
```

Expected: empty output. If any environment line changed, revert it and update code to use the existing name.

- [ ] **Step 4: Run the complete local verification matrix**

Start services first:

```bash
docker compose up -d postgres redis minio storage-init
npm run db:migrate
```

Run:

```bash
npm run verify
npm run db:check
npm audit --omit=dev
docker compose config -q
npm test > /tmp/opencode/deferred-minors-final-test.log 2>&1 || { tail -n 80 /tmp/opencode/deferred-minors-final-test.log; exit 1; }
if grep -q 'Missing key for job repeat:' /tmp/opencode/deferred-minors-final-test.log; then
  grep 'Missing key for job repeat:' /tmp/opencode/deferred-minors-final-test.log
  exit 1
fi
tail -n 12 /tmp/opencode/deferred-minors-final-test.log
```

Expected: `npm run verify` passes every gate, `db:check` prints `Everything's fine 🐶🔥`, audit reports `0 vulnerabilities`, Compose config is valid, the full suite passes, and no repeat-key noise appears.

- [ ] **Step 5: Compiled HTTP smoke through the corrected start script**

Run:

```bash
npm run build
PORT=4510 \
DATABASE_URL=postgres://app:app@localhost:5434/inversify \
REDIS_URL=redis://localhost:6381 \
MEDIA_ENDPOINT=http://localhost:9000 \
MEDIA_ACCESS_KEY_ID=minioadmin \
MEDIA_SECRET_ACCESS_KEY=minioadmin \
MEDIA_SCAN_REQUIRED=false \
MFA_ENCRYPTION_KEY=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY \
NOTIFICATION_TARGET_ENCRYPTION_KEY=bm90aWZpY2F0aW9uLXRlc3Qta2V5LTMyLWJ5dGVzISE \
NOTIFICATIONS_ENABLED=false \
npm start > /tmp/opencode/deferred-minors-smoke.log 2>&1 &
API_PID=$!
for attempt in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:4510/health/live > /tmp/opencode/deferred-minors-live.json; then
    break
  fi
  sleep 0.5
done
LIVE_STATUS=$(curl -sS -o /tmp/opencode/deferred-minors-live.json -w '%{http_code}' http://127.0.0.1:4510/health/live)
OPENAPI_STATUS=$(curl -sS -o /tmp/opencode/deferred-minors-openapi.json -w '%{http_code}' http://127.0.0.1:4510/api/openapi.json)
CHATS_STATUS=$(curl -sS -o /tmp/opencode/deferred-minors-chats.json -w '%{http_code}' http://127.0.0.1:4510/api/chats)
kill "$API_PID"
wait "$API_PID" || true
printf 'live=%s openapi=%s chats=%s\n' "$LIVE_STATUS" "$OPENAPI_STATUS" "$CHATS_STATUS"
test "$LIVE_STATUS" = '200'
test "$OPENAPI_STATUS" = '200'
test "$CHATS_STATUS" = '401'
grep -q '"success":false' /tmp/opencode/deferred-minors-chats.json
grep -q '"code":"UNAUTHORIZED"' /tmp/opencode/deferred-minors-chats.json
```

Expected: `live=200 openapi=200 chats=401`; the error response uses the standard envelope and `UNAUTHORIZED`. This proves `npm start` works and public API/auth behavior did not drift.

- [ ] **Step 6: Fresh whole-branch review**

Run:

```bash
REVIEW_RANGE=$(git merge-base origin/main HEAD)..HEAD
printf '%s\n' "$REVIEW_RANGE"
git diff --stat "$REVIEW_RANGE"
npm run deferred:check
```

Give a fresh reviewer the approved spec, this plan, `docs/superpowers/reviews/deferred-items.json`, `docs/superpowers/reviews/ruling-dispositions.md`, and the diff. Require: no Critical or Important findings, every C/T item challenged against its evidence, and every R item confirmed as an evidence-backed `kept` decision.

- [ ] **Step 7: Clean up**

Run:

```bash
pgrep -af 'dist/src/index.js' || true
psql postgres://app:app@localhost:5434/inversify -tAc "select count(*) from users where email like 'smoke-%';"
docker compose down
```

Expected: no API process, `0` temporary users, and all Compose services/networks removed.

- [ ] **Step 8: Commit documentation and deliver**

```bash
git add README.md AGENTS.md
git commit -m "docs: align deferred minors follow-up"
git push -u origin followup/deferred-minors
gh pr create --base main --head followup/deferred-minors \
  --title 'Resolve deferred minors with convergence gates' \
  --body 'Resolves C1-C6, T1-T4, and records dispositions for R1-R19. CI, verify, db:check, audit, compiled smoke, and fresh review must be green before merge.'
gh pr checks --watch
```

Do not merge automatically. After CI and review are green, present the PR URL and let the human partner choose merge strategy and timing.

## Self-Review

- **Spec coverage:** §1–§5 map to Tasks 1–9; §6 maps to Task 10; §7–§9 map to Task 11. No spec requirement is unassigned.
- **Placeholder scan:** every step contains exact file content, command, or assertion. No `TBD`, `TODO`, `fill in`, or "similar to" instructions remain except as negative test data in the checker/contract tests.
- **Type consistency:** `TargetHandleAdapter.read`, `UnsupportedHandleException`, `SelfDestructTimer.expiryFor`, `closeForTests()`, `prepareForTestShutdown()`, and the inventory schema use the same names and signatures wherever they are consumed.
- **Review Focus:** all five failure modes have owning tests in Tasks 1–5, 6, 8, 9, and 11.
- **Contract safety:** no task changes an environment variable, public response shape, auth invariant, or database schema. The only added package is dev-only `dependency-cruiser@18.9.0`.
