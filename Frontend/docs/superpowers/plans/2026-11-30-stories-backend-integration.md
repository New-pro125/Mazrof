# Stories Backend Integration & Feature-Slice Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the legacy Stories frontend with a backend-integrated `features/stories/` slice and add an additive backend Stories feed, delivering Core UX (rings/feed, full-screen viewer, create, my-stories management) with image/video/text support via the existing media module.

**Architecture:** Add an additive backend `GET /api/stories/feed` read model that returns privacy-filtered active story groups with owner display info, and add a small additive media resolve endpoint for object-key story media. On the frontend, build a `features/stories/` slice (contract/domain/server/actions/ui) using server actions with `requireSession/getAccessToken`, migrate `/stories` routes to the new UX, and remove the legacy `services/Stories/Stories.ts` browser-fetch flow.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript, Zod, Jest/RTL, Cypress, pnpm; backend Node/Express/Inversify/Drizzle/Postgres, Vitest, Supertest, existing Media module.

**Spec:** `Frontend/docs/superpowers/specs/2026-11-30-stories-backend-integration-design.md`

## Global Constraints

- Frontend is **pnpm-only**: use `pnpm install/add/remove/run/test/exec`; never `npm install/uninstall` or `npx`.
- Work inline on local `main` unless the user explicitly asks for a worktree; no push, PR, merge, or history rewrite.
- Stage exact file paths only; never `git add -A`, `git add .`, or bare directory staging.
- TDD for behavior changes: write failing test, run red, minimal implementation, run green, refactor only if needed.
- Runtime Cypress verification requires real Cypress runs; static gates alone are insufficient for e2e behavior.
- Do not run `pnpm run build` while Next dev server is live; if build runs, restart dev from a clean `.next` before Cypress.
- Backend stories/feed changes must remain additive to existing `POST/GET/DELETE /api/stories` and `GET /api/stories/users/:userId` contracts.
- No contacts/friends graph, no replies/viewers/reactions/analytics/read receipts, no new media pipeline.
- No real OAuth/provider credentials in Cypress; stub external/backend boundaries deterministically.
- Preserve auth semantics: server actions use `requireSession()` + `getAccessToken()` and return `ActionResult<T>`.

## Review Focus

- **Feed privacy leak** - a `nobody` owner's active stories must never appear in feed or user-story responses for another viewer; only self may see own stories. (Pinned to Task 1.)
- **Expired story during viewer/playback** - expired or deleted stories must be removed from the viewer sequence gracefully, closing if none remain, not crashing. (Pinned to Task 7.)
- **Media resolve failure/unauthorized key** - missing, not-ready, or unresolvable `mediaKey` must produce a clear error/fallback; viewer must not render broken media or leak raw errors. (Pinned to Task 2 and Task 7.)
- **Create double-submit / partial upload** - repeated submit or upload/finalize/create failure must not create duplicate stories or leave the UI in a stuck submitting state. (Pinned to Task 5 and Task 8.)
- **Legacy route/contract residue** - old `allFriendsStories`/base64/color/mediaType assumptions must not survive in routes, tests, or Cypress; new selectors/contracts must be used consistently. (Pinned to Task 9.)

---

## File Structure

### Backend (create/modify)

- Modify: `backend/src/modules/stories/logic/ports/story.repository.ts` - add feed read-model port.
- Modify: `backend/src/modules/stories/data/postgres-story.repository.ts` - add joined feed query.
- Modify: `backend/src/modules/stories/logic/story.service.ts` - add `listFeed`.
- Modify: `backend/src/modules/stories/web/story.controller.ts` - add feed handler.
- Modify: `backend/src/modules/stories/web/routes/story.router.ts` - register `GET /feed`.
- Modify: `backend/src/modules/stories/web/dto/story.schemas.ts` / `story.openapi.ts` - feed DTO/schema/openapi.
- Modify/Create: `backend/src/modules/stories/logic/entities/*` or read model type for feed group.
- Modify: `backend/tests/integration/stories/stories.test.ts` - feed/privacy/expiry/ordering coverage.
- Modify: `backend/src/modules/media/web/media.controller.ts` - additive resolve-by-object-key endpoint.
- Modify: `backend/src/modules/media/web/routes/media.router.ts` - register resolve route.
- Modify: `backend/src/modules/media/web/dto/media.schemas.ts` / `media.openapi.ts` - resolve contract.
- Modify/Create: `backend/tests/integration/media/media.test.ts` or existing media test file - resolve endpoint coverage.

### Frontend (create/modify/remove)

- Create: `Frontend/features/stories/domain/stories.ts`
- Create: `Frontend/features/stories/contract/dto.ts`
- Create: `Frontend/features/stories/contract/inputs.ts`
- Create: `Frontend/features/stories/server/gateway.ts`
- Create: `Frontend/features/stories/server/commands.ts`
- Create: `Frontend/features/stories/actions/feed.ts`
- Create: `Frontend/features/stories/actions/create.ts`
- Create: `Frontend/features/stories/actions/delete.ts`
- Create: `Frontend/features/stories/actions/media.ts`
- Create: `Frontend/features/stories/ui/components/*`
- Create: `Frontend/features/stories/ui/containers/*`
- Create: `Frontend/features/stories/ui/hooks/*`
- Create: `Frontend/features/stories/index.ts`
- Modify: `Frontend/app/stories/page.tsx`
- Modify: `Frontend/app/stories/view/page.tsx`
- Modify: `Frontend/app/stories/create/page.tsx`
- Modify/Remove: `Frontend/app/stories/create/photo/page.tsx`, `Frontend/app/stories/create/write/page.tsx` (consolidate per design)
- Remove: `Frontend/services/Stories/Stories.ts`
- Modify: `Frontend/tests/services/stories.test.ts` (replace or remove if obsolete)
- Modify/Create: `Frontend/tests/app/stories/*.test.tsx`, `Frontend/features/stories/__tests__/*`
- Modify: `Frontend/cypress/e2e/ui/stories.spec.cy.ts`
- Modify: `Frontend/cypress/fixtures/stories.json` as needed

## Task 1: Backend Stories feed read model and endpoint

**Files:**
- Modify: `backend/src/modules/stories/logic/ports/story.repository.ts`
- Modify: `backend/src/modules/stories/data/postgres-story.repository.ts`
- Modify: `backend/src/modules/stories/data/story.mapper.ts`
- Modify: `backend/src/modules/stories/logic/story.service.ts`
- Modify: `backend/src/modules/stories/web/story.controller.ts`
- Modify: `backend/src/modules/stories/web/routes/story.router.ts`
- Modify: `backend/src/modules/stories/web/dto/story.schemas.ts`
- Modify: `backend/src/modules/stories/web/dto/story.openapi.ts`
- Create: `backend/src/modules/stories/logic/entities/story-feed-group.ts`
- Test: `backend/tests/integration/stories/stories.test.ts`

**Interfaces:**
- Consumes: existing `stories` table, `users`/profile display fields, `UserPrivacyReader` visibility semantics, `ApiResponse.list`.
- Produces: `GET /api/stories/feed` returning `ApiSuccessResponse<StoryFeedGroupDto[]>` where each group has `owner {id,username,displayName,avatarUrl}` and `stories: StoryRecord[]`; `StoryService.listFeed(viewerId)`.

- [ ] **Step 1: Write failing integration tests for feed**

Add to `backend/tests/integration/stories/stories.test.ts`:

```ts
interface StoryFeedGroupResponse {
  owner: {
    id: string;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
  };
  stories: StoryResponse[];
}

it('returns feed groups for self and everyone-visible owners, newest owner activity first', async () => {
  const viewer = await auth.createUser({
    email: 'feed-viewer@example.com',
    emailVerifiedAt: new Date(),
  });
  const ownerA = await auth.createUser({
    email: 'feed-a@example.com',
    emailVerifiedAt: new Date(),
  });
  const ownerB = await auth.createUser({
    email: 'feed-b@example.com',
    emailVerifiedAt: new Date(),
  });
  const viewerTokens = await auth.mintTokens(viewer);
  const ownerATokens = await auth.mintTokens(ownerA);
  const ownerBTokens = await auth.mintTokens(ownerB);

  await app.request
    .post('/api/stories')
    .set(auth.bearerHeader(ownerATokens.accessToken))
    .send({ caption: 'A old' });
  await app.request
    .post('/api/stories')
    .set(auth.bearerHeader(ownerBTokens.accessToken))
    .send({ caption: 'B new' });
  await app.request
    .post('/api/stories')
    .set(auth.bearerHeader(viewerTokens.accessToken))
    .send({ caption: 'Mine' });

  const feed = expectSuccess<StoryFeedGroupResponse[]>(
    await app.request.get('/api/stories/feed').set(auth.bearerHeader(viewerTokens.accessToken)),
    200,
  );

  expect(feed.map((group) => group.owner.id)).toEqual([viewer.id, ownerB.id, ownerA.id]);
  expect(feed[0]?.stories[0]?.caption).toBe('Mine');
});

it('omits nobody-visibility owners from feed but keeps self visible', async () => {
  const viewer = await auth.createUser({
    email: 'feed-private-viewer@example.com',
    emailVerifiedAt: new Date(),
  });
  const owner = await auth.createUser({
    email: 'feed-private-owner@example.com',
    emailVerifiedAt: new Date(),
  });
  const viewerTokens = await auth.mintTokens(viewer);
  const ownerTokens = await auth.mintTokens(owner);

  await app.request
    .patch('/api/auth/me/privacy')
    .set(auth.bearerHeader(ownerTokens.accessToken))
    .send({ storiesVisibility: 'nobody' });
  await app.request
    .post('/api/stories')
    .set(auth.bearerHeader(ownerTokens.accessToken))
    .send({ caption: 'Hidden' });
  await app.request
    .post('/api/stories')
    .set(auth.bearerHeader(viewerTokens.accessToken))
    .send({ caption: 'Visible mine' });

  const feed = expectSuccess<StoryFeedGroupResponse[]>(
    await app.request.get('/api/stories/feed').set(auth.bearerHeader(viewerTokens.accessToken)),
    200,
  );

  expect(feed).toHaveLength(1);
  expect(feed[0]?.owner.id).toBe(viewer.id);
  expect(feed[0]?.stories[0]?.caption).toBe('Visible mine');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm -C backend test -- tests/integration/stories/stories.test.ts`
Expected: FAIL because `/api/stories/feed` is missing (404 or route not found).

- [ ] **Step 3: Add feed domain read model and repository port**

Create `backend/src/modules/stories/logic/entities/story-feed-group.ts`:

```ts
import type { StoryRecord } from '@/modules/stories/logic/entities/story-record.js';

export interface StoryFeedOwner {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
}

export interface StoryFeedGroup {
  owner: StoryFeedOwner;
  stories: StoryRecord[];
}
```

Modify `backend/src/modules/stories/logic/ports/story.repository.ts`:

```ts
import type { StoryFeedGroup } from '@/modules/stories/logic/entities/story-feed-group.js';
import type { StoryRecord } from '@/modules/stories/logic/entities/story-record.js';

export interface CreateStoryInput {
  caption: string | null;
  mediaKey: string | null;
}

export interface StoryRepository {
  create(userId: string, input: CreateStoryInput, expiresAt: Date): Promise<StoryRecord>;
  listActiveByUser(userId: string): Promise<StoryRecord[]>;
  listActiveFeedForViewer(viewerId: string): Promise<StoryFeedGroup[]>;
  deleteOwned(id: string, userId: string): Promise<boolean>;
}
```

- [ ] **Step 4: Implement Postgres feed query**

Modify `backend/src/modules/stories/data/postgres-story.repository.ts` to join `stories`, `users`, and `userPrivacySettings` (or the equivalent schema objects used in this codebase) and return grouped active feed items visible to viewer. Use explicit selects, filter `expiresAt > now()`, include owner when `owner.id == viewerId` or `storiesVisibility == 'everyone'`, order owners by latest story `createdAt desc`, and stories by `createdAt asc, id asc` for playback. Map rows into `StoryFeedGroup[]` without N+1.

- [ ] **Step 5: Add service/controller/router/openapi**

Modify `backend/src/modules/stories/logic/story.service.ts`:

```ts
listFeed(viewerId: string): Promise<StoryFeedGroup[]> {
  return this.stories.listActiveFeedForViewer(viewerId);
}
```

Modify `backend/src/modules/stories/web/story.controller.ts` to add:

```ts
listFeed: RequestHandler = async (req, res) => {
  const user = this.requireUser(req);
  const feed = await this.stories.listFeed(user.id);
  this.response.list(res, feed);
};
```

Register route in `backend/src/modules/stories/web/routes/story.router.ts` before `/:id` delete ambiguity is irrelevant (`/feed` is explicit):

```ts
routes.get('/feed', storyContracts.listFeed, this.requireAuth.handle, (req, res, next) => {
  return req.container
    .get<StoryController>(STORIES_TYPES.StoryController)
    .listFeed(req, res, next);
});
```

Add DTO/OpenAPI contract in `story.schemas.ts`/`story.openapi.ts` for feed response.

- [ ] **Step 6: Run backend stories tests**

Run: `pnpm -C backend test -- tests/integration/stories/stories.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add backend/src/modules/stories/data/postgres-story.repository.ts backend/src/modules/stories/data/story.mapper.ts backend/src/modules/stories/logic/entities/story-feed-group.ts backend/src/modules/stories/logic/ports/story.repository.ts backend/src/modules/stories/logic/story.service.ts backend/src/modules/stories/web/dto/story.openapi.ts backend/src/modules/stories/web/dto/story.schemas.ts backend/src/modules/stories/web/routes/story.router.ts backend/src/modules/stories/web/story.controller.ts backend/tests/integration/stories/stories.test.ts
git commit -m "feat(stories): add additive stories feed endpoint"
```

## Task 2: Backend media resolve-by-object-key endpoint

**Files:**
- Modify: `backend/src/modules/media/web/media.controller.ts`
- Modify: `backend/src/modules/media/web/routes/media.router.ts`
- Modify: `backend/src/modules/media/web/dto/media.schemas.ts`
- Modify: `backend/src/modules/media/web/dto/media.openapi.ts`
- Test: `backend/tests/integration/media/media.test.ts` (or existing media integration test path used by repo)

**Interfaces:**
- Consumes: `MediaService.signDownloadByKey(objectKey)` (existing), auth/verified guards, `storyMediaKeySchema`-compatible object key string.
- Produces: additive authenticated endpoint, recommended `POST /api/media/resolve` body `{ objectKey: string }`, response `{ mediaId?, objectKey, status, contentType, sizeBytes, downloadUrl, expiresAt }` or minimal secure shape; must be documented and used by frontend story viewer.

- [ ] **Step 1: Write failing media resolve test**

Add integration test covering: authenticated verified user can resolve a ready media object key to a download URL/contentType; missing/not-ready key returns 404/appropriate domain error.

- [ ] **Step 2: Run to verify red**

Run: `pnpm -C backend test -- tests/integration/media/media.test.ts`
Expected: FAIL with missing route/handler.

- [ ] **Step 3: Implement schema/route/controller**

Add request schema:

```ts
export const resolveMediaSchema = z.object({
  objectKey: storyMediaKeySchema.or(z.string().min(1).max(512)),
});
```

Add controller method that validates body, calls a media service method returning key-resolved download info, and returns envelope. If needed, extend media service to return `mediaId/status/sha256` for the resolved record by adding `signDownloadByKeyDetailed` that uses `findReadyByObjectKey` and `presignGet`.

Register route under `/api/media` with same auth/verified/rate-limit guard style as other media routes.

- [ ] **Step 4: Run tests green**

Run: `pnpm -C backend test -- tests/integration/media/media.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/modules/media/web/media.controller.ts backend/src/modules/media/web/routes/media.router.ts backend/src/modules/media/web/dto/media.schemas.ts backend/src/modules/media/web/dto/media.openapi.ts backend/src/modules/media/logic/media.service.ts backend/tests/integration/media/media.test.ts
git commit -m "feat(media): add object-key resolve endpoint for stories"
```

## Task 3: Frontend stories contract/domain/server slice

**Files:**
- Create: `Frontend/features/stories/domain/stories.ts`
- Create: `Frontend/features/stories/contract/dto.ts`
- Create: `Frontend/features/stories/contract/inputs.ts`
- Create: `Frontend/features/stories/server/gateway.ts`
- Create: `Frontend/features/stories/server/commands.ts`
- Create: `Frontend/features/stories/index.ts`
- Test: `Frontend/features/stories/__tests__/contract.test.ts`
- Test: `Frontend/features/stories/__tests__/server.test.ts`

**Interfaces:**
- Consumes: `backendFetch`/`backendFetchEnvelope` from `@/shared/server/http`, `ActionResult`/errors patterns, backend stories/media envelopes.
- Produces: typed domain models `Story`, `StoryOwner`, `StoryFeedGroup`, `ResolvedStoryMedia`; commands `listFeedCommand`, `listMyStoriesCommand`, `createStoryCommand`, `deleteStoryCommand`, `resolveStoryMediaCommand`.

- [ ] **Step 1: Write failing contract/domain tests**

```ts
import { parseStoryFeedDto } from "../contract/dto";

it("parses feed groups with ISO dates and owner fields", () => {
  const feed = parseStoryFeedDto([
    {
      owner: { id: "u1", username: "alice", displayName: "Alice", avatarUrl: null },
      stories: [
        {
          id: "s1",
          userId: "u1",
          caption: "Hello",
          mediaKey: null,
          expiresAt: "2026-12-01T00:00:00.000Z",
          createdAt: "2026-11-30T00:00:00.000Z",
        },
      ],
    },
  ]);
  expect(feed[0].owner.username).toBe("alice");
  expect(feed[0].stories[0].caption).toBe("Hello");
});
```

- [ ] **Step 2: Run red**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/contract.test.ts`
Expected: FAIL module not found.

- [ ] **Step 3: Implement domain + DTO + inputs**

`domain/stories.ts` defines:

```ts
export type StoryOwner = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

export type Story = {
  id: string;
  userId: string;
  caption: string | null;
  mediaKey: string | null;
  expiresAt: string;
  createdAt: string;
};

export type StoryFeedGroup = {
  owner: StoryOwner;
  stories: Story[];
};

export type ResolvedStoryMedia = {
  objectKey: string;
  downloadUrl: string;
  contentType: string;
  expiresAt: string;
};
```

`contract/dto.ts` uses Zod schemas and exported parse helpers. `contract/inputs.ts` validates create/delete/resolve inputs.

- [ ] **Step 4: Implement server gateway/commands**

`server/gateway.ts` uses `backendFetch` with token/no-store for `/api/stories/feed`, `/api/stories`, `/api/stories` POST, `/api/stories/:id` DELETE, and `/api/media/resolve` (or chosen endpoint). `server/commands.ts` maps DTOs to domain.

- [ ] **Step 5: Run green**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/contract.test.ts features/stories/__tests__/server.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/stories/domain/stories.ts Frontend/features/stories/contract/dto.ts Frontend/features/stories/contract/inputs.ts Frontend/features/stories/server/gateway.ts Frontend/features/stories/server/commands.ts Frontend/features/stories/index.ts Frontend/features/stories/__tests__/contract.test.ts Frontend/features/stories/__tests__/server.test.ts
git commit -m "feat(stories): add frontend stories domain and server slice"
```

## Task 4: Frontend stories server actions

**Files:**
- Create: `Frontend/features/stories/actions/feed.ts`
- Create: `Frontend/features/stories/actions/create.ts`
- Create: `Frontend/features/stories/actions/delete.ts`
- Create: `Frontend/features/stories/actions/media.ts`
- Test: `Frontend/features/stories/__tests__/actions.test.ts`

**Interfaces:**
- Consumes: commands from Task 3, `requireSession/getAccessToken`, `toActionError`.
- Produces: `listStoryFeedAction(): Promise<ActionResult<StoryFeedGroup[]>>`, `listMyStoriesAction()`, `createStoryAction(raw)`, `deleteStoryAction(raw)`, `resolveStoryMediaAction(raw)`.

- [ ] **Step 1: Write failing action tests**

Cover unauthorized when token missing, validation failure for bad input, success path delegating to commands.

- [ ] **Step 2: Run red**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/actions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement actions**

Follow settings action pattern:

```ts
"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { createStoryInputSchema } from "../contract/inputs";
import type { Story } from "../domain/stories";
import { createStoryCommand } from "../server/commands";

export async function createStoryAction(raw: unknown): Promise<ActionResult<Story>> {
  const parsed = createStoryInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid story input." } };
  }
  try {
    await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await createStoryCommand(token, parsed.data) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
```

- [ ] **Step 4: Run green**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/actions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/stories/actions/feed.ts Frontend/features/stories/actions/create.ts Frontend/features/stories/actions/delete.ts Frontend/features/stories/actions/media.ts Frontend/features/stories/__tests__/actions.test.ts
git commit -m "feat(stories): add stories server actions"
```

## Task 5: Frontend media upload/create story flow

**Files:**
- Modify: `Frontend/features/stories/actions/create.ts` or create `Frontend/features/stories/actions/upload.ts`
- Modify: `Frontend/features/stories/server/gateway.ts`
- Test: `Frontend/features/stories/__tests__/create-media.test.ts`

**Interfaces:**
- Consumes: media upload pattern from `Frontend/features/settings/actions/avatar.ts` (`backendFetch` upload ticket, `putToExternalUrl`, finalize). Backend media resolve/create story endpoints.
- Produces: `createMediaStoryAction(formDataOrInput)` or `uploadStoryMediaAction(file)` + `createStoryAction`; supports image/video + caption, returns created `Story`.

- [ ] **Step 1: Write failing tests for media story creation**

Test that image/video file creates upload ticket, PUTs bytes, finalizes, then creates story with returned `objectKey`; validation rejects unsupported type/oversize/double submit guard as designed.

- [ ] **Step 2: Run red**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/create-media.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement minimal media upload flow**

Reuse settings avatar pattern:

```ts
const ticket = await backendFetch<{ mediaId: string; objectKey: string; uploadUrl: string; headers: Record<string, string> }>(
  "/api/media/uploads",
  { cache: "no-store", token, method: "POST", body: JSON.stringify({ contentType: file.type, sizeBytes: file.size }) },
);
await putToExternalUrl(ticket.uploadUrl, { headers: { ...ticket.headers, "Content-Type": file.type }, body: await file.arrayBuffer() });
await backendFetchEnvelope<null>(`/api/media/${ticket.mediaId}/finalize`, { cache: "no-store", token, method: "POST" });
return createStoryCommand(token, { caption: caption ?? null, mediaKey: ticket.objectKey });
```

Add explicit file validation and clear errors.

- [ ] **Step 4: Run green**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/create-media.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/stories/actions/create.ts Frontend/features/stories/actions/media.ts Frontend/features/stories/server/gateway.ts Frontend/features/stories/__tests__/create-media.test.ts
git commit -m "feat(stories): support media-backed story creation"
```

## Task 6: Frontend feed UI and route wiring

**Files:**
- Create: `Frontend/features/stories/ui/hooks/use-story-feed.ts`
- Create: `Frontend/features/stories/ui/components/story-ring-list.tsx`
- Create: `Frontend/features/stories/ui/components/my-story-card.tsx`
- Create: `Frontend/features/stories/ui/components/stories-empty-state.tsx`
- Create: `Frontend/features/stories/ui/containers/stories-feed-page.tsx`
- Modify: `Frontend/app/stories/page.tsx`
- Test: `Frontend/features/stories/__tests__/feed-page.test.tsx`

**Interfaces:**
- Consumes: `listStoryFeedAction`, `listMyStoriesAction` or feed containing self; domain `StoryFeedGroup`.
- Produces: `/stories` page rendering Core UX feed/rings, own story entry, loading/error/empty states, navigation to viewer/create.

- [ ] **Step 1: Write failing feed UI tests**

Test loading, empty, error, and populated feed rendering; clicking owner opens viewer route/callback; own story CTA visible.

- [ ] **Step 2: Run red**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/feed-page.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement feed hooks/components/container**

Keep components small and focused; no direct fetch in presentational components. Use `data-test` selectors (`story-create`, `story-view`, `story-feed`, `story-ring`, `story-empty`).

- [ ] **Step 4: Rewire `app/stories/page.tsx`**

Replace legacy button page with container render.

- [ ] **Step 5: Run green**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/feed-page.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/stories/ui/hooks/use-story-feed.ts Frontend/features/stories/ui/components/story-ring-list.tsx Frontend/features/stories/ui/components/my-story-card.tsx Frontend/features/stories/ui/components/stories-empty-state.tsx Frontend/features/stories/ui/containers/stories-feed-page.tsx Frontend/app/stories/page.tsx Frontend/features/stories/__tests__/feed-page.test.tsx
git commit -m "feat(stories): add backend-backed stories feed UI"
```

## Task 7: Frontend story viewer

**Files:**
- Create: `Frontend/features/stories/ui/hooks/use-story-viewer.ts`
- Create: `Frontend/features/stories/ui/components/story-progress.tsx`
- Create: `Frontend/features/stories/ui/components/story-viewer.tsx`
- Create: `Frontend/features/stories/ui/containers/story-viewer-page.tsx`
- Modify: `Frontend/app/stories/view/page.tsx`
- Test: `Frontend/features/stories/__tests__/viewer.test.tsx`

**Interfaces:**
- Consumes: feed/group data or owner story fetch, `resolveStoryMediaAction`, domain Story/FeedGroup.
- Produces: full-screen viewer with progress/tap/next-prev/auto-advance, image/video/caption rendering, error fallback, back navigation.

- [ ] **Step 1: Write failing viewer tests**

Cover next/prev, auto-advance, media resolve error fallback, expired/deleted sequence handling, close/back behavior.

- [ ] **Step 2: Run red**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/viewer.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement viewer hook/components**

`use-story-viewer` manages current owner/story index, progress timer, media resolution cache, keyboard/tap navigation. Keep media rendering in `story-viewer.tsx`; do not couple to feed page internals.

- [ ] **Step 4: Rewire view route**

`app/stories/view/page.tsx` renders `StoryViewerPage` and reads owner/story selection from search params or route param chosen in implementation.

- [ ] **Step 5: Run green**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/viewer.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/stories/ui/hooks/use-story-viewer.ts Frontend/features/stories/ui/components/story-progress.tsx Frontend/features/stories/ui/components/story-viewer.tsx Frontend/features/stories/ui/containers/story-viewer-page.tsx Frontend/app/stories/view/page.tsx Frontend/features/stories/__tests__/viewer.test.tsx
git commit -m "feat(stories): add core stories viewer"
```

## Task 8: Frontend create flow and my-stories management

**Files:**
- Create: `Frontend/features/stories/ui/hooks/use-create-story.ts`
- Create: `Frontend/features/stories/ui/components/create-story-form.tsx`
- Create: `Frontend/features/stories/ui/containers/create-story-page.tsx`
- Create: `Frontend/features/stories/ui/components/my-stories-list.tsx`
- Modify: `Frontend/app/stories/create/page.tsx`
- Modify: `Frontend/app/stories/create/photo/page.tsx`
- Modify: `Frontend/app/stories/create/write/page.tsx`
- Test: `Frontend/features/stories/__tests__/create-page.test.tsx`
- Test: `Frontend/features/stories/__tests__/my-stories.test.tsx`

**Interfaces:**
- Consumes: `createStoryAction`/media upload action, `listMyStoriesAction`, `deleteStoryAction`.
- Produces: unified create flow (text/image/video/capture), my-stories management with delete confirmation and refresh.

- [ ] **Step 1: Write failing tests**

Cover text story submit, image/video upload submit, validation, double-submit prevention, delete confirmation and error rollback.

- [ ] **Step 2: Run red**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/create-page.test.tsx features/stories/__tests__/my-stories.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement create flow**

Consolidate create/photo/write into a single `CreateStoryPage` experience. Keep old routes as thin redirects/wrappers only if needed for compatibility; prefer one canonical create UI.

- [ ] **Step 4: Implement my-stories management**

Add own-stories list/manage UI in feed or dedicated section/modal; must support delete and refresh.

- [ ] **Step 5: Run green**

Run: `pnpm -C Frontend test --runInBand --silent features/stories/__tests__/create-page.test.tsx features/stories/__tests__/my-stories.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/stories/ui/hooks/use-create-story.ts Frontend/features/stories/ui/components/create-story-form.tsx Frontend/features/stories/ui/containers/create-story-page.tsx Frontend/features/stories/ui/components/my-stories-list.tsx Frontend/app/stories/create/page.tsx Frontend/app/stories/create/photo/page.tsx Frontend/app/stories/create/write/page.tsx Frontend/features/stories/__tests__/create-page.test.tsx Frontend/features/stories/__tests__/my-stories.test.tsx
git commit -m "feat(stories): add create flow and my stories management"
```

## Task 9: Legacy cleanup, Cypress rewrite, and verification

**Files:**
- Remove: `Frontend/services/Stories/Stories.ts`
- Modify: `Frontend/tests/services/stories.test.ts`
- Modify: `Frontend/tests/app/stories/create.test.tsx`
- Modify: `Frontend/tests/app/stories/photo.test.tsx`
- Modify: `Frontend/tests/app/stories/storiesmainpage.test.tsx`
- Modify: `Frontend/tests/app/stories/view.test.tsx`
- Modify: `Frontend/tests/app/stories/write.test.tsx`
- Modify: `Frontend/cypress/e2e/ui/stories.spec.cy.ts`
- Modify: `Frontend/cypress/fixtures/stories.json`
- Modify: `Frontend/docs/superpowers/follow-ups.md` (only if truly deferred items remain)

**Interfaces:**
- Consumes: new stories feature/routes/contracts from Tasks 3-8.
- Produces: no legacy stories service/shape residue; updated tests/Cypress; fresh verification evidence.

- [ ] **Step 1: Write/update failing tests for new contracts/routes**

Update app/service tests to new UI and action/contract behavior. Rewrite Cypress spec to stub new backend endpoints (`/api/stories/feed`, `/api/stories`, `/api/media/*` as needed) and assert Core UX flow.

- [ ] **Step 2: Run targeted tests red/green as you migrate**

Run:

```bash
pnpm -C Frontend test --runInBand --silent tests/app/stories
pnpm -C Frontend test --runInBand --silent features/stories
```

Expected: PASS after migration.

- [ ] **Step 3: Remove legacy service and dead imports**

Delete `Frontend/services/Stories/Stories.ts` and update all imports. Confirm no `allFriendsStories`, `StoryMedia`, base64 legacy story payloads remain in active stories flow.

- [ ] **Step 4: Run full static gates and build**

Run from `Frontend/`:

```bash
pnpm run lint
pnpm run typecheck
pnpm run lint:full
pnpm run typecheck:full
pnpm run format:check
pnpm exec prettier --check 'cypress/**/*.{ts,tsx}'
pnpm exec tsc --noEmit -p cypress/tsconfig.json
pnpm test --runInBand --silent
pnpm run build
```

Expected: all exit 0.

- [ ] **Step 5: Run Cypress runtime verification**

With backend/Postgres/Redis/frontend running and clean `.next` dev state:

```bash
pnpm exec cypress run --browser electron --spec "cypress/e2e/ui/stories.spec.cy.ts"
```

If running full suite, record any unrelated pre-existing failures honestly; do not claim green without evidence.

- [ ] **Step 6: Commit**

```bash
git add Frontend/app/stories/page.tsx Frontend/app/stories/view/page.tsx Frontend/app/stories/create/page.tsx Frontend/app/stories/create/photo/page.tsx Frontend/app/stories/create/write/page.tsx Frontend/cypress/e2e/ui/stories.spec.cy.ts Frontend/cypress/fixtures/stories.json Frontend/features/stories Frontend/tests/app/stories Frontend/tests/services/stories.test.ts
git rm Frontend/services/Stories/Stories.ts
git commit -m "feat(stories): integrate backend stories slice and core ux"
```

If follow-ups are needed, stage and commit `Frontend/docs/superpowers/follow-ups.md` separately with exact path.

## Self-Review Checklist (run before handoff)

- [ ] Spec coverage: feed endpoint, media resolve, frontend feature slice, actions, UI routes/viewer/create/manage, legacy cleanup, tests/Cypress.
- [ ] Placeholder scan: no TBD/TODO/fill-in-later/"add validation"/"similar to Task N".
- [ ] Type consistency: `StoryFeedGroup`, `Story`, `ResolvedStoryMedia`, action names, endpoint paths match across tasks.
- [ ] Review Focus: privacy leak, expired/deleted viewer item, media resolve failure, double-submit/partial upload, legacy contract residue all pinned to tests.
- [ ] Commands use pnpm and repo-appropriate test runners.

## Execution Handoff

Plan complete and saved to `Frontend/docs/superpowers/plans/2026-11-30-stories-backend-integration.md`. Please review the plan. Which execution approach would you prefer?

- **Subagent-driven** - A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
- **Native** - I implement every task myself in this session, the way this harness runs work, then one fresh reviewer on the most capable model checks the whole branch. Cheapest and fastest; no independent review until the end. Runs well with a mid-tier session model, since the plan carries the design.

For this plan I recommend **Subagent-driven**, because it spans backend contracts, media resolution, frontend server actions, and a multi-route UI redesign with many interdependent interfaces where an independent review after each task reduces regression risk. Does the plan capture what you want, and which approach should we use?
