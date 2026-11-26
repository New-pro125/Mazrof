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
