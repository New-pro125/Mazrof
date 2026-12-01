# Final Review Fix Wave Report

## Summary

Addressed the two Important findings from the whole-branch review:

1. **Viewer manual Retry ineffective after repeated media element errors** — fixed by clearing the per-key element retry marker when entering the fatal/manual-retry state.
2. **Missing feed integration coverage for core read-model behaviors** — added 4 new integration tests (auth 401, expired exclusion, multi-story grouping/ordering, owner field shapes) and fixed backend story ordering to newest-first for playback.

## Changes

### 1. Viewer manual retry fix (`Frontend/features/stories/client/use-story-viewer.ts`)

**File:** `Frontend/features/stories/client/use-story-viewer.ts:413`

Added `mediaElementRetries.current.delete(currentMediaKey);` before dispatching fatal `mediaError` so a manual Retry gets a fresh bounded automatic element-retry budget.

**Test added:** `Frontend/features/stories/__tests__/viewer.test.tsx` — "gives manual retry a fresh element retry budget after repeated element errors" (lines 361-412). Verifies: two element errors → fatal retryable error → click Retry → fresh resolve succeeds → second element error triggers fresh retry.

### 2. Feed integration tests and backend ordering fix

**File:** `backend/src/modules/stories/data/postgres-story.repository.ts:103`

Changed story ordering within feed groups from `asc(stories.createdAt)` to `desc(stories.createdAt)` so playback order is newest first (matches spec "ordered for playback").

**File:** `backend/tests/integration/stories/stories.test.ts` — added 4 tests:
- `requires authentication for /api/stories/feed` (401)
- `excludes expired stories from feed groups`
- `groups multiple stories per owner in playback order (newest first)`
- `returns owner displayName and avatarUrl shape in feed groups`

## Verification Evidence

### Frontend
```bash
# Focused viewer test RED→GREEN
pnpm -C Frontend test --runInBand --silent features/stories/__tests__/viewer.test.tsx
# PASS 18/18 tests

# Full frontend suite
pnpm -C Frontend test --runInBand --silent
# 116/116 suites, 611/611 tests PASS

# Static gates
pnpm -C Frontend run typecheck:full  # PASS
pnpm -C Frontend run lint:full       # PASS
pnpm -C Frontend run format:check    # PASS
```

### Backend
```bash
# Focused stories integration tests
cd /home/ahmed/Desktop/tutorial/Telegram-Clone/backend && pnpm test --run tests/integration/stories/stories.test.ts
# 17/17 tests PASS (was 13, now +4 new)
```

### Documentation
- Updated `task-9-report.md` with "Final review clarification" section documenting Cypress coverage seam honestly.
- Updated `progress.md` with fix wave completion.

## Commits Created

- `e1c029c` — `fix(stories): give viewer manual retry a fresh element retry budget`
- `a3b1f7e` — `fix(stories): order feed stories newest-first for playback; add feed integration tests`

## Residual Concerns

- Backend full suite has pre-existing failures in unrelated modules (notifications, media-messages) — not introduced by this work and outside stories scope.
- Parked minors from ledger remain deferred (viewer `setTimeout` clamp, hardcoded Cypress auth user, static "Disappears in 24 hours" copy, etc.) — all triaged acceptable to defer.
- Cypress spec still stubs server-action Flight envelope; backend HTTP handlers are covered by integration tests instead.

## Files Changed (exact paths)

1. `Frontend/features/stories/client/use-story-viewer.ts`
2. `Frontend/features/stories/__tests__/viewer.test.tsx`
3. `backend/src/modules/stories/data/postgres-story.repository.ts`
4. `backend/tests/integration/stories/stories.test.ts`
5. `.superpowers/sdd/2026-11-30-stories-backend-integration/task-9-report.md`
6. `.superpowers/sdd/2026-11-30-stories-backend-integration/progress.md`
7. `.superpowers/sdd/2026-11-30-stories-backend-integration/final-review-fix-report.md` (this file)

All changes staged by exact path. No unrelated dirty files touched.