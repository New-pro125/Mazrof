# Stories Backend Integration & Feature-Slice Refactor Design

**Date:** 2026-11-30  
**Status:** Draft for user review (brainstorming approved in chat; spec not yet implementation-planned)  
**Scope:** Frontend + Backend (cross-stack)  
**Primary area:** `Frontend/features/stories/` (new), `Frontend/app/stories/*`, `backend/src/modules/stories/*`, small additive media resolve support if required

## 1. Context

Stories currently exist as a legacy frontend flow:

- `Frontend/services/Stories/Stories.ts` uses browser `apiHandler` against `${publicConfig.apiBaseUrl}/api/stories` with old assumptions and commented mock payloads.
- UI routes (`/stories`, `/stories/create`, `/stories/create/photo`, `/stories/create/write`, `/stories/view`) expect a legacy shape (`data.allFriendsStories`, `StoryMedia` base64, `mediaType`, `color`) and include client-side base64 media handling.
- Cypress Stories coverage is stubbed to the old flow and does not validate real backend integration.

The backend Stories module already provides a real authenticated contract:

- `POST /api/stories` body `{ caption?: string, mediaKey?: string }` (at least one required)
- `GET /api/stories` - list my active stories
- `GET /api/stories/users/:userId` - list a user's active stories for viewer (privacy-filtered)
- `DELETE /api/stories/:id` - delete own story
- `StoryRecord { id, userId, caption, mediaKey, expiresAt, createdAt }`

The backend Media module already supports upload/finalize/download/delete and object-key-based access internally (`signDownloadByKey` exists in service). Story `mediaKey` is an opaque object key.

## 2. Intent and success criteria

### Intent

Fully integrate Stories with the backend and refactor the frontend into a proper feature slice, while expanding Stories to a Core UX similar to Telegram/WhatsApp.

### Success criteria

- Stories frontend uses a real `features/stories/` slice with clear domain/contract/server/actions/ui boundaries and server-action/bearer-token integration.
- Legacy browser-fetch Stories service and old response shape assumptions are removed.
- Backend exposes an additive Stories feed endpoint for viewable users under current privacy rules.
- UI supports Core Stories UX: feed/rings, full-screen viewer with progress/tap navigation, create flow, and my-stories management (view/delete).
- Image/video + text stories work through existing media module; no new media pipeline is built.
- No replies, viewer lists, reactions, analytics, or contacts-graph-based feed in this slice.
- Fresh tests and Cypress runtime evidence cover the new flow.

## 3. Agreed scope decisions

| Decision | Choice |
|---|---|
| Approach | **A**: additive feed + clean feature slice, client-resolved media through server actions |
| Feed source | All viewable users under current privacy rules (`everyone` + self); no contacts/friends graph |
| UI fidelity | Core UX: rings/list, viewer with progress/tap nav, create flow, my-stories management; no replies/viewers/reactions/analytics |
| Media | Image/video + text via existing media module |
| Privacy model | Reuse existing `storiesVisibility` (`everyone`/`nobody`) and `UserPrivacyReader` semantics |
| Existing endpoints | Keep existing stories endpoints/contracts additive-compatible |

## 4. Backend design

### 4.1 Additive feed endpoint

Add `GET /api/stories/feed` in Stories module.

- **Auth**: authenticated; use the same guard pattern as existing stories read routes (`requireAuth`), and include `requireVerifiedEmail` only if the final route contract requires it for consistency with other stories routes - the implementation plan must confirm and test the chosen guard.
- **Behavior**: return active, non-expired stories from owners the viewer can view (`owner == viewer` or owner `storiesVisibility == everyone`). No contacts graph.
- **Ordering**: owners ordered by most recent active story activity (descending). Stories within owner ordered chronologically ascending for viewer playback; my-stories management may display newest-first.
- **Privacy**: enforce same visibility rules as `canViewStories`; do not leak hidden owners.

### 4.2 Feed response contract

Use standard `ApiResponse.list` envelope. Proposed data item:

```ts
type StoryFeedOwnerDto = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

type StoryRecordDto = {
  id: string;
  userId: string;
  caption: string | null;
  mediaKey: string | null;
  expiresAt: string; // ISO
  createdAt: string; // ISO
};

type StoryFeedGroupDto = {
  owner: StoryFeedOwnerDto;
  stories: StoryRecordDto[];
};
```

`hasUnseen` is omitted in v1 (no read tracking in scope). Any client-side "seen in session" treatment is UI-only and must not imply backend read receipts.

### 4.3 Backend layering changes

- **Repository port**: add feed query method, e.g. `listActiveFeedForViewer(viewerId: string): Promise<StoryFeedGroup[]>` or equivalent DTO-specific read model. Prefer explicit read model over overloading `StoryRecord` if owner profile fields are included.
- **Postgres repository**: implement with explicit joins/selections to users/profile data needed for owner display; filter expired stories (`expiresAt > now`) and privacy-visible owners. Avoid N+1.
- **Service**: add `listFeed(viewerId)` delegating to repository/read model. Keep create/listMine/listForViewer/remove behavior unchanged.
- **Controller/router/OpenAPI**: add `feed` contract, controller method, route. Update OpenAPI/docs/tests.

### 4.4 Media resolution support

Stories store `mediaKey` (object key). The Media module currently exposes download by media ID, while service supports `signDownloadByKey`. The implementation plan must choose one additive, secure resolution path:

- **Preferred**: additive media endpoint to resolve a ready object key for an authorized viewer, e.g. `GET /api/media/by-object-key?key=...` or `POST /api/media/resolve` with body `{ objectKey }`, returning download URL, contentType, sizeBytes, expiresAt, status/mediaId as available. Must enforce auth, verified-email, ownership/access rules consistent with media policy.
- **Alternative**: stories feed/view DTO enrichment with pre-resolved URLs. Not preferred (couples modules, signed URL expiry complexity) unless plan review finds it necessary.

The chosen path must be documented in spec/plan and covered by tests.

## 5. Frontend design

### 5.1 Feature slice structure

Create `Frontend/features/stories/`:

```text
features/stories/
  actions/        # "use server" actions returning ActionResult<T>
  contract/       # Zod DTO schemas + boundary parsing
  domain/         # Story, StoryFeedGroup, StoryOwner, view models
  server/         # gateway.ts + commands.ts (server-only)
  ui/             # containers/components/hooks for feed/viewer/create/manage
  index.ts        # explicit public exports
```

Pattern aligns with existing settings feature conventions and frontend-architecture rules.

### 5.2 Actions/server flow

- All actions use `requireSession()` and `getAccessToken()`; missing token returns `UNAUTHORIZED`.
- Inputs validated with Zod before calling commands.
- Errors mapped through `toActionError`.
- No browser `apiHandler` for protected stories operations.

Planned actions:

- `listStoryFeedAction()`
- `listMyStoriesAction()`
- `createStoryAction(input)` - text/caption and/or mediaKey flow
- `deleteStoryAction({ id })`
- `resolveStoryMediaAction({ objectKey })` or equivalent if needed by viewer
- media upload helper actions only if consistent with existing repo patterns; otherwise reuse existing media client/server patterns inside stories feature.

### 5.3 Data flow

- **Text story**: validate caption -> create story action -> `POST /api/stories { caption }`.
- **Image/video story**: select/capture file -> validate type/size -> upload through media module (init upload, PUT to signed URL, finalize) -> obtain `objectKey` -> create story `{ caption?, mediaKey: objectKey }`.
- **Feed/view**: fetch feed via server action -> render rings/groups -> open viewer -> resolve mediaKey to downloadable URL/contentType on demand/prefetch -> render image/video/caption.
- **Delete**: confirm -> delete action -> refresh/optimistic update with rollback on failure.

### 5.4 UI/UX (Core UX)

Routes (rework existing stories routes; preserve navigability):

- `/stories` - feed surface with story rings/list, own story entry, empty state/create CTA.
- `/stories/view` or `/stories/[ownerId]` - full-screen viewer with deep-linkable owner/story selection.
- `/stories/create` - unified create flow (text/image/video/camera capture), replacing split create/photo/write pages.

Viewer behavior:

- Progress bars per story item.
- Tap/click left-right or controls for prev/next.
- Auto-advance for images (timer) and video completion/duration.
- Owner header, timestamp/expiry hint, caption overlay.
- Keyboard accessible; Escape/back closes; reduced motion respected.

Create behavior:

- Support text-only, image, video.
- Caption optional when media present if backend contract allows; at least one of caption/mediaKey required.
- No backend color/mediaType/base64 legacy fields.
- Clear upload/progress/error state; prevent double submit.

My stories management:

- View own active stories.
- Delete own story with confirmation and error recovery.

### 5.5 Visual direction

Apply `frontend-design` skill during implementation: distinctive, intentional, subject-grounded UI for ephemeral social stories in this app. Avoid generic template chrome, default SaaS cards, and unmotivated decoration. One memorable visual motif in feed/viewer; restrained surroundings; meaningful motion only.

## 6. Error handling, loading, and empty states

- **Loading**: skeletons/placeholders for feed/rings; viewer media loading state; upload progress.
- **Empty**: no viewable stories, no own stories, create CTA.
- **Errors**: action errors surfaced clearly; retry for feed; viewer media fallback/skip; delete rollback; expired/deleted story removed from sequence.
- **Validation**: client-side file type/size checks before upload; server-side schema validation in actions; backend remains authoritative.
- **Auth**: UNAUTHORIZED mapped to existing app behavior; no token leakage.

## 7. Testing and verification

### 7.1 TDD / test coverage

- **Backend**: feed repo/service/controller tests for privacy visibility, expiry filtering, ordering, self-inclusion, empty feed, and contract shape. Add tests for any new media resolve endpoint.
- **Frontend contract/domain**: Zod DTO parsing/mapping tests, ActionResult mapping.
- **Frontend actions/server**: mocked gateway/session/token tests for list/create/delete/resolve flows.
- **Frontend UI**: component tests for feed states, viewer navigation/progress, create flow validation/submission, delete flow, accessibility-critical controls.
- **Cypress**: rewrite stories e2e for new UX/contracts; deterministic stubs; no real OAuth/provider credentials. Verify create/view/delete and key navigation.

### 7.2 Required verification before completion

During implementation: targeted tests first (TDD). Before claiming done, run fresh evidence for relevant gates:

- `pnpm run lint`
- `pnpm run typecheck`
- `pnpm run lint:full`
- `pnpm run typecheck:full`
- `pnpm run format:check`
- `pnpm exec prettier --check 'cypress/**/*.{ts,tsx}'` (if Cypress touched)
- `pnpm exec tsc --noEmit -p cypress/tsconfig.json` (if Cypress touched)
- `pnpm test --runInBand --silent`
- `pnpm run build` (do not run while Next dev server is live; restart dev cleanly before Cypress if needed)
- Stories Cypress runtime verification; full suite status reported honestly.

## 8. Migration and cleanup

- Remove `Frontend/services/Stories/Stories.ts` legacy browser-fetch implementation.
- Replace old app route pages with feature-slice UI.
- Update/remove old tests tied to legacy shape; add new tests.
- Rewrite `Frontend/cypress/e2e/ui/stories.spec.cy.ts` and fixtures for new UX.
- Keep selectors stable with `data-test` attributes.
- Remove dead legacy mock assumptions from Stories UI.

## 9. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Feed query N+1 / poor performance | Explicit joined query/read model, tests, indexed columns already present (`userId,createdAt`, `expiresAt`) |
| Media key cannot be resolved by existing public endpoint | Add small additive media resolve endpoint with auth/access checks; test it |
| Signed URL expiry during viewer session | Resolve on open/prefetch and re-resolve on expiry/error; keep TTL-aware handling |
| Large cross-stack scope creep | Keep v1 to Core UX; defer replies/viewers/reactions/analytics/contacts graph |
| UI redesign breaks existing selectors/tests | Plan selector strategy; update Cypress and component tests in same slice |
| Legacy routes/tests depend on old shapes | Migrate routes and tests together; delete dead code only after replacement is covered |

## 10. Out of scope

- Story replies, reactions, viewer lists, seen receipts, analytics.
- Contacts/friends graph and contacts-only privacy/feed filtering.
- New media pipeline/storage provider work beyond using existing media module.
- Story editing.
- Push notifications for new stories.
- Real external OAuth/provider flows in Cypress.

## 11. Approved brainstorming decisions

- User selected **Stories** as the target slice.
- User selected **Align to backend** initially, then clarified expanded scope: **add backend feed** and make UI **similar to Telegram/WhatsApp**.
- User selected **Core UX** fidelity.
- User selected **All viewable users** feed source.
- User selected **Image/video + text** media scope.
- User approved Approach **A** and approved design Sections 1-4 in chat.
