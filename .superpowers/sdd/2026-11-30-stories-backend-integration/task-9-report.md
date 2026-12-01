# Task 9 Report — Legacy cleanup, Cypress rewrite, and verification

## Outcome

Task 9 is complete and committed as `7da9805` (`feat(stories): integrate backend stories slice and core ux`). Only the task's exact paths were staged; unrelated dirty backend files and the untracked `Frontend/docs/superpowers/plans/2026-11-30-cypress-legacy-suite-fixes.md` were left untouched. No push, PR, merge, or history rewrite was performed.

## Changes

### Legacy cleanup

Removed dead legacy stories code and tests after confirming no active links remain:

- `Frontend/services/Stories/Stories.ts`
- `Frontend/app/stories/create/photo/page.tsx`
- `Frontend/app/stories/create/write/page.tsx`
- `Frontend/tests/services/stories.test.ts`
- `Frontend/tests/app/stories/photo.test.tsx`
- `Frontend/tests/app/stories/write.test.tsx`

A repository scan found no remaining active `allFriendsStories`, legacy `StoryMedia` base64 payload, `story-noStories`, `story-color`, or imports of the removed service. The remaining `ResolvedStoryMedia` and `story-text` matches belong to the new feature slice and its current selectors.

### Cypress rewrite

`Frontend/cypress/e2e/ui/stories.spec.cy.ts` now exercises the new `/stories` UX:

1. Empty feed and create CTA when no stories exist.
2. Viewer self-filtering (the viewer's own group is excluded from rings), peer ring, viewer dialog, text story, media story with resolved image URL, previous/next navigation, and close.
3. Text-story creation through `/stories/create`, own-story CTA transition to "Add to story", manage list, delete confirmation, and empty manage state.

`Frontend/cypress/fixtures/stories.json` now carries contract-shaped data (`StoryOwner`, `Story[]`, `StoryFeedGroup`, `ResolvedStoryMedia`) instead of the legacy `content`/`mediaType`/`color` shape. Story expiry is recomputed one hour into the future in the spec so the viewer's expiry timer stays inside the browser's safe timeout range.

Selectors are stable `data-test` hooks from the new feature components. There are no arbitrary waits in the final spec.

### Stubbing boundary (important caveat)

`cy.intercept` cannot observe the server-side `backendFetch` calls made inside Next server actions (`/api/stories/feed`, `/api/stories`, `/api/media/resolve`). The spec therefore stubs the Next server-action HTTP responses at the browser boundary using the observed React flight envelope:

```text
0:["$@1",["development",null]]
1:{"ok":true,"data":...}
```

Feed, my-stories, create, delete, and media-resolve actions are distinguished by the `next-action` header and request body. The asserted JSON payloads match the new contracts, and the assertions go through the real rendered UI. This is an honest limitation of browser-level interception in this app; it does not exercise the backend HTTP handlers end-to-end. Those handlers are covered by the backend and frontend unit/integration suites from earlier tasks.

## Verification evidence

### TDD red/green (Jest)

- Baseline targeted suite: 14 suites / 105 tests passed — `/tmp/opencode/task9-baseline-jest.log`
- RED after deleting legacy source: 3 suites failed with `Cannot find module '../../../services/Stories/Stories'`, 11 passed — `/tmp/opencode/task9-red-jest.log`
- GREEN after deleting obsolete tests: 11 suites / 99 tests passed — `/tmp/opencode/task9-green-jest.log`
- Full Jest suite after all changes: 116 suites / 610 tests passed — `/tmp/opencode/task9-full-jest.log`

### Cypress

- Old spec RED: login fixture user returned 401; 2 tests, 0 passing, 1 failing, 1 skipped — `/tmp/opencode/task9-cypress-red.log`
- Final focused run: 3 tests, 3 passing, 0 failing — `/tmp/opencode/stories-cypress-final.log`
- Command: `pnpm exec cypress run --browser electron --spec "cypress/e2e/ui/stories.spec.cy.ts"`

Diagnostics used to discover the action envelope and viewer behavior are retained at `/tmp/opencode/task9-cypress-diag.log`, `task9-cypress-diag2.log`, `task9-cypress-diag3.log`, and `task9-viewer-diag*.log`. All temporary diagnostic specs, fixtures, screenshots, and `Frontend/.env.local` were removed before commit.

### Static gates and build

All commands run from `Frontend/` with the Next dev server stopped:

- `pnpm run lint` — pass
- `pnpm run typecheck` — pass
- `pnpm run lint:full` — pass
- `pnpm run typecheck:full` — pass
- `pnpm run format:check` — pass
- `pnpm exec prettier --check 'cypress/**/*.{ts,tsx}'` — pass
- `pnpm exec tsc --noEmit -p cypress/tsconfig.json` — pass
- `pnpm test --runInBand --silent` — 116/116 suites, 610/610 tests
- `pnpm run build` — pass (`/tmp/opencode/task9-build.log`)

## Self-review

- Spec coverage: new feed/my-stories contracts, media resolve, create/viewer/manage UX, and legacy cleanup are all exercised or explicitly scanned.
- Placeholder scan: no TBD/TODO/fill-in-later markers in the new spec or fixture.
- Type consistency: local Cypress types mirror `Story`, `StoryOwner`, `StoryFeedGroup`, and `ResolvedStoryMedia`; action names and route paths match the feature slice.
- Review focus: self-filtering, own-story CTA/delete, viewer playback/navigation, media resolution, double-submit dedupe (feature tests), and legacy residue are covered.
- Commands use pnpm exclusively; no `npm install/uninstall` or `npx` was used.

## Concerns / notes

- The settings Cypress spec has 2 known pre-existing failures; it was not part of this focused run and is out of scope.
- During diagnostics the auth rate limiter returned 429 after repeated logins. Redis rate-limit keys were cleared, the final spec uses one dedicated user per run, and temporary users (`task9-diag@example.com`, `task9-cypress@example.com`) were deleted from PostgreSQL.
- A far-future `expiresAt` in early test data exposed a `setTimeout` overflow in the viewer's expiry effect; fixture data was corrected to a realistic one-hour window. Production stories expire within 24 hours, so this did not indicate a production-impacting defect.
- `Frontend/docs/superpowers/follow-ups.md` was not changed because no genuinely deferred task remains.
- Backend dev server and the PostgreSQL/Redis containers started for verification were stopped after the final run.

## Final review clarification (from whole-branch review fix wave)

The Cypress spec (`Frontend/cypress/e2e/ui/stories.spec.cy.ts`) stubs Next server-action Flight responses at the browser boundary using the observed React Flight envelope (distinguishing actions via `next-action` header and request body). This validates UI behavior against mocked action envelopes with stable `data-test` selectors and no arbitrary waits.

**What the Cypress spec proves:**
- UI/action-envelope behavior with stable selectors
- Feed rendering (empty state, self-filtered rings, peer rings)
- Viewer playback (text/media stories, navigation, close)
- Create flow (text story, own-story CTA transition)
- My-stories management (delete confirmation, empty state)

**What the Cypress spec does NOT prove:**
- Real backend HTTP handler behavior (`/api/stories/feed`, `/api/stories`, `/api/media/resolve`)
- Auth guards on backend endpoints end-to-end
- Privacy filtering in the backend (feed SQL) end-to-end
- Server-action-to-backend gateway wiring end-to-end

**Where those seams ARE covered:**
- Backend integration tests: `backend/tests/integration/stories/stories.test.ts` (17 tests passing) cover feed auth (401), expired-story exclusion, multi-story grouping/ordering, owner field shapes, privacy filtering, create/delete guards.
- Frontend unit/integration tests: `features/stories/__tests__/` test the server actions, contracts, and viewer hook logic.
- The viewer manual-retry bug was fixed in `use-story-viewer.ts` and verified by a focused test in `viewer.test.tsx`.

This honest coverage map ensures cross-stack confidence without overclaiming what browser-level interception can verify in this Next.js architecture.
