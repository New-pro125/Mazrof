# Settings Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace legacy Settings calls with real `/api/auth` integration and add backend support for avatar upload wiring, verified email change, and persistent storage preferences.

**Architecture:** Extend the backend `auth` module with `/api/auth/me/*` subresources, using `core` ports for all cross-module media access. Add a frontend `features/settings` feature with contract/server/actions/client/ui layers, hydrated through a session-gated `app/layout.tsx` provider.

**Tech Stack:** Express 5 + Inversify 8 + Drizzle + Zod + Vitest/Supertest (backend); Next 14 App Router + React + Zustand factory/context + server actions + Jest (frontend).

**Spec:** `Frontend/docs/superpowers/specs/2026-11-29-settings-integration-design.md`

## Global Constraints

- Backend follows `backend/AGENTS.md`: modules depend on `core` only; behavior lives in injectable classes; repositories implement `logic/ports`; controllers use `DocumentedRouter`, Zod schemas, and `ApiResponse`; no `res.json`; no ad hoc `Error` subclasses.
- Frontend follows `Frontend/AGENTS.MD`: no new top-level Frontend folders; no new boundary suppressions; DTOs stay in `contract/`; raw `fetch` only in `shared/server/http.ts` and `shared/client/http.ts`; backend calls only through `backendFetch`/`backendFetchEnvelope` with explicit `cache: "no-store"`.
- No new dependencies in either package.
- Server-hydrated frontend state uses a factory + context provider, never a module-level singleton.
- Generate Drizzle migrations with `npm run db:generate`; review SQL; never edit an applied migration.
- Do not push, open a PR, or merge branches. Before each commit, run `git status --short` and stage only the files changed by that task; directory-level `git add` examples below are shorthands for those exact paths, never a reason to include unrelated pre-existing work.
- Leave the pre-existing working-tree changes in `Frontend/features/auth/actions/login.ts`, `Frontend/features/auth/actions/oauth.ts`, and deleted `Frontend/.vs/**` untouched.
- Backend gate: `npm run verify` from `backend/`, plus HTTP smoke tests with one success and one error path per new endpoint.
- Frontend gates from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`, `npm run lint:full`, `npm run typecheck:full`, `npm run format:check`, `npm run build`.
- Update `backend/README.md` when the API changes. No new environment variables are expected; if one is added, update `backend/.env.example` too.

## Review Focus

- Email-change OTP must be sent to the new address, not the current one — Task 3 pins this in `backend/tests/integration/auth/email-change.test.ts`.
- Pending email must not replace the current email before verification — Task 3 asserts `/api/auth/me` still shows the old email after `POST /email-change`.
- Email-change commit must invalidate every session — Task 3 asserts the previous refresh token fails after verification.
- Avatar must accept only a ready, owned, image `mediaId` — Task 4 pins ready/foreign/pending/non-image cases.
- Upload gating must use fresh storage preferences on the first file selection — Task 10 pins the stale-Zustand-snapshot regression.

---

### Task 1: Persistence and DI symbols

**Files:**
- Modify: `backend/src/core/database/schema/auth.schema.ts`
- Modify: `backend/src/core/database/schema/index.ts` (verify barrel exports the two new tables through `export *`)
- Create: `backend/drizzle/` migration generated in Step 4 (stage only the new files shown by `git status`)
- Modify: `backend/src/modules/auth/auth.types.ts`
- Modify: `backend/tests/helpers/test-app.ts`
- Create: `backend/tests/integration/auth/settings-schema.test.ts`

**Interfaces:**
- Consumes: existing `users` table and `timestamps` helper in `auth.schema.ts`.
- Produces: `userStoragePreferences`, `emailChangeRequests` Drizzle tables; `AUTH_TYPES.StoragePreferenceRepository`, `StoragePreferenceService`, `EmailChangeRepository`, `EmailChangeService`, `AvatarService`, `StoragePreferenceController`, `EmailChangeController`, `AvatarController`.

- [ ] **Step 1: Write the failing schema test**

Create `backend/tests/integration/auth/settings-schema.test.ts` using the real `TestApp` + `AuthFixture` pattern from `backend/tests/integration/auth/profile.test.ts:1-32` (there is no `createTestUser` helper):

```ts
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { emailChangeRequests, userStoragePreferences } from '@/core/database/schema/index.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

describe('settings schema', () => {
  let app: TestApp;
  let auth: AuthFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('stores default storage preferences and a pending email change', async () => {
    const user = await auth.createUser({ email: 'settings-schema@example.com' });

    const [preferences] = await app.db
      .insert(userStoragePreferences)
      .values({ userId: user.id })
      .returning();
    expect(preferences.autoDownloadSizeLimit).toBe(50);
    expect(preferences.maxLimitFileSize).toBe(50);

    const [request] = await app.db
      .insert(emailChangeRequests)
      .values({
        userId: user.id,
        email: 'new-address@example.com',
        codeHash: 'hash',
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning();
    expect(request.email).toBe('new-address@example.com');
    expect(request.attempts).toBe(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && npm test -- tests/integration/auth/settings-schema.test.ts`
Expected: FAIL with `emailChangeRequests` / `userStoragePreferences` not found in the schema barrel.

- [ ] **Step 3: Add the schema tables**

Append to `backend/src/core/database/schema/auth.schema.ts`:

```ts
/**
 * Client-side upload preferences. Kept out of `users` because PrincipalStore
 * loads that row on every authenticated request.
 */
export const userStoragePreferences = pgTable(
  'user_storage_preferences',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    autoDownloadSizeLimit: integer('auto_download_size_limit').notNull().default(50),
    maxLimitFileSize: integer('max_limit_file_size').notNull().default(50),
    ...timestamps,
  },
  (table) => [
    check(
      'user_storage_preferences_auto_download_size_limit_check',
      sql`${table.autoDownloadSizeLimit} between 1 and 500`,
    ),
    check(
      'user_storage_preferences_max_limit_file_size_check',
      sql`${table.maxLimitFileSize} between 1 and 500`,
    ),
  ],
);

/** Pending, OTP-protected email changes. Current email is untouched until verify. */
export const emailChangeRequests = pgTable(
  'email_change_requests',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    requestedIp: text('requested_ip'),
    ...timestamps,
  },
  (table) => [
    check('email_change_requests_attempts_nonnegative', sql`${table.attempts} >= 0`),
    uniqueIndex('email_change_requests_user_id_active_unique')
      .on(table.userId)
      .where(sql`${table.consumedAt} is null`),
    uniqueIndex('email_change_requests_email_active_unique')
      .on(table.email)
      .where(sql`${table.consumedAt} is null`),
    index('email_change_requests_user_id_created_at_index').on(
      table.userId,
      table.createdAt.desc(),
    ),
  ],
);
```

`auth.schema.ts` already imports `integer`, `check`, `index`, `sql`, `text`, `timestamp`, `uniqueIndex`, and `uuid`, so no import change is needed.

- [ ] **Step 4: Generate and apply the migration**

Run: `cd backend && npm run db:generate`
Review the generated SQL. Run: `cd backend && npm run db:migrate`

- [ ] **Step 5: Extend the test truncator and add DI symbols**

Add `user_storage_preferences` and `email_change_requests` to the `TRUNCATE TABLE` list in `backend/tests/helpers/test-app.ts:36-59` (they cascade from `users`, but listing them makes isolation explicit).

In `backend/src/modules/auth/auth.types.ts`, add inside `AUTH_TYPES`:

```ts
  StoragePreferenceRepository: Symbol.for('Auth.StoragePreferenceRepository'),
  EmailChangeRepository: Symbol.for('Auth.EmailChangeRepository'),
```

and inside the same object before `AuthRateLimiter`:

```ts
  StoragePreferenceService: Symbol.for('Auth.StoragePreferenceService'),
  EmailChangeService: Symbol.for('Auth.EmailChangeService'),
  AvatarService: Symbol.for('Auth.AvatarService'),
```

and inside the controller symbol group:

```ts
  StoragePreferenceController: Symbol.for('Auth.StoragePreferenceController'),
  EmailChangeController: Symbol.for('Auth.EmailChangeController'),
  AvatarController: Symbol.for('Auth.AvatarController'),
```

Do not add bindings for the implementations until Tasks 2–4 create those classes.

- [ ] **Step 6: Run the focused test**

Run: `cd backend && npm test -- tests/integration/auth/settings-schema.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add backend/src/core/database/schema/auth.schema.ts backend/drizzle backend/src/modules/auth/auth.types.ts backend/tests/integration/auth/settings-schema.test.ts backend/tests/helpers/test-app.ts
git commit -m "feat(backend): add settings persistence tables"
```

---

### Task 2: Storage preferences backend

**Files:**
- Create: `backend/src/modules/auth/logic/ports/storage-preference.repository.ts`
- Create: `backend/src/modules/auth/logic/storage-preference.service.ts`
- Create: `backend/src/modules/auth/data/postgres-storage-preference.repository.ts`
- Create: `backend/src/modules/auth/web/dto/storage.schemas.ts`
- Create: `backend/src/modules/auth/web/storage-preference.controller.ts`
- Create: `backend/src/modules/auth/web/dto/settings.openapi.ts`
- Modify: `backend/src/modules/auth/web/routes/auth.router.ts`
- Modify: `backend/src/modules/auth/auth.container.ts`
- Create: `backend/tests/integration/auth/storage-preferences.test.ts`

**Interfaces:**
- Consumes: `userStoragePreferences`, `AUTH_TYPES.StoragePreferenceRepository`, `AUTH_TYPES.ProfileRateLimiter`, `CORE_TYPES.ApiResponse`, `CORE_TYPES.PrincipalReader`.
- Produces: `StoragePreferenceService.get(userId)`, `StoragePreferenceService.update(userId, input)`, `storagePreferencesDtoSchema`, `updateStoragePreferencesSchema`.

- [ ] **Step 1: Write the failing integration test**

Create `backend/tests/integration/auth/storage-preferences.test.ts` with the fixture pattern from `profile.test.ts:16-32`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

describe('storage preferences', () => {
  let app: TestApp;
  let auth: AuthFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('returns defaults and persists a patch', async () => {
    const user = await auth.createUser({ email: 'storage@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    const initial = await app.request
      .get('/api/auth/me/storage-preferences')
      .set(bearer)
      .expect(200);
    expect(initial.body.data).toEqual({ autoDownloadSizeLimit: 50, maxLimitFileSize: 50 });

    const updated = await app.request
      .patch('/api/auth/me/storage-preferences')
      .set(bearer)
      .send({ autoDownloadSizeLimit: 120, maxLimitFileSize: 80 })
      .expect(200);
    expect(updated.body.data).toEqual({ autoDownloadSizeLimit: 120, maxLimitFileSize: 80 });
  });

  it('rejects out-of-range values and empty bodies', async () => {
    const user = await auth.createUser({ email: 'storage-invalid@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    await app.request
      .patch('/api/auth/me/storage-preferences')
      .set(bearer)
      .send({ maxLimitFileSize: 501 })
      .expect(400);
    await app.request
      .patch('/api/auth/me/storage-preferences')
      .set(bearer)
      .send({})
      .expect(400);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && npm test -- tests/integration/auth/storage-preferences.test.ts`
Expected: FAIL with 404 on `/api/auth/me/storage-preferences`.

- [ ] **Step 3: Define the repository port and DTOs**

Create `backend/src/modules/auth/logic/ports/storage-preference.repository.ts`:

```ts
export interface StoragePreferencesRecord {
  readonly autoDownloadSizeLimit: number;
  readonly maxLimitFileSize: number;
}

export interface UpdateStoragePreferencesInput {
  readonly autoDownloadSizeLimit?: number;
  readonly maxLimitFileSize?: number;
}

export interface StoragePreferenceRepository {
  find(userId: string): Promise<StoragePreferencesRecord | null>;
  upsert(userId: string, input: UpdateStoragePreferencesInput): Promise<StoragePreferencesRecord>;
}
```

Create `backend/src/modules/auth/web/dto/storage.schemas.ts`:

```ts
import { z } from 'zod';

export const storagePreferencesDtoSchema = z
  .object({
    autoDownloadSizeLimit: z.number().int().min(1).max(500),
    maxLimitFileSize: z.number().int().min(1).max(500),
  })
  .meta({ id: 'StoragePreferences' });

export const updateStoragePreferencesSchema = z
  .object({
    autoDownloadSizeLimit: z.number().int().min(1).max(500).optional(),
    maxLimitFileSize: z.number().int().min(1).max(500).optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one storage preference must be provided',
  });
```

- [ ] **Step 4: Implement repository and service**

Create `backend/src/modules/auth/data/postgres-storage-preference.repository.ts`:

```ts
import { eq } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { userStoragePreferences } from '@/core/database/schema/index.js';
import type {
  StoragePreferenceRepository,
  StoragePreferencesRecord,
  UpdateStoragePreferencesInput,
} from '@/modules/auth/logic/ports/storage-preference.repository.js';

@injectable()
export class PostgresStoragePreferenceRepository implements StoragePreferenceRepository {
  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async find(userId: string): Promise<StoragePreferencesRecord | null> {
    const [row] = await this.db
      .select({
        autoDownloadSizeLimit: userStoragePreferences.autoDownloadSizeLimit,
        maxLimitFileSize: userStoragePreferences.maxLimitFileSize,
      })
      .from(userStoragePreferences)
      .where(eq(userStoragePreferences.userId, userId))
      .limit(1);
    return row ?? null;
  }

  async upsert(
    userId: string,
    input: UpdateStoragePreferencesInput,
  ): Promise<StoragePreferencesRecord> {
    const [row] = await this.db
      .insert(userStoragePreferences)
      .values({ userId, ...input })
      .onConflictDoUpdate({
        target: userStoragePreferences.userId,
        set: {
          ...input,
          updatedAt: new Date(),
        },
      })
      .returning({
        autoDownloadSizeLimit: userStoragePreferences.autoDownloadSizeLimit,
        maxLimitFileSize: userStoragePreferences.maxLimitFileSize,
      });
    return row;
  }
}
```

`AppDatabase` is the injected Db type used throughout `backend/src/modules/auth/data`; do not invent a new database type.

Create `backend/src/modules/auth/logic/storage-preference.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type {
  StoragePreferenceRepository,
  StoragePreferencesRecord,
  UpdateStoragePreferencesInput,
} from '@/modules/auth/logic/ports/storage-preference.repository.js';

@injectable()
export class StoragePreferenceService {
  constructor(
    @inject(AUTH_TYPES.StoragePreferenceRepository)
    private readonly preferences: StoragePreferenceRepository,
  ) {}

  async get(userId: string): Promise<StoragePreferencesRecord> {
    return (
      (await this.preferences.find(userId)) ?? {
        autoDownloadSizeLimit: 50,
        maxLimitFileSize: 50,
      }
    );
  }

  update(userId: string, input: UpdateStoragePreferencesInput): Promise<StoragePreferencesRecord> {
    return this.preferences.upsert(userId, input);
  }
}
```

- [ ] **Step 5: Implement the controller**

Create `backend/src/modules/auth/web/storage-preference.controller.ts`:

```ts
import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { StoragePreferenceService } from '@/modules/auth/logic/storage-preference.service.js';
import { updateStoragePreferencesSchema } from '@/modules/auth/web/dto/storage.schemas.js';

@injectable()
export class StoragePreferenceController {
  constructor(
    @inject(AUTH_TYPES.StoragePreferenceService)
    private readonly service: StoragePreferenceService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  get: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    this.response.ok(res, await this.service.get(user.id));
  };

  update: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = updateStoragePreferencesSchema.parse(req.body);
    this.response.ok(res, await this.service.update(user.id, input));
  };
}
```

- [ ] **Step 6: Register route contracts**

Create `backend/src/modules/auth/web/dto/settings.openapi.ts`:

```ts
import { z } from 'zod';
import {
  commonErrorResponses,
  successEnvelope,
} from '@/core/http/openapi/openapi.schemas.js';
import type { RouteContract } from '@/core/http/openapi/openapi.types.js';
import {
  storagePreferencesDtoSchema,
  updateStoragePreferencesSchema,
} from '@/modules/auth/web/dto/storage.schemas.js';

const bearerSecurity = [{ bearerAuth: [] }] as const;

export const settingsContracts = {
  getStoragePreferences: {
    operationId: 'auth.getStoragePreferences',
    tags: ['auth'],
    summary: 'Get storage upload preferences',
    security: bearerSecurity,
    responses: {
      200: {
        description: 'Storage preferences',
        schema: successEnvelope(storagePreferencesDtoSchema),
      },
      ...commonErrorResponses,
    },
  },
  updateStoragePreferences: {
    operationId: 'auth.updateStoragePreferences',
    tags: ['auth'],
    summary: 'Update storage upload preferences',
    security: bearerSecurity,
    request: { body: updateStoragePreferencesSchema },
    responses: {
      200: {
        description: 'Updated storage preferences',
        schema: successEnvelope(storagePreferencesDtoSchema),
      },
      ...commonErrorResponses,
    },
  },
} satisfies Record<string, RouteContract>;
```

In `backend/src/modules/auth/web/routes/auth.router.ts`, add imports:

```ts
import type { StoragePreferenceController } from '@/modules/auth/web/storage-preference.controller.js';
import { settingsContracts } from '@/modules/auth/web/dto/settings.openapi.js';
```

Add after the `/me/privacy` routes:

```ts
    this.routes.get(
      '/me/storage-preferences',
      settingsContracts.getStoragePreferences,
      this.requireAuth.handle,
      (req, res, next) => {
        return req.container
          .get<StoragePreferenceController>(AUTH_TYPES.StoragePreferenceController)
          .get(req, res, next);
      },
    );

    this.routes.patch(
      '/me/storage-preferences',
      settingsContracts.updateStoragePreferences,
      this.requireAuth.handle,
      this.profileLimiter.handle,
      (req, res, next) => {
        return req.container
          .get<StoragePreferenceController>(AUTH_TYPES.StoragePreferenceController)
          .update(req, res, next);
      },
    );
```

- [ ] **Step 7: Bind the DI implementations**

In `backend/src/modules/auth/auth.container.ts`, add imports for the new repository, service, and controller, then add bindings beside `AUTH_TYPES.UserPrivacyRepository`:

```ts
    this.bind<StoragePreferenceRepository>(AUTH_TYPES.StoragePreferenceRepository)
      .to(PostgresStoragePreferenceRepository)
      .inSingletonScope();
    this.bind<StoragePreferenceService>(AUTH_TYPES.StoragePreferenceService)
      .to(StoragePreferenceService)
      .inSingletonScope();
```

Add the controller binding beside the other controller bindings. Existing auth controllers are bound with `.inSingletonScope()` (see `backend/src/modules/auth/auth.container.ts:178-207`), so match that:

```ts
    this.bind<StoragePreferenceController>(AUTH_TYPES.StoragePreferenceController)
      .to(StoragePreferenceController)
      .inSingletonScope();
```

- [ ] **Step 8: Run the focused test and openapi parity tests**

Run: `cd backend && npm test -- tests/integration/auth/storage-preferences.test.ts tests/integration/openapi-contracts.test.ts`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add backend/src/modules/auth backend/src/core/database/schema/auth.schema.ts backend/tests/integration/auth/storage-preferences.test.ts
git commit -m "feat(backend): add storage preference endpoints"
```

---

### Task 3: Verified email change backend

**Files:**
- Create: `backend/src/modules/auth/logic/ports/email-change.repository.ts`
- Create: `backend/src/modules/auth/logic/email-change.service.ts`
- Create: `backend/src/modules/auth/data/postgres-email-change.repository.ts`
- Modify: `backend/src/modules/auth/logic/ports/email.sender.ts`
- Modify: `backend/src/modules/auth/data/email/log-email.sender.ts`
- Modify: `backend/src/modules/auth/data/email/smtp-email.sender.ts`
- Create: `backend/src/modules/auth/web/dto/email-change.schemas.ts`
- Modify: `backend/src/modules/auth/web/dto/settings.openapi.ts`
- Create: `backend/src/modules/auth/web/email-change.controller.ts`
- Modify: `backend/src/modules/auth/web/routes/auth.router.ts`
- Modify: `backend/src/modules/auth/auth.container.ts`
- Create: `backend/tests/integration/auth/email-change.test.ts`
- Modify: `backend/tests/fixtures/capturing-email.sender.ts`
- Modify: `backend/tests/fixtures/auth.fixture.ts`

**Interfaces:**
- Consumes: `emailChangeRequests`, `AUTH_TYPES.EmailSender`, `AUTH_TYPES.PasswordHasher`, `AUTH_TYPES.TokenGenerator`, `AUTH_TYPES.RefreshTokenRepository`, `AUTH_TYPES.UserRepository`, `CORE_TYPES.Config`.
- Produces: `EmailChangeService.request(userId, email, ip)`, `EmailChangeService.verify(userId, code)`, `requestEmailChangeSchema`, `verifyEmailChangeSchema`.

- [ ] **Step 1: Write the failing integration test**

Create `backend/tests/integration/auth/email-change.test.ts` with the fixture pattern:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

describe('email change', () => {
  let app: TestApp;
  let auth: AuthFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('sends the code to the new address and leaves the old email active', async () => {
    const user = await auth.createUser({ email: 'change-old@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    const request = await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'changed@example.com' })
      .expect(202);
    expect(request.body.success).toBe(true);

    const me = await app.request.get('/api/auth/me').set(bearer).expect(200);
    expect(me.body.data.email).toBe(user.email);
    expect(me.body.data.pendingEmail).toBe('changed@example.com');
    expect(auth.emails.emailChangeCodeFor('changed@example.com')).toBeTruthy();
  });

  it('commits only after the code is verified and revokes sessions', async () => {
    const user = await auth.createUser({ email: 'change-verify@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'verified@example.com' })
      .expect(202);

    const code = await auth.waitForEmailChangeCode('verified@example.com');
    const wrongCode = code === '000000' ? '111111' : '000000';

    await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code: wrongCode })
      .expect(400);

    await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code })
      .expect(204);

    await app.request
      .post('/api/auth/token/refresh')
      .send({ refreshToken: tokens.refreshToken })
      .expect(401);
    await app.request.get('/api/auth/me').set(bearer).expect(401);
  });
});
```

Add `sendEmailChangeCode` / `emailChangeCodeFor` / `clear` support to `backend/tests/fixtures/capturing-email.sender.ts` (mirror `verificationCodeFor`) and a `waitForEmailChangeCode(email)` method to `backend/tests/fixtures/auth.fixture.ts` (mirror `waitForVerificationCode`). No Mailpit helper is needed because `AuthFixture` rebinds the email sender before services are resolved.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && npm test -- tests/integration/auth/email-change.test.ts`
Expected: FAIL with 404 on `/api/auth/me/email-change`.

- [ ] **Step 3: Define the repository port and DTOs**

Create `backend/src/modules/auth/logic/ports/email-change.repository.ts`:

```ts
export interface EmailChangeRecord {
  readonly id: string;
  readonly userId: string;
  readonly email: string;
  readonly codeHash: string;
  readonly expiresAt: Date;
  readonly attempts: number;
}

export interface IssueEmailChangeInput {
  readonly userId: string;
  readonly email: string;
  readonly codeHash: string;
  readonly ttlSeconds: number;
  readonly requestedIp: string | null;
}

export interface EmailChangeRepository {
  findActive(userId: string): Promise<EmailChangeRecord | null>;
  /** Creation time of the most recent request, used for the resend cooldown. */
  lastCreatedAt(userId: string): Promise<Date | null>;
  /** Invalidates active rows and inserts a new one; returns its expiry. */
  issue(input: IssueEmailChangeInput): Promise<Date>;
  incrementAttempts(id: string, maxAttempts: number): Promise<boolean>;
  commit(
    id: string,
    input: {
      email: string;
      verifiedAt: Date;
      sessionVersion: number;
    },
  ): Promise<boolean>;
}
```

Create `backend/src/modules/auth/web/dto/email-change.schemas.ts`:

```ts
import { z } from 'zod';

export const requestEmailChangeSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
});

export const verifyEmailChangeSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
});
```

- [ ] **Step 4: Implement the repository**

Create `backend/src/modules/auth/data/postgres-email-change.repository.ts`:

```ts
import { and, desc, eq, isNull, lt, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { emailChangeRequests, users } from '@/core/database/schema/index.js';
import type {
  EmailChangeRecord,
  EmailChangeRepository,
  IssueEmailChangeInput,
} from '@/modules/auth/logic/ports/email-change.repository.js';

@injectable()
export class PostgresEmailChangeRepository implements EmailChangeRepository {
  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async findActive(userId: string): Promise<EmailChangeRecord | null> {
    const [row] = await this.db
      .select()
      .from(emailChangeRequests)
      .where(
        and(eq(emailChangeRequests.userId, userId), isNull(emailChangeRequests.consumedAt)),
      )
      .orderBy(desc(emailChangeRequests.createdAt))
      .limit(1);
    return row ?? null;
  }

  async lastCreatedAt(userId: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ createdAt: emailChangeRequests.createdAt })
      .from(emailChangeRequests)
      .where(eq(emailChangeRequests.userId, userId))
      .orderBy(desc(emailChangeRequests.createdAt))
      .limit(1);
    return row?.createdAt ?? null;
  }

  async issue(input: IssueEmailChangeInput): Promise<Date> {
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);
    await this.db.transaction(async (tx) => {
      await tx
        .update(emailChangeRequests)
        .set({ consumedAt: new Date() })
        .where(
          and(eq(emailChangeRequests.userId, input.userId), isNull(emailChangeRequests.consumedAt)),
        );
      await tx.insert(emailChangeRequests).values({
        userId: input.userId,
        email: input.email,
        codeHash: input.codeHash,
        expiresAt,
        requestedIp: input.requestedIp,
      });
    });
    return expiresAt;
  }

  async incrementAttempts(id: string, maxAttempts: number): Promise<boolean> {
    const updated = await this.db
      .update(emailChangeRequests)
      .set({ attempts: sql`${emailChangeRequests.attempts} + 1` })
      .where(
        and(
          eq(emailChangeRequests.id, id),
          isNull(emailChangeRequests.consumedAt),
          lt(emailChangeRequests.attempts, maxAttempts),
        ),
      )
      .returning({ id: emailChangeRequests.id });
    return updated.length > 0;
  }

  async commit(
    id: string,
    input: { email: string; verifiedAt: Date; sessionVersion: number },
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(emailChangeRequests)
        .where(and(eq(emailChangeRequests.id, id), isNull(emailChangeRequests.consumedAt)))
        .limit(1);
      if (!record) return false;

      await tx
        .update(users)
        .set({
          email: input.email,
          emailVerifiedAt: input.verifiedAt,
          sessionVersion: input.sessionVersion,
          updatedAt: new Date(),
        })
        .where(eq(users.id, record.userId));
      await tx
        .update(emailChangeRequests)
        .set({ consumedAt: new Date() })
        .where(eq(emailChangeRequests.id, id));
      return true;
    });
  }
}
```

This mirrors `postgres-email-verification.repository.ts:85-155`; the service owns the cooldown check so the repository stays a thin persistence adapter.

Also wrap the `issue` transaction in `try/catch`: import `PostgresErrorInspector` from `@/core/database/database.error-inspector.js` and `UniqueConstraintException` from `@/core/errors/repository.error.js`, add `private readonly errors = new PostgresErrorInspector()`, and translate `this.errors.isUniqueViolation(error)` into `new UniqueConstraintException(this.errors.constraintName(error) ?? 'email_change_requests_email_active_unique', { cause: error })`, following `postgres-user.repository.ts:99-108`. Without this, two users racing to request the same new email would surface a raw 500 instead of `409 CONFLICT`.

- [ ] **Step 5: Extend the email sender port and implementations**

In `backend/src/modules/auth/logic/ports/email.sender.ts`, add:

```ts
  sendEmailChangeCode(email: string, code: string, expiresAt: Date): Promise<void>;
```

In `LogEmailSender`, add:

```ts
  sendEmailChangeCode(email: string, code: string, expiresAt: Date): Promise<void> {
    this.logger.warn(
      {
        email,
        code: this.config.nodeEnv === 'production' ? '[redacted]' : code,
        expiresAt: expiresAt.toISOString(),
      },
      'SMTP is not configured; email-change code was not emailed',
    );
    return Promise.resolve();
  }
```

In `SmtpEmailSender`, add:

```ts
  async sendEmailChangeCode(email: string, code: string, expiresAt: Date): Promise<void> {
    await this.transporter.sendMail({
      from: this.config.smtp.from,
      to: email,
      subject: 'Confirm your new email address',
      text: [
        `Your email-change code is: ${code}`,
        '',
        `It expires at ${expiresAt.toISOString()}.`,
        'If you did not request an email change, you can ignore this email.',
      ].join('\n'),
    });
    this.logger.info({ email }, 'Email-change code sent');
  }
```

- [ ] **Step 6: Implement the service**

Create `backend/src/modules/auth/logic/email-change.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  EmailAlreadyRegisteredException,
  OtpExpiredException,
  OtpInvalidException,
  ResendCooldownException,
  UserNotFoundException,
} from '@/core/errors/domain.error.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { TokenGenerator } from '@/modules/auth/data/token.generator.js';
import type { EmailChangeRepository } from '@/modules/auth/logic/ports/email-change.repository.js';
import type { EmailSender } from '@/modules/auth/logic/ports/email.sender.js';
import type { PasswordHasher } from '@/modules/auth/logic/ports/password.hasher.js';
import type { RefreshTokenRepository } from '@/modules/auth/logic/ports/refresh-token.repository.js';
import type { UserRepository } from '@/modules/auth/logic/ports/user.repository.js';

@injectable()
export class EmailChangeService {
  constructor(
    @inject(AUTH_TYPES.EmailChangeRepository) private readonly changes: EmailChangeRepository,
    @inject(AUTH_TYPES.UserRepository) private readonly users: UserRepository,
    @inject(AUTH_TYPES.PasswordHasher) private readonly hasher: PasswordHasher,
    @inject(AUTH_TYPES.TokenGenerator) private readonly tokens: TokenGenerator,
    @inject(AUTH_TYPES.RefreshTokenRepository) private readonly refreshTokens: RefreshTokenRepository,
    @inject(AUTH_TYPES.EmailSender) private readonly email: EmailSender,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async request(userId: string, email: string, ip: string | null): Promise<void> {
    const current = await this.users.findById(userId);
    if (!current) throw new UserNotFoundException();
    if (current.email === email) {
      throw new EmailAlreadyRegisteredException('New email must differ from the current email');
    }
    const owner = await this.users.findByEmail(email);
    if (owner && owner.id !== userId) {
      throw new EmailAlreadyRegisteredException('Email is already in use');
    }

    const lastCreatedAt = await this.changes.lastCreatedAt(userId);
    if (
      lastCreatedAt &&
      Date.now() - lastCreatedAt.getTime() < this.config.verification.resendCooldownSeconds * 1000
    ) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(
          (this.config.verification.resendCooldownSeconds * 1000 -
            (Date.now() - lastCreatedAt.getTime())) /
            1000,
        ),
      );
      throw new ResendCooldownException(retryAfterSeconds);
    }

    const code = this.tokens.generateOtp();
    const codeHash = await this.hasher.hash(code);
    const expiresAt = await this.changes.issue({
      userId,
      email,
      codeHash,
      ttlSeconds: this.config.verification.ttlSeconds,
      requestedIp: ip,
    });
    await this.email.sendEmailChangeCode(email, code, expiresAt);
  }

  async verify(userId: string, code: string): Promise<void> {
    const record = await this.changes.findActive(userId);
    if (!record || record.expiresAt.getTime() < Date.now()) {
      throw new OtpExpiredException('Email-change code has expired');
    }
    if (record.attempts >= this.config.verification.maxAttempts) {
      throw new OtpInvalidException('Too many invalid verification code attempts');
    }
    if (!(await this.hasher.verify(record.codeHash, code))) {
      const recorded = await this.changes.incrementAttempts(
        record.id,
        this.config.verification.maxAttempts,
      );
      if (!recorded) throw new OtpInvalidException('Too many invalid verification code attempts');
      throw new OtpInvalidException('Invalid verification code');
    }

    const current = await this.users.findById(userId);
    if (!current) throw new UserNotFoundException();
    const committed = await this.changes.commit(record.id, {
      email: record.email,
      verifiedAt: new Date(),
      sessionVersion: current.sessionVersion + 1,
    });
    if (!committed) throw new OtpExpiredException('Email-change request has already been used');
    await this.refreshTokens.revokeAllForUser(userId, 'email_change', new Date());
  }
}
```

`EmailAlreadyRegisteredException` maps to `409 CONFLICT`, matching the spec; no new error code is needed. The explicit `revokeAllForUser` call is required: `TokenService.refresh()` does not compare the stored `sessionVersion`, so bumping it alone would invalidate existing access tokens but still allow the old refresh token to mint a new pair. This mirrors `password-reset.service.ts:113-114` and makes the test's refresh-token assertion pass.

- [ ] **Step 7: Implement the controller and routes**

Create `backend/src/modules/auth/web/email-change.controller.ts`:

```ts
import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { EmailChangeService } from '@/modules/auth/logic/email-change.service.js';
import {
  requestEmailChangeSchema,
  verifyEmailChangeSchema,
} from '@/modules/auth/web/dto/email-change.schemas.js';

@injectable()
export class EmailChangeController {
  constructor(
    @inject(AUTH_TYPES.EmailChangeService) private readonly service: EmailChangeService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  request: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = requestEmailChangeSchema.parse(req.body);
    await this.service.request(user.id, input.email, req.ip ?? null);
    this.response.accepted(res, null, {
      message: 'Verification code sent to the new email address',
    });
  };

  verify: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = verifyEmailChangeSchema.parse(req.body);
    await this.service.verify(user.id, input.code);
    this.response.noContent(res);
  };
}
```

Extend `settings.openapi.ts` with:

```ts
import {
  requestEmailChangeSchema,
  verifyEmailChangeSchema,
} from '@/modules/auth/web/dto/email-change.schemas.js';
import { noContentResponse } from '@/core/http/openapi/openapi.schemas.js';
```

and add to `settingsContracts`:

```ts
  requestEmailChange: {
    operationId: 'auth.requestEmailChange',
    tags: ['auth'],
    summary: 'Request a verified email change',
    security: bearerSecurity,
    request: { body: requestEmailChangeSchema },
    responses: {
      202: { description: 'Verification code sent to the new address' },
      ...commonErrorResponses,
    },
  },
  verifyEmailChange: {
    operationId: 'auth.verifyEmailChange',
    tags: ['auth'],
    summary: 'Commit a verified email change',
    security: bearerSecurity,
    request: { body: verifyEmailChangeSchema },
    responses: {
      204: noContentResponse,
      ...commonErrorResponses,
    },
  },
```

In `auth.router.ts`, import `EmailChangeController`, add these routes after storage preferences:

```ts
    this.routes.post(
      '/me/email-change',
      settingsContracts.requestEmailChange,
      this.requireAuth.handle,
      this.profileLimiter.handle,
      (req, res, next) => {
        return req.container
          .get<EmailChangeController>(AUTH_TYPES.EmailChangeController)
          .request(req, res, next);
      },
    );

    this.routes.post(
      '/me/email-change/verify',
      settingsContracts.verifyEmailChange,
      this.requireAuth.handle,
      this.profileLimiter.handle,
      (req, res, next) => {
        return req.container
          .get<EmailChangeController>(AUTH_TYPES.EmailChangeController)
          .verify(req, res, next);
      },
    );
```

- [ ] **Step 8: Bind the DI implementations**

In `auth.container.ts`, add repository/service/controller bindings mirroring Task 2 (controllers use `.inSingletonScope()`):

```ts
    this.bind<EmailChangeRepository>(AUTH_TYPES.EmailChangeRepository)
      .to(PostgresEmailChangeRepository)
      .inSingletonScope();
    this.bind<EmailChangeService>(AUTH_TYPES.EmailChangeService)
      .to(EmailChangeService)
      .inSingletonScope();
    this.bind<EmailChangeController>(AUTH_TYPES.EmailChangeController)
      .to(EmailChangeController)
      .inSingletonScope();
```

- [ ] **Step 9: Expose `pendingEmail` from `/me`**

In `backend/src/modules/auth/web/auth.controller.ts`, add an `EmailChangeRepository` constructor injection (`@inject(AUTH_TYPES.EmailChangeRepository) private readonly changes: EmailChangeRepository`) and change `me` to:

```ts
  me: RequestHandler = async (req, res, next) => {
    const user = this.principals.require(req);
    try {
      const pending = await this.changes.findActive(user.id);
      this.response.ok(res, { ...user, pendingEmail: pending?.email ?? null });
    } catch (error) {
      next(error);
    }
  };
```

Do not change `authContracts.me` here — Task 4 introduces the shared `meDtoSchema` (with `pendingEmail`, `avatarUrl`, and `avatarUrlExpiresAt`) and switches the `me` response to it once. This task only changes the runtime response and its test.

- [ ] **Step 10: Run focused and contract tests**

Run: `cd backend && npm test -- tests/integration/auth/email-change.test.ts tests/integration/openapi-contracts.test.ts`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add backend/src/modules/auth backend/tests/integration/auth/email-change.test.ts backend/tests/fixtures/capturing-email.sender.ts backend/tests/fixtures/auth.fixture.ts
git commit -m "feat(backend): add verified email change"
```

---

### Task 4: Avatar wiring and signed URL presentation

**Files:**
- Modify: `backend/src/core/media/media-access.port.ts`
- Modify: `backend/src/modules/media/logic/ports/media-object.repository.ts`
- Modify: `backend/src/modules/media/data/postgres-media-object.repository.ts`
- Modify: `backend/src/modules/media/logic/media.service.ts`
- Modify: `backend/src/modules/media/logic/media-access.service.ts`
- Modify: `backend/src/modules/auth/logic/ports/user.repository.ts`
- Modify: `backend/src/modules/auth/data/postgres-user.repository.ts`
- Create: `backend/src/modules/auth/logic/avatar.service.ts`
- Create: `backend/src/modules/auth/web/dto/avatar.schemas.ts`
- Create: `backend/src/modules/auth/web/dto/me.schemas.ts`
- Modify: `backend/src/modules/auth/web/dto/auth.openapi.ts` (use the moved user schema)
- Modify: `backend/src/modules/auth/web/profile.controller.ts` (return the full `me` DTO)
- Create: `backend/src/modules/auth/web/avatar.controller.ts`
- Modify: `backend/src/modules/auth/web/dto/settings.openapi.ts`
- Modify: `backend/src/modules/auth/web/routes/auth.router.ts`
- Modify: `backend/src/modules/auth/auth.container.ts`
- Modify: `backend/README.md`
- Create: `backend/tests/integration/auth/avatar.test.ts`
- Modify: `backend/tests/unit/message-media.service.test.ts`

**Interfaces:**
- Consumes: `CORE_TYPES.MediaAccessProvider`, `AUTH_TYPES.UserRepository`, `AUTH_TYPES.ProfileRateLimiter`.
- Produces: `AvatarService.setAvatar(userId, mediaId)`, `AvatarService.clearAvatar(userId)`, `setAvatarSchema`, and both `GET /api/auth/me` and `PATCH /api/auth/me` responses with `avatarUrl`, `avatarUrlExpiresAt`, and `pendingEmail`.

- [ ] **Step 1: Write the failing avatar test**

Create `backend/tests/integration/auth/avatar.test.ts` reusing `AuthFixture` and `MediaFixture` from `backend/tests/integration/media/media-api.test.ts:18-59` (there is no `createTestClient` helper):

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { type UploadTicketResponse, MediaFixture } from '../../fixtures/media.fixture.js';
import { expectSuccess } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';

const BYTES = Buffer.from('small png stand-in');

describe('avatar', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let media: MediaFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
    media = new MediaFixture(app);
  });
  afterAll(async () => {
    await media.cleanup();
    await app.close();
  });
  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
    media.scanner.mode = 'clean';
  });

  const verified = async (email: string) => {
    const user = await auth.createUser({ email, emailVerifiedAt: new Date() });
    const tokens = await auth.mintTokens(user);
    return { user, bearer: auth.bearerHeader(tokens.accessToken) };
  };

  const readyMedia = async (bearer: { Authorization: string }, contentType = 'image/png') => {
    const ticket = expectSuccess<UploadTicketResponse>(
      await app.request
        .post('/api/media/uploads')
        .set(bearer)
        .send({ contentType, sizeBytes: BYTES.length }),
      201,
    );
    media.track(ticket);
    await media.put(ticket, BYTES, contentType);
    expectSuccess(await app.request.post(`/api/media/${ticket.mediaId}/finalize`).set(bearer), 200);
    return ticket;
  };

  it('accepts a ready owned image and presents a signed URL', async () => {
    const { user, bearer } = await verified('avatar-ok@example.com');
    const ticket = await readyMedia(bearer);

    const result = await app.request
      .post('/api/auth/me/avatar')
      .set(bearer)
      .send({ mediaId: ticket.mediaId })
      .expect(200);

    expect(result.body.data.avatarKey).toBe(`media/${user.id}/${ticket.mediaId}.png`);
    expect(result.body.data.avatarUrl).toMatch(/^https?:\/\//);
    expect(result.body.data.avatarUrlExpiresAt).toBeDefined();
  });

  it('rejects foreign, pending, and non-image media', async () => {
    const first = await verified('avatar-first@example.com');
    const second = await verified('avatar-second@example.com');
    const ticket = await readyMedia(first.bearer);

    const foreign = await app.request
      .post('/api/auth/me/avatar')
      .set(second.bearer)
      .send({ mediaId: ticket.mediaId });
    expect(foreign.status).toBeGreaterThanOrEqual(400);
    expect(foreign.body.success).toBe(false);

    const pending = expectSuccess<UploadTicketResponse>(
      await app.request
        .post('/api/media/uploads')
        .set(first.bearer)
        .send({ contentType: 'image/png', sizeBytes: BYTES.length }),
      201,
    );
    media.track(pending);
    const notReady = await app.request
      .post('/api/auth/me/avatar')
      .set(first.bearer)
      .send({ mediaId: pending.mediaId });
    expect(notReady.status).toBeGreaterThanOrEqual(400);
    expect(notReady.body.success).toBe(false);

    const pdf = await readyMedia(first.bearer, 'application/pdf');
    const notImage = await app.request
      .post('/api/auth/me/avatar')
      .set(first.bearer)
      .send({ mediaId: pdf.mediaId });
    expect(notImage.status).toBeGreaterThanOrEqual(400);
    expect(notImage.body.success).toBe(false);
  });

  it('clears the avatar', async () => {
    const { bearer } = await verified('avatar-clear@example.com');
    const ticket = await readyMedia(bearer);
    await app.request
      .post('/api/auth/me/avatar')
      .set(bearer)
      .send({ mediaId: ticket.mediaId })
      .expect(200);

    const cleared = await app.request.delete('/api/auth/me/avatar').set(bearer).expect(200);
    expect(cleared.body.data.avatarKey).toBeNull();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd backend && npm test -- tests/integration/auth/avatar.test.ts`
Expected: FAIL with 404 on `/api/auth/me/avatar`.

- [ ] **Step 3: Extend the core media port**

In `backend/src/core/media/media-access.port.ts`, add `readonly objectKey: string;` to `MediaAsset` and add to `MediaAccess`:

```ts
  requireReadyOwnedImage(mediaId: string, userId: string): Promise<MediaAsset>;
  signDownloadByKey(objectKey: string): Promise<MediaDownload>;
```

`MediaAsset` currently exposes only `id`, `contentType`, `sizeBytes`, and `sha256` (`backend/src/core/media/media-access.port.ts:4-9`); avatar storage needs the server-derived object key, so it must be added there and returned by `MediaService.toAsset` (`media.service.ts:284-291`). Because the field is required, also add `objectKey: 'media/u1/media1.png'` to the `asset` fixture in `backend/tests/unit/message-media.service.test.ts:58-63`.

In `backend/src/modules/media/logic/ports/media-object.repository.ts`, add:

```ts
  findReadyByObjectKey(objectKey: string): Promise<MediaObjectRecord | null>;
```

Implement in `PostgresMediaObjectRepository` with:

```ts
  async findReadyByObjectKey(objectKey: string): Promise<MediaObjectRecord | null> {
    const [row] = await this.db
      .select()
      .from(mediaObjects)
      .where(and(eq(mediaObjects.objectKey, objectKey), eq(mediaObjects.status, 'ready')))
      .limit(1);
    return row ?? null;
  }
```

Add `and` to the existing `drizzle-orm` import. In `MediaService`, add (using the exception classes already defined in `core/errors/domain.error.ts:335-357`):

```ts
  async requireReadyOwnedImage(mediaId: string, userId: string): Promise<MediaAsset> {
    const asset = await this.requireReadyForUse(mediaId, userId);
    if (!asset.contentType.startsWith('image/')) {
      throw new InvalidMediaInputException('Avatar media must be an image');
    }
    return asset;
  }

  async signDownloadByKey(objectKey: string): Promise<MediaDownload> {
    const record = await this.objects.findReadyByObjectKey(objectKey);
    if (!record) throw new MediaNotFoundException('Avatar media no longer exists');
    const signed = await this.store.presignGet(record.objectKey, record.versionId);
    return {
      url: signed.url,
      expiresAt: signed.expiresAt,
      contentType: record.contentType,
      sizeBytes: record.sizeBytes,
    };
  }
```

Also add `objectKey: record.objectKey` to the object returned by `MediaService.toAsset` (`media.service.ts:284-291`).

`MediaAccessService` (`backend/src/modules/media/logic/media-access.service.ts:12-33`) is the class that implements the `MediaAccess` port, so add delegating methods there too:

```ts
  requireReadyOwnedImage(mediaId: string, userId: string): Promise<MediaAsset> {
    return this.media.requireReadyOwnedImage(mediaId, userId);
  }

  signDownloadByKey(objectKey: string): Promise<MediaDownload> {
    return this.media.signDownloadByKey(objectKey);
  }
```

- [ ] **Step 4: Add avatar writes to the user repository port**

In `backend/src/modules/auth/logic/ports/user.repository.ts`, add:

```ts
  updateAvatar(id: string, avatarKey: string | null): Promise<UserRecord | null>;
```

In `PostgresUserRepository`, implement using the existing `users` update pattern:

```ts
  async updateAvatar(id: string, avatarKey: string | null): Promise<UserRecord | null> {
    const [row] = await this.db
      .update(users)
      .set({ avatarKey, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return row ? this.mapper.toRecord(row) : null;
  }
```

Use the mapper field already used by `updateProfile`.

- [ ] **Step 5: Implement AvatarService**

Create `backend/src/modules/auth/logic/avatar.service.ts`:

```ts
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { MediaAccess } from '@/core/media/media-access.port.js';
import { UserNotFoundException } from '@/core/errors/domain.error.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { UserRepository } from '@/modules/auth/logic/ports/user.repository.js';

@injectable()
export class AvatarService {
  constructor(
    @inject(CORE_TYPES.MediaAccessProvider)
    private readonly mediaProvider: () => MediaAccess,
    @inject(AUTH_TYPES.UserRepository) private readonly users: UserRepository,
  ) {}

  async setAvatar(userId: string, mediaId: string): Promise<void> {
    const asset = await this.mediaProvider().requireReadyOwnedImage(mediaId, userId);
    const updated = await this.users.updateAvatar(userId, asset.objectKey);
    if (!updated) throw new UserNotFoundException();
  }

  async clearAvatar(userId: string): Promise<void> {
    await this.users.updateAvatar(userId, null);
  }

  async signAvatar(avatarKey: string | null): Promise<{
    avatarUrl: string | null;
    avatarUrlExpiresAt: string | null;
  }> {
    if (!avatarKey) return { avatarUrl: null, avatarUrlExpiresAt: null };
    const download = await this.mediaProvider().signDownloadByKey(avatarKey);
    return {
      avatarUrl: download.url,
      avatarUrlExpiresAt: download.expiresAt.toISOString(),
    };
  }
}
```

Resolve `CORE_TYPES.MediaAccessProvider` to a function returning the bound `MediaAccess`, matching how other modules avoid boot-time pinning. If the provider returns a promise, change `mediaProvider()` to `await mediaProvider()`.

- [ ] **Step 6: Implement controller and routes**

Create `backend/src/modules/auth/web/dto/avatar.schemas.ts`:

```ts
import { z } from 'zod';

export const setAvatarSchema = z.object({ mediaId: z.uuid() });
```

Create `backend/src/modules/auth/web/avatar.controller.ts`:

```ts
import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UserNotFoundException } from '@/core/errors/domain.error.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { AvatarService } from '@/modules/auth/logic/avatar.service.js';
import { AuthenticatedUser } from '@/modules/auth/logic/entities/authenticated-user.js';
import type { EmailChangeRepository } from '@/modules/auth/logic/ports/email-change.repository.js';
import type { UserRepository } from '@/modules/auth/logic/ports/user.repository.js';
import { setAvatarSchema } from '@/modules/auth/web/dto/avatar.schemas.js';

@injectable()
export class AvatarController {
  constructor(
    @inject(AUTH_TYPES.AvatarService) private readonly avatars: AvatarService,
    @inject(AUTH_TYPES.UserRepository) private readonly users: UserRepository,
    @inject(AUTH_TYPES.EmailChangeRepository) private readonly changes: EmailChangeRepository,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  set: RequestHandler = async (req, res, next) => {
    const user = this.principals.require(req);
    const { mediaId } = setAvatarSchema.parse(req.body);
    try {
      await this.avatars.setAvatar(user.id, mediaId);
      this.response.ok(res, await this.toMe(user.id));
    } catch (error) {
      next(error);
    }
  };

  clear: RequestHandler = async (req, res, next) => {
    const user = this.principals.require(req);
    try {
      await this.avatars.clearAvatar(user.id);
      this.response.ok(res, await this.toMe(user.id));
    } catch (error) {
      next(error);
    }
  };

  private async toMe(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UserNotFoundException();
    const signed = await this.avatars.signAvatar(user.avatarKey);
    const pending = await this.changes.findActive(userId);
    return {
      ...AuthenticatedUser.fromRecord(user),
      ...signed,
      pendingEmail: pending?.email ?? null,
    };
  }
}
```

`AuthenticatedUser.fromRecord` is essential: spreading `UserRecord` directly would leak `passwordHash`, `mfaSecretCiphertext`, and lockout fields. Inject `AUTH_TYPES.EmailChangeRepository` as `private readonly changes: EmailChangeRepository` in `AvatarController` and import `UserNotFoundException` from `core/errors/domain.error.ts`; never throw a bare `Error` in backend code.

Move `authenticatedUserSchema` out of `auth.openapi.ts:31-46` into a new `backend/src/modules/auth/web/dto/me.schemas.ts`, and define the extended `meDtoSchema` there. In `auth.openapi.ts`, import both from the new file and keep `export { authenticatedUserSchema } from '@/modules/auth/web/dto/me.schemas.js';` so other imports keep working. Keeping both schemas in one neutral DTO file avoids an ESM cycle (`settings.openapi.ts` ↔ `auth.openapi.ts`):

```ts
/// <reference types="zod-openapi" />
import { z } from 'zod';

const authenticatedUserFields = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  createdAt: z.iso.datetime(),
  sessionVersion: z.number().int().min(1),
  mfaEnabled: z.boolean(),
  mfaEnrolledAt: z.iso.datetime().nullable(),
  emailVerifiedAt: z.iso.datetime().nullable(),
  username: z.string().nullable(),
  bio: z.string().nullable(),
  phone: z.string().nullable(),
  avatarKey: z.string().nullable(),
});

export const authenticatedUserSchema = authenticatedUserFields.meta({ id: 'AuthenticatedUser' });

export const meDtoSchema = authenticatedUserFields
  .extend({
    avatarUrl: z.url().nullable(),
    avatarUrlExpiresAt: z.iso.datetime().nullable(),
    pendingEmail: z.email().nullable(),
  })
  .meta({ id: 'Me' });
```

Backend pins zod 4.6.7, so `z.uuid()`, `z.email()`, `z.url()`, and `z.iso.datetime()` are valid here (unlike the frontend, which pins zod 3).

In `settings.openapi.ts`, import `setAvatarSchema`, `meDtoSchema`, and `successEnvelope`, then add to `settingsContracts`:

```ts
  setAvatar: {
    operationId: 'auth.setAvatar',
    tags: ['auth'],
    summary: 'Set profile avatar from an owned ready image',
    security: bearerSecurity,
    request: { body: setAvatarSchema },
    responses: {
      200: { description: 'Updated profile', schema: successEnvelope(meDtoSchema) },
      ...commonErrorResponses,
    },
  },
  clearAvatar: {
    operationId: 'auth.clearAvatar',
    tags: ['auth'],
    summary: 'Clear profile avatar',
    security: bearerSecurity,
    responses: {
      200: { description: 'Updated profile', schema: successEnvelope(meDtoSchema) },
      ...commonErrorResponses,
    },
  },
```

Add routes in `auth.router.ts` using `AUTH_TYPES.AvatarController`, `this.requireAuth.handle`, and `this.profileLimiter.handle`.

- [ ] **Step 7: Add signed fields to `/me`**

Add `@inject(AUTH_TYPES.AvatarService) private readonly avatars: AvatarService` to both `AuthController` and `ProfileController` constructors (the `EmailChangeRepository` injection in `AuthController` came from Task 3; add the same injection to `ProfileController`). In `AuthController.me`, after reading `pending`, call `this.avatars.signAvatar(user.avatarKey)` and spread the result into the response. In `ProfileController.update`, after `ProfileService.update` returns `updated`, call `this.avatars.signAvatar(updated.avatarKey)` and spread it plus `pendingEmail: (await this.changes.findActive(user.id))?.email ?? null` into the response; `updated` is already an `AuthenticatedUser`, so it contains no secret fields.

In `auth.openapi.ts`, import `meDtoSchema` from `web/dto/me.schemas.js`. Change the `me` contract's 200 response to `schema: successEnvelope(meDtoSchema, 'MeResponse')` and the `updateProfile` contract's 200 response to `schema: successEnvelope(meDtoSchema, 'UpdatedProfileResponse')`; leave `userResponse` (used by register/login) on `authenticatedUserSchema`. Use distinct envelope names so the OpenAPI registry does not see a duplicate component. The frontend `patchProfile` gateway parses with `meDtoSchema`, so `updateProfile` must return every field that schema requires.

- [ ] **Step 8: Bind DI and update docs**

In `auth.container.ts`:

```ts
    this.bind<AvatarService>(AUTH_TYPES.AvatarService).to(AvatarService).inSingletonScope();
    this.bind<AvatarController>(AUTH_TYPES.AvatarController).to(AvatarController).inSingletonScope();
```

In `backend/README.md`, change the profile table row for `avatarKey` to describe it as server-set from a ready owned image via `POST /api/auth/me/avatar`, and document the new avatar and storage-preference endpoints in the API table.

- [ ] **Step 9: Run focused and contract tests**

Run: `cd backend && npm test -- tests/integration/auth/avatar.test.ts tests/integration/media/media-api.test.ts tests/integration/openapi-contracts.test.ts`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add backend/src/core/media backend/src/modules/media backend/src/modules/auth backend/README.md backend/tests/integration/auth/avatar.test.ts backend/tests/unit/message-media.service.test.ts
git commit -m "feat(backend): wire profile avatar media"
```

---

### Task 5: Frontend settings contract, server, and action layers

**Files:**
- Create: `Frontend/features/settings/domain/settings.ts`
- Create: `Frontend/features/settings/contract/*.ts`
- Create: `Frontend/features/settings/server/gateway.ts`
- Create: `Frontend/features/settings/server/cache.ts`
- Create: `Frontend/features/settings/server/queries.ts`
- Create: `Frontend/features/settings/server/commands.ts`
- Create: `Frontend/features/settings/actions/*.ts`
- Create: `Frontend/tests/settings/contract.test.ts`
- Create: `Frontend/tests/settings/server.test.ts`
- Create: `Frontend/tests/settings/actions.test.ts`

**Interfaces:**
- Consumes: `backendFetch`, `backendFetchEnvelope`, `requireSession`, `getAccessToken`, `toActionError`, `ActionResult`.
- Produces: `SettingsSnapshot`, `SettingsActions`, `SettingsMutations` used by Tasks 6–10.

- [ ] **Step 1: Write failing contract and gateway tests**

Create `Frontend/tests/settings/contract.test.ts`:

```ts
import { meDtoSchema, toViewerSettings } from "@/features/settings/contract/me";

describe("settings contract", () => {
  it("maps backend me fields into domain settings", () => {
    const result = toViewerSettings(
      meDtoSchema.parse({
        id: "a3f4f3f2-9c3d-4b0f-9b0e-1e6a9f4a7d11",
        email: "user@example.com",
        displayName: "User",
        createdAt: "2026-01-01T00:00:00.000Z",
        sessionVersion: 1,
        mfaEnabled: false,
        mfaEnrolledAt: null,
        emailVerifiedAt: "2026-01-01T00:00:00.000Z",
        username: "user_1",
        bio: null,
        phone: null,
        avatarKey: null,
        avatarUrl: null,
        avatarUrlExpiresAt: null,
        pendingEmail: null,
      }),
    );
    expect(result.displayName).toBe("User");
    expect(result.pendingEmail).toBeNull();
  });
});
```

Create `Frontend/tests/settings/server.test.ts`:

```ts
import { getSettingsSnapshot } from "@/features/settings/server/queries";
import { backendFetch } from "@/shared/server/http";

jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn().mockResolvedValue({ id: "u1" }),
  getAccessToken: jest.fn().mockReturnValue("access-token"),
}));

const me = {
  id: "a3f4f3f2-9c3d-4b0f-9b0e-1e6a9f4a7d11",
  email: "user@example.com",
  displayName: "User",
  createdAt: "2026-01-01T00:00:00.000Z",
  sessionVersion: 1,
  mfaEnabled: false,
  mfaEnrolledAt: null,
  emailVerifiedAt: null,
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
  avatarUrl: null,
  avatarUrlExpiresAt: null,
  pendingEmail: null,
};

describe("settings queries", () => {
  it("loads all snapshot data with no-store", async () => {
    (backendFetch as jest.Mock).mockImplementation((path: string) => {
      if (path === "/api/auth/me") return Promise.resolve(me);
      if (path === "/api/auth/me/privacy") {
        return Promise.resolve({
          profilePhotoVisibility: "everyone",
          lastSeenVisibility: "everyone",
          storiesVisibility: "everyone",
          readReceiptsEnabled: true,
        });
      }
      if (path === "/api/auth/me/storage-preferences") {
        return Promise.resolve({ autoDownloadSizeLimit: 50, maxLimitFileSize: 50 });
      }
      return Promise.resolve([]);
    });

    const snapshot = await getSettingsSnapshot();
    expect(snapshot.viewer.displayName).toBe("User");
    expect(backendFetch).toHaveBeenCalledWith(
      "/api/auth/me",
      expect.objectContaining({ cache: "no-store", token: "access-token" }),
    );
  });
});
```

The mock must return path-specific bodies because `getSettingsSnapshot` parses five different DTOs; a single `mockResolvedValue` would fail the privacy/storage schemas. It also mocks `getAccessToken`, which `queries.ts` calls after `requireSession()`.

Create `Frontend/tests/settings/actions.test.ts`:

```ts
import { updateProfileAction } from "@/features/settings/actions/profile";
import { updateProfileCommand } from "@/features/settings/server/commands";

jest.mock("@/features/settings/server/commands", () => ({ updateProfileCommand: jest.fn() }));
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn().mockResolvedValue({ id: "u1" }),
  getAccessToken: jest.fn().mockReturnValue("access-token"),
}));

const viewer = {
  id: "a3f4f3f2-9c3d-4b0f-9b0e-1e6a9f4a7d11",
  email: "user@example.com",
  displayName: "Updated",
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
  avatarUrl: null,
  avatarUrlExpiresAt: null,
  pendingEmail: null,
  emailVerifiedAt: null,
};

describe("settings actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("rejects invalid profile fields before calling the command", async () => {
    const result = await updateProfileAction({ displayName: "" });
    expect(result.ok).toBe(false);
    expect(updateProfileCommand).not.toHaveBeenCalled();
  });

  it("returns the updated viewer on success", async () => {
    (updateProfileCommand as jest.Mock).mockResolvedValue(viewer);

    const result = await updateProfileAction({ displayName: "Updated" });

    expect(result).toEqual({ ok: true, data: viewer });
    expect(updateProfileCommand).toHaveBeenCalledWith(
      { userId: "u1", accessToken: "access-token" },
      { displayName: "Updated" },
    );
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings`
Expected: FAIL with missing modules.

- [ ] **Step 3: Write domain and contract files**

Create `Frontend/features/settings/domain/settings.ts`:

```ts
export type ViewerSettings = {
  id: string;
  email: string;
  displayName: string;
  username: string | null;
  bio: string | null;
  phone: string | null;
  avatarKey: string | null;
  avatarUrl: string | null;
  avatarUrlExpiresAt: string | null;
  pendingEmail: string | null;
  emailVerifiedAt: string | null;
};

export type PrivacySettings = {
  profilePhotoVisibility: "everyone" | "nobody";
  lastSeenVisibility: "everyone" | "nobody";
  storiesVisibility: "everyone" | "nobody";
  readReceiptsEnabled: boolean;
};

export type BlockedUser = {
  id: string;
  username: string | null;
  displayName: string;
  avatarKey: string | null;
  blockedAt: string;
};

export type SessionItem = {
  id: string;
  deviceName: string | null;
  deviceType: string | null;
  clientIp: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  current: boolean;
};

export type StoragePreferences = {
  autoDownloadSizeLimit: number;
  maxLimitFileSize: number;
};

export type SettingsSnapshot = {
  viewer: ViewerSettings;
  privacy: PrivacySettings;
  blockedUsers: BlockedUser[];
  sessions: SessionItem[];
  storage: StoragePreferences;
};
```

Create `Frontend/features/settings/contract/me.ts`:

```ts
import { z } from "zod";

import type { ViewerSettings } from "../domain/settings";

export const meDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  createdAt: z.string().datetime(),
  sessionVersion: z.number().int().min(1),
  mfaEnabled: z.boolean(),
  mfaEnrolledAt: z.string().datetime().nullable(),
  emailVerifiedAt: z.string().datetime().nullable(),
  username: z.string().nullable(),
  bio: z.string().nullable(),
  phone: z.string().nullable(),
  avatarKey: z.string().nullable(),
  avatarUrl: z.string().url().nullable(),
  avatarUrlExpiresAt: z.string().datetime().nullable(),
  pendingEmail: z.string().email().nullable(),
});

export type MeDto = z.infer<typeof meDtoSchema>;

// Frontend pins zod ^3.23.8 (Frontend/package.json:72). Use z.string().uuid(),
// z.string().email(), z.string().url(), and z.string().datetime() everywhere in
// this feature; z.uuid(), z.email(), z.url(), and z.iso.datetime() are zod 4 APIs.

export function toViewerSettings(dto: MeDto): ViewerSettings {
  return {
    id: dto.id,
    email: dto.email,
    displayName: dto.displayName,
    username: dto.username,
    bio: dto.bio,
    phone: dto.phone,
    avatarKey: dto.avatarKey,
    avatarUrl: dto.avatarUrl,
    avatarUrlExpiresAt: dto.avatarUrlExpiresAt,
    pendingEmail: dto.pendingEmail,
    emailVerifiedAt: dto.emailVerifiedAt,
  };
}
```

Create the remaining contract files with these exact exported schemas and mapper names:

`Frontend/features/settings/contract/privacy.ts`:

```ts
import { z } from "zod";

import type { PrivacySettings } from "../domain/settings";

export const privacyDtoSchema = z.object({
  profilePhotoVisibility: z.enum(["everyone", "nobody"]),
  lastSeenVisibility: z.enum(["everyone", "nobody"]),
  storiesVisibility: z.enum(["everyone", "nobody"]),
  readReceiptsEnabled: z.boolean(),
});

export const updatePrivacySchema = privacyDtoSchema.partial().refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  { message: "At least one privacy setting must be provided" },
);

export function toPrivacySettings(dto: z.infer<typeof privacyDtoSchema>): PrivacySettings {
  return { ...dto };
}
```

`Frontend/features/settings/contract/blocks.ts`:

```ts
import { z } from "zod";

import type { BlockedUser } from "../domain/settings";

export const blockedUsersDtoSchema = z.array(
  z.object({
    id: z.string().uuid(),
    username: z.string().nullable(),
    displayName: z.string(),
    avatarKey: z.string().nullable(),
    blockedAt: z.string().datetime(),
  }),
);

export const blockUserSchema = z.object({ userId: z.string().uuid() });

export function toBlockedUsers(dto: z.infer<typeof blockedUsersDtoSchema>): BlockedUser[] {
  return dto.map((item) => ({ ...item }));
}
```

`Frontend/features/settings/contract/sessions.ts`:

```ts
import { z } from "zod";

import type { SessionItem } from "../domain/settings";

export const sessionsDtoSchema = z.array(
  z.object({
    id: z.string().uuid(),
    deviceName: z.string().nullable(),
    deviceType: z.string().nullable(),
    clientIp: z.string().nullable(),
    userAgent: z.string().nullable(),
    createdAt: z.string().datetime(),
    lastUsedAt: z.string().datetime().nullable(),
    expiresAt: z.string().datetime(),
    current: z.boolean(),
  }),
);

export function toSessions(dto: z.infer<typeof sessionsDtoSchema>): SessionItem[] {
  return dto.map((item) => ({ ...item }));
}
```

`Frontend/features/settings/contract/storage.ts`:

```ts
import { z } from "zod";

import type { StoragePreferences } from "../domain/settings";

export const storageDtoSchema = z.object({
  autoDownloadSizeLimit: z.number().int().min(1).max(500),
  maxLimitFileSize: z.number().int().min(1).max(500),
});

export const updateStorageSchema = storageDtoSchema.partial().refine(
  (value) => Object.values(value).some((field) => field !== undefined),
  { message: "At least one storage preference must be provided" },
);

export function toStoragePreferences(dto: z.infer<typeof storageDtoSchema>): StoragePreferences {
  return { ...dto };
}
```

`Frontend/features/settings/contract/inputs.ts`:

```ts
import { z } from "zod";

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(100).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{4,31}$/)
    .nullable()
    .optional(),
  bio: z.string().trim().max(70).nullable().optional(),
  phone: z.string().trim().regex(/^\+[1-9][0-9]{7,14}$/).nullable().optional(),
});

export const emailChangeSchema = z.object({ email: z.string().trim().toLowerCase().email() });
export const otpSchema = z.object({ code: z.string().regex(/^\d{6}$/) });
export const avatarSchema = z.object({ mediaId: z.string().uuid() });
export const userIdSchema = z.object({ userId: z.string().uuid() });
export const sessionIdSchema = z.object({ sessionId: z.string().uuid() });
```

- [ ] **Step 4: Implement the server gateway**

Create `Frontend/features/settings/server/gateway.ts`:

```ts
import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import { blockedUsersDtoSchema } from "../contract/blocks";
import { meDtoSchema } from "../contract/me";
import { privacyDtoSchema, updatePrivacySchema } from "../contract/privacy";
import { sessionsDtoSchema } from "../contract/sessions";
import { storageDtoSchema, updateStorageSchema } from "../contract/storage";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid settings response", error);
  }
}

export async function fetchMe(token: string) {
  return parse(meDtoSchema, await backendFetch<unknown>("/api/auth/me", { cache: "no-store", token }));
}

export async function fetchPrivacy(token: string) {
  return parse(privacyDtoSchema, await backendFetch<unknown>("/api/auth/me/privacy", { cache: "no-store", token }));
}

export async function fetchBlockedUsers(token: string) {
  return parse(blockedUsersDtoSchema, await backendFetch<unknown>("/api/auth/me/blocks", { cache: "no-store", token }));
}

export async function fetchSessions(token: string) {
  return parse(sessionsDtoSchema, await backendFetch<unknown>("/api/auth/sessions", { cache: "no-store", token }));
}

export async function fetchStorage(token: string) {
  return parse(storageDtoSchema, await backendFetch<unknown>("/api/auth/me/storage-preferences", { cache: "no-store", token }));
}

export async function patchProfile(token: string, body: unknown) {
  return parse(meDtoSchema, await backendFetch<unknown>("/api/auth/me", {
    cache: "no-store",
    method: "PATCH",
    token,
    body: JSON.stringify(body),
  }));
}

export async function patchPrivacy(token: string, body: unknown) {
  const input = updatePrivacySchema.parse(body);
  return parse(privacyDtoSchema, await backendFetch<unknown>("/api/auth/me/privacy", {
    cache: "no-store",
    method: "PATCH",
    token,
    body: JSON.stringify(input),
  }));
}

export async function blockUser(token: string, userId: string) {
  await backendFetchEnvelope<null>("/api/auth/me/blocks", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ userId }),
  });
}

export async function unblockUser(token: string, userId: string) {
  await backendFetchEnvelope<null>(`/api/auth/me/blocks/${userId}`, {
    cache: "no-store",
    method: "DELETE",
    token,
  });
}

export async function revokeSession(token: string, sessionId: string) {
  await backendFetchEnvelope<null>(`/api/auth/sessions/${sessionId}`, {
    cache: "no-store",
    method: "DELETE",
    token,
  });
}

export async function setAvatar(token: string, mediaId: string) {
  return parse(meDtoSchema, await backendFetch<unknown>("/api/auth/me/avatar", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ mediaId }),
  }));
}

export async function clearAvatar(token: string) {
  return parse(meDtoSchema, await backendFetch<unknown>("/api/auth/me/avatar", {
    cache: "no-store",
    method: "DELETE",
    token,
  }));
}

export async function requestEmailChange(token: string, email: string) {
  const { message } = await backendFetchEnvelope<null>("/api/auth/me/email-change", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ email }),
  });
  return message ?? "Verification code sent to the new email address.";
}

export async function verifyEmailChange(token: string, code: string) {
  await backendFetchEnvelope<null>("/api/auth/me/email-change/verify", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ code }),
  });
}

export async function patchStorage(token: string, body: unknown) {
  const input = updateStorageSchema.parse(body);
  return parse(storageDtoSchema, await backendFetch<unknown>("/api/auth/me/storage-preferences", {
    cache: "no-store",
    method: "PATCH",
    token,
    body: JSON.stringify(input),
  }));
}
```

`backendFetch` sets `Authorization` from its `token` option (`Frontend/shared/server/http.ts:38`), so every call above passes `token` explicitly and no feature code builds an `Authorization` header by hand.

- [ ] **Step 5: Implement cache, queries, and commands**

Create `Frontend/features/settings/server/cache.ts`:

```ts
import { revalidateTag } from "next/cache";

export const settingsCache = {
  tags: {
    all: (userId: string) => `settings:${userId}`,
  },
  invalidate: (userId: string) => revalidateTag(settingsCache.tags.all(userId)),
};
```

Create `Frontend/features/settings/server/queries.ts`:

```ts
import "server-only";

import { UnauthorizedError } from "@/shared/lib/errors";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { toBlockedUsers } from "../contract/blocks";
import { toPrivacySettings } from "../contract/privacy";
import { toSessions } from "../contract/sessions";
import { toStoragePreferences } from "../contract/storage";
import { toViewerSettings } from "../contract/me";
import type { SettingsSnapshot } from "../domain/settings";
import {
  fetchBlockedUsers,
  fetchMe,
  fetchPrivacy,
  fetchSessions,
  fetchStorage,
} from "./gateway";

export async function getSettingsSnapshot(): Promise<SettingsSnapshot> {
  await requireSession();
  const token = getAccessToken();
  if (!token) throw new UnauthorizedError();
  const [me, privacy, blockedUsers, sessions, storage] = await Promise.all([
    fetchMe(token),
    fetchPrivacy(token),
    fetchBlockedUsers(token),
    fetchSessions(token),
    fetchStorage(token),
  ]);
  return {
    viewer: toViewerSettings(me),
    privacy: toPrivacySettings(privacy),
    blockedUsers: toBlockedUsers(blockedUsers),
    sessions: toSessions(sessions),
    storage: toStoragePreferences(storage),
  };
}
```

`requireSession()` returns a `SessionUser` (`Frontend/shared/server/auth.ts:107-111`, `Frontend/shared/lib/session.ts:1-10`); the token comes from `getAccessToken()`. Do not assume `session.accessToken`.

Create `Frontend/features/settings/server/commands.ts`:

```ts
import "server-only";

import { clearSessionCookies } from "@/shared/server/auth";

import type { SettingsSnapshot } from "../domain/settings";
import {
  blockUser,
  clearAvatar,
  patchPrivacy,
  patchProfile,
  patchStorage,
  requestEmailChange,
  revokeSession,
  setAvatar,
  unblockUser,
  verifyEmailChange,
} from "./gateway";
import { settingsCache } from "./cache";

type CommandContext = { userId: string; accessToken: string };

export async function updateProfileCommand(
  ctx: CommandContext,
  input: unknown,
): Promise<SettingsSnapshot["viewer"]> {
  const result = await patchProfile(ctx.accessToken, input);
  settingsCache.invalidate(ctx.userId);
  return {
    id: result.id,
    email: result.email,
    displayName: result.displayName,
    username: result.username,
    bio: result.bio,
    phone: result.phone,
    avatarKey: result.avatarKey,
    avatarUrl: result.avatarUrl,
    avatarUrlExpiresAt: result.avatarUrlExpiresAt,
    pendingEmail: result.pendingEmail,
    emailVerifiedAt: result.emailVerifiedAt,
  };
}

export async function updatePrivacyCommand(ctx: CommandContext, input: unknown) {
  const result = await patchPrivacy(ctx.accessToken, input);
  settingsCache.invalidate(ctx.userId);
  return result;
}

export async function blockUserCommand(ctx: CommandContext, userId: string) {
  await blockUser(ctx.accessToken, userId);
  settingsCache.invalidate(ctx.userId);
}

export async function unblockUserCommand(ctx: CommandContext, userId: string) {
  await unblockUser(ctx.accessToken, userId);
  settingsCache.invalidate(ctx.userId);
}

export async function revokeSessionCommand(ctx: CommandContext, sessionId: string) {
  await revokeSession(ctx.accessToken, sessionId);
  settingsCache.invalidate(ctx.userId);
}

export async function setAvatarCommand(ctx: CommandContext, mediaId: string) {
  const result = await setAvatar(ctx.accessToken, mediaId);
  settingsCache.invalidate(ctx.userId);
  return result;
}

export async function clearAvatarCommand(ctx: CommandContext) {
  const result = await clearAvatar(ctx.accessToken);
  settingsCache.invalidate(ctx.userId);
  return result;
}

export async function requestEmailChangeCommand(ctx: CommandContext, email: string) {
  const message = await requestEmailChange(ctx.accessToken, email);
  settingsCache.invalidate(ctx.userId);
  return message;
}

export async function updateStorageCommand(ctx: CommandContext, input: unknown) {
  const result = await patchStorage(ctx.accessToken, input);
  settingsCache.invalidate(ctx.userId);
  return result;
}

export async function verifyEmailChangeCommand(ctx: CommandContext, code: string) {
  await verifyEmailChange(ctx.accessToken, code);
  clearSessionCookies();
  settingsCache.invalidate(ctx.userId);
}
```

- [ ] **Step 6: Implement actions**

Create one action file per surface with the same pattern. Example `Frontend/features/settings/actions/profile.ts`:

```ts
"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";

import { updateProfileSchema } from "../contract/inputs";
import type { ViewerSettings } from "../domain/settings";
import { updateProfileCommand } from "../server/commands";

export async function updateProfileAction(raw: unknown): Promise<ActionResult<ViewerSettings>> {
  const parsed = updateProfileSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid profile fields." } };
  }
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    return { ok: true, data: await updateProfileCommand({ userId: session.id, accessToken: token }, parsed.data) };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
```

Create analogous files with identical error handling:

- `actions/privacy.ts` → `updatePrivacyAction(raw)` using `updatePrivacySchema` and `updatePrivacyCommand`.
- `actions/blocks.ts` → `blockUserAction(userId)` and `unblockUserAction(userId)` using `userIdSchema` and the block/unblock commands.
- `actions/sessions.ts` → `revokeSessionAction(sessionId)` using `sessionIdSchema` and `revokeSessionCommand`.
- `actions/avatar.ts` → `setAvatarAction(mediaId)` and `clearAvatarAction()` using `avatarSchema`, `setAvatarCommand`, and `clearAvatarCommand`.
- `actions/email-change.ts` → `requestEmailChangeAction(raw)` and `verifyEmailChangeAction(raw)` using `emailChangeSchema`, `otpSchema`, and the email-change commands.
- `actions/storage.ts` → `updateStorageAction(raw)` using `updateStorageSchema` and the `updateStorageCommand` defined in Step 5.

- [ ] **Step 7: Run focused tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add Frontend/features/settings Frontend/tests/settings
git commit -m "feat(frontend): add settings contract server and actions"
```

---

### Task 6: Settings provider and root layout bootstrap

**Files:**
- Create: `Frontend/features/settings/client/settings-store.ts`
- Create: `Frontend/features/settings/client/use-settings.ts`
- Create: `Frontend/features/settings/ui/containers/settings-provider.tsx`
- Create: `Frontend/features/settings/index.ts`
- Create: `Frontend/features/settings/index.server.ts`
- Modify: `Frontend/app/layout.tsx`
- Create: `Frontend/tests/settings/provider.test.tsx`

**Interfaces:**
- Consumes: `SettingsSnapshot`, settings actions from Task 5.
- Produces: `SettingsProvider`, `useSettings`, `useSettingsActions`.

- [ ] **Step 1: Write failing provider test**

Create `Frontend/tests/settings/provider.test.tsx`:

```tsx
import { renderHook } from "@testing-library/react";

import { useSettings } from "@/features/settings/client/use-settings";
import { SettingsProvider } from "@/features/settings/ui/containers/settings-provider";

const snapshot = {
  viewer: {
    id: "u1",
    email: "user@example.com",
    displayName: "User",
    username: null,
    bio: null,
    phone: null,
    avatarKey: null,
    avatarUrl: null,
    avatarUrlExpiresAt: null,
    pendingEmail: null,
    emailVerifiedAt: null,
  },
  privacy: {
    profilePhotoVisibility: "everyone",
    lastSeenVisibility: "everyone",
    storiesVisibility: "everyone",
    readReceiptsEnabled: true,
  },
  blockedUsers: [],
  sessions: [],
  storage: { autoDownloadSizeLimit: 50, maxLimitFileSize: 50 },
};

describe("SettingsProvider", () => {
  it("exposes initial state without a module singleton", () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <SettingsProvider initial={snapshot}>{children}</SettingsProvider>
    );
    const { result } = renderHook(() => useSettings((state) => state.viewer), { wrapper });
    expect(result.current.displayName).toBe("User");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/provider.test.tsx`
Expected: FAIL with missing provider module.

- [ ] **Step 3: Implement the store factory**

Create `Frontend/features/settings/client/settings-store.ts`:

```ts
import { createStore } from "zustand";

import type {
  BlockedUser,
  PrivacySettings,
  SessionItem,
  SettingsSnapshot,
  StoragePreferences,
  ViewerSettings,
} from "../domain/settings";

export type SettingsState = SettingsSnapshot & {
  initialError: string | null;
  setViewer: (viewer: ViewerSettings) => void;
  setPrivacy: (privacy: PrivacySettings) => void;
  setBlockedUsers: (blockedUsers: BlockedUser[]) => void;
  setSessions: (sessions: SessionItem[]) => void;
  setStorage: (storage: StoragePreferences) => void;
  removeBlockedUser: (userId: string) => void;
  removeSession: (sessionId: string) => void;
};

export function createSettingsStore(initial: SettingsSnapshot, initialError: string | null = null) {
  return createStore<SettingsState>()((set) => ({
    ...initial,
    initialError,
    setViewer: (viewer) => set({ viewer }),
    setPrivacy: (privacy) => set({ privacy }),
    setBlockedUsers: (blockedUsers) => set({ blockedUsers }),
    setSessions: (sessions) => set({ sessions }),
    setStorage: (storage) => set({ storage }),
    removeBlockedUser: (userId) =>
      set((state) => ({ blockedUsers: state.blockedUsers.filter((item) => item.id !== userId) })),
    removeSession: (sessionId) =>
      set((state) => ({ sessions: state.sessions.filter((item) => item.id !== sessionId) })),
  }));
}
```

Create `Frontend/features/settings/client/use-settings.ts`:

```ts
"use client";

import { createContext, useContext } from "react";
import { useStore } from "zustand";

import type { createSettingsStore, SettingsState } from "./settings-store";

export type SettingsStore = ReturnType<typeof createSettingsStore>;

export const SettingsStoreContext = createContext<SettingsStore | null>(null);

export function useSettings<T>(selector: (state: SettingsState) => T): T {
  const store = useContext(SettingsStoreContext);
  if (!store) throw new Error("useSettings must be used inside SettingsProvider");
  return useStore(store, selector);
}
```

The `"use client"` directive is required because the root layout imports the feature barrel from a Server Component; without it Next treats `createContext` as server code and the build fails.

- [ ] **Step 4: Implement the provider container**

Create `Frontend/features/settings/ui/containers/settings-provider.tsx`:

```tsx
"use client";

import { useRef, type ReactNode } from "react";

import { createSettingsStore } from "../../client/settings-store";
import { SettingsStoreContext } from "../../client/use-settings";
import type { SettingsSnapshot } from "../../domain/settings";

export function SettingsProvider({
  initial,
  initialError = null,
  children,
}: {
  initial: SettingsSnapshot;
  initialError?: string | null;
  children: ReactNode;
}) {
  const ref = useRef<ReturnType<typeof createSettingsStore>>();
  if (!ref.current) ref.current = createSettingsStore(initial, initialError);
  return <SettingsStoreContext.Provider value={ref.current}>{children}</SettingsStoreContext.Provider>;
}
```

- [ ] **Step 5: Bootstrap in root layout**

Create the minimal client-safe barrel `Frontend/features/settings/index.ts` in this task so other layers import the feature only through its public API:

```ts
export { SettingsProvider } from "./ui/containers/settings-provider";
export { useSettings } from "./client/use-settings";
export type {
  BlockedUser,
  PrivacySettings,
  SessionItem,
  SettingsSnapshot,
  StoragePreferences,
  ViewerSettings,
} from "./domain/settings";
```

Task 7 extends this barrel with the action exports. Create `Frontend/features/settings/index.server.ts` here too:

```ts
export { getSettingsSnapshot } from "./server/queries";
```

Replace `Frontend/app/layout.tsx` with:

```tsx
import type { Metadata } from "next";
import localFont from "next/font/local";

import "./globals.css";
import { SettingsProvider, type SettingsSnapshot } from "@/features/settings";
import { getSettingsSnapshot } from "@/features/settings/index.server";
import { getSession } from "@/shared/server/auth";
import { Toaster } from "@/shared/ui/toaster";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});
export const metadata: Metadata = {
  title: "Mazrof Web",
  description:
    "Mazrof is a cloud-based mobile messaging app and website with a focus on security and speed.",
};

const fallbackSnapshot: SettingsSnapshot = {
  viewer: {
    id: "",
    email: "",
    displayName: "",
    username: null,
    bio: null,
    phone: null,
    avatarKey: null,
    avatarUrl: null,
    avatarUrlExpiresAt: null,
    pendingEmail: null,
    emailVerifiedAt: null,
  },
  privacy: {
    profilePhotoVisibility: "everyone",
    lastSeenVisibility: "everyone",
    storiesVisibility: "everyone",
    readReceiptsEnabled: true,
  },
  blockedUsers: [],
  sessions: [],
  storage: { autoDownloadSizeLimit: 50, maxLimitFileSize: 50 },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await getSession();
  let initial = fallbackSnapshot;
  let initialError: string | null = null;

  if (session) {
    try {
      initial = await getSettingsSnapshot();
    } catch {
      initialError = "Settings could not be loaded. Retry from the settings panel.";
    }
  }

  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <link rel="icon" href="/images/logo.jpg" />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <SettingsProvider initial={initial} initialError={initialError}>
          {children}
        </SettingsProvider>
        <Toaster />
      </body>
    </html>
  );
}
```

Anonymous sessions get safe defaults with no error; a settings-read failure keeps the shell renderable and lets the Settings container show the retry banner from `initialError`.

- [ ] **Step 6: Run the focused test**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/provider.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add Frontend/features/settings Frontend/app/layout.tsx Frontend/tests/settings/provider.test.tsx
git commit -m "feat(frontend): bootstrap settings provider"
```

---

### Task 7: Migrate profile, privacy, and storage UI

**Files:**
- Create: `Frontend/features/settings/ui/components/profile-form.tsx`
- Create: `Frontend/features/settings/ui/components/privacy-options.tsx`
- Create: `Frontend/features/settings/ui/components/storage-settings.tsx`
- Create: `Frontend/features/settings/ui/containers/settings-container.tsx`
- Modify: `Frontend/features/settings/index.ts` (extend, do not recreate)
- Modify: `Frontend/components/Settings/Settings.tsx`
- Modify: `Frontend/components/Settings/ProfileForm.tsx`
- Modify: `Frontend/components/Settings/RadioComponent.tsx`
- Modify: `Frontend/components/Settings/Storage.tsx`
- Update: `Frontend/tests/components/Setting/ProfileForm.test.tsx`
- Update: `Frontend/tests/components/Setting/RadioComponent.test.tsx`
- Update: `Frontend/tests/components/Setting/Storage.test.tsx`

**Interfaces:**
- Consumes: `SettingsProvider`, `updateProfileAction`, `updatePrivacyAction`, `updateStorageAction`.
- Produces: migrated panel components with no legacy store/service imports.

- [ ] **Step 1: Write failing component tests**

Replace `Frontend/tests/components/Setting/ProfileForm.test.tsx` with a test of the new presentational component (delete all legacy `@/services/Settings` and `@/store/settings` mocks first):

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ProfileForm } from "@/features/settings/ui/components/profile-form";

describe("ProfileForm", () => {
  it("submits the screen name as displayName without email or photo inputs", async () => {
    const onSave = jest.fn();
    render(
      <ProfileForm displayName="User" username="" bio="" phone="" onSave={onSave} />,
    );

    expect(screen.queryByLabelText(/email/i)).toBeNull();
    expect(screen.queryByLabelText(/photo/i)).toBeNull();

    const input = screen.getByLabelText("Screen name");
    await userEvent.clear(input);
    await userEvent.type(input, "Updated");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ displayName: "Updated" }));
  });
});
```

In `RadioComponent.test.tsx`, remove `"contacts"` from all cases and assert `everyone` and `nobody` only. In `Storage.test.tsx`, render the new `StorageSettings` component and assert its `onSave` callback receives `{ autoDownloadSizeLimit: 120 }` instead of mocking `updateProfile`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd Frontend && npm test -- --runInBand --silent tests/components/Setting/ProfileForm.test.tsx tests/components/Setting/RadioComponent.test.tsx tests/components/Setting/Storage.test.tsx`
Expected: FAIL because the new feature components do not exist yet.

- [ ] **Step 3: Extend the feature barrel with action exports**

Open `Frontend/features/settings/index.ts` created in Task 6 Step 5 and **prepend** these exports (keep the existing `SettingsProvider`, `useSettings`, and type exports below them unchanged — do not recreate the file):

```ts
export { updateProfileAction } from "./actions/profile";
export { updatePrivacyAction } from "./actions/privacy";
export { blockUserAction, unblockUserAction } from "./actions/blocks";
export { revokeSessionAction } from "./actions/sessions";
export { setAvatarAction, clearAvatarAction } from "./actions/avatar";
export { requestEmailChangeAction, verifyEmailChangeAction } from "./actions/email-change";
export { updateStorageAction } from "./actions/storage";
```

`Frontend/features/settings/index.server.ts` already exists from Task 6 and needs no change in this task.

- [ ] **Step 4: Implement presentational components**

Create `Frontend/features/settings/ui/components/profile-form.tsx` as a presentational component with props:

```tsx
export type ProfileFormProps = {
  displayName: string;
  username: string;
  bio: string;
  phone: string;
  onSave: (input: {
    displayName: string;
    username: string | null;
    bio: string | null;
    phone: string | null;
  }) => void;
};
```

It renders four labeled inputs and a Save button; all state lives in the container. Remove the email and photo inputs entirely. Map the “Screen name” label to `displayName`, and convert empty `username`, `bio`, and `phone` values to `null` before calling `onSave` so the backend validation accepts them as clear operations.

Create `privacy-options.tsx` with props `{ privacy, onUpdate }` and exactly two options (`everyone`, `nobody`) for photo, last seen, and stories, plus a boolean read-receipts checkbox. Do not render `"contacts"`.

Create `storage-settings.tsx` with props `{ storage, onSave }` and two range inputs bounded 1–500.

- [ ] **Step 5: Implement the container and swap the legacy mount**

Create `Frontend/features/settings/ui/containers/settings-container.tsx`:

```tsx
"use client";

import { useState } from "react";

import {
  updatePrivacyAction,
  updateProfileAction,
  updateStorageAction,
  useSettings,
} from "@/features/settings";

import { PrivacyOptions } from "../components/privacy-options";
import { ProfileForm } from "../components/profile-form";
import { StorageSettings } from "../components/storage-settings";

export function SettingsContainer() {
  const viewer = useSettings((state) => state.viewer);
  const privacy = useSettings((state) => state.privacy);
  const storage = useSettings((state) => state.storage);
  const initialError = useSettings((state) => state.initialError);
  const setViewer = useSettings((state) => state.setViewer);
  const setPrivacy = useSettings((state) => state.setPrivacy);
  const setStorage = useSettings((state) => state.setStorage);
  const [error, setError] = useState<string | null>(initialError);

  return (
    <div className="w-full bg-white p-4 text-lg text-black dark:bg-black dark:text-white md:w-2/3 lg:w-1/3">
      {error ? <p role="alert">{error}</p> : null}
      <ProfileForm
        displayName={viewer.displayName}
        username={viewer.username ?? ""}
        bio={viewer.bio ?? ""}
        phone={viewer.phone ?? ""}
        onSave={async (input) => {
          const result = await updateProfileAction(input);
          if (result.ok) setViewer(result.data);
          else setError(result.error.message);
        }}
      />
      <PrivacyOptions
        privacy={privacy}
        onUpdate={async (input) => {
          const result = await updatePrivacyAction(input);
          if (result.ok) setPrivacy(result.data);
          else setError(result.error.message);
        }}
      />
      <StorageSettings
        storage={storage}
        onSave={async (input) => {
          const result = await updateStorageAction(input);
          if (result.ok) setStorage(result.data);
          else setError(result.error.message);
        }}
      />
    </div>
  );
}
```

In `Frontend/app/page.tsx`, replace `import Settings from "@/components/Settings/Settings";` with `import { SettingsContainer } from "@/features/settings/ui/containers/settings-container";` and replace `<Settings />` with `<SettingsContainer />`.

Leave the old `components/Settings/Settings.tsx` file on disk until Task 10 deletes it.

- [ ] **Step 6: Run focused component tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/components/Setting`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add Frontend/features/settings Frontend/app/page.tsx Frontend/tests/components/Setting
git commit -m "feat(frontend): migrate profile privacy and storage settings"
```

---

### Task 8: Migrate avatar and email-change UI

**Files:**
- Modify: `Frontend/shared/server/http.ts` (add the presigned PUT helper)
- Modify: `Frontend/features/settings/actions/avatar.ts` (add `uploadAvatarAction`)
- Create: `Frontend/features/settings/ui/components/avatar-picker.tsx`
- Create: `Frontend/features/settings/ui/components/email-change-form.tsx`
- Modify: `Frontend/features/settings/ui/containers/settings-container.tsx`
- Modify: `Frontend/features/settings/index.ts` (export `uploadAvatarAction`)
- Update: `Frontend/tests/components/Auth/Verification.test.tsx`
- Create: `Frontend/tests/settings/avatar.test.tsx`

**Interfaces:**
- Consumes: `backendFetch`, `backendFetchEnvelope`, the new `putToExternalUrl` helper in `shared/server/http.ts`, and `setAvatarCommand`.
- Produces: `uploadAvatarAction(file: File)`, `clearAvatarAction`, `requestEmailChangeAction`, `verifyEmailChangeAction`.
- The presigned PUT goes to an external signed URL, not the application backend. Raw `fetch` is still confined to `shared/server/http.ts`, so the helper lives there and the server action calls it; no `app/api` route is added.

- [ ] **Step 1: Write failing avatar action test**

Create `Frontend/tests/settings/avatar.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";

import { AvatarPicker } from "@/features/settings/ui/components/avatar-picker";

const viewer = {
  id: "u1",
  email: "user@example.com",
  displayName: "User",
  username: null,
  bio: null,
  phone: null,
  avatarKey: "media/u1/m1.png",
  avatarUrl: "https://cdn.example/avatar.png",
  avatarUrlExpiresAt: "2026-01-01T01:00:00.000Z",
  pendingEmail: null,
  emailVerifiedAt: null,
};

describe("avatar picker", () => {
  it("shows the signed avatar URL and exposes upload/clear controls", () => {
    render(<AvatarPicker viewer={viewer} onUpload={async () => undefined} onClear={async () => undefined} />);
    expect(screen.getByAltText("Profile avatar")).toHaveAttribute("src", viewer.avatarUrl);
    expect(screen.getByLabelText("Upload avatar")).toBeTruthy();
    expect(screen.getByRole("button", { name: /remove avatar/i })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/avatar.test.tsx`
Expected: FAIL with missing avatar picker.

- [ ] **Step 3: Add the presigned PUT helper and implement the upload action**

In `Frontend/shared/server/http.ts`, append this helper (it is the only presigned PUT that uses raw `fetch`, so the boundary rule stays intact):

```ts
export async function putToExternalUrl(
  url: string,
  init: { headers?: HeadersInit; body: ArrayBuffer },
): Promise<void> {
  const response = await fetch(url, { ...init, method: "PUT", cache: "no-store" });
  if (!response.ok) {
    throw new HttpError("HTTP_ERROR", `Upload failed with status ${response.status}`, response.status);
  }
}
```

`HttpError` is already imported at the top of `shared/server/http.ts`.

Add to `Frontend/features/settings/actions/avatar.ts`:

```ts
"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, requireSession } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope, putToExternalUrl } from "@/shared/server/http";

import type { ViewerSettings } from "../domain/settings";
import { clearAvatarCommand, setAvatarCommand } from "../server/commands";

type UploadTicket = {
  mediaId: string;
  uploadUrl: string;
  headers: Record<string, string>;
};

export async function uploadAvatarAction(file: File): Promise<ActionResult<ViewerSettings>> {
  try {
    const session = await requireSession();
    const token = getAccessToken();
    if (!token) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
    if (!file.type.startsWith("image/")) {
      return { ok: false, error: { code: "VALIDATION", message: "Avatar must be an image." } };
    }

    const ticket = await backendFetch<UploadTicket>("/api/media/uploads", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify({ contentType: file.type, sizeBytes: file.size }),
    });

    await putToExternalUrl(ticket.uploadUrl, {
      headers: { ...ticket.headers, "Content-Type": file.type },
      body: await file.arrayBuffer(),
    });

    await backendFetchEnvelope<null>(`/api/media/${ticket.mediaId}/finalize`, {
      cache: "no-store",
      token,
      method: "POST",
    });

    const me = await setAvatarCommand({ userId: session.id, accessToken: token }, ticket.mediaId);
    return { ok: true, data: me };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
```

Add `export { uploadAvatarAction } from "./actions/avatar";` to `Frontend/features/settings/index.ts` in this task (Task 7 only exported `setAvatarAction` and `clearAvatarAction`, which existed then).

- [ ] **Step 4: Implement avatar and email-change components**

Create `avatar-picker.tsx`:

```tsx
"use client";

import type { ViewerSettings } from "../../domain/settings";

export function AvatarPicker({
  viewer,
  onUpload,
  onClear,
}: {
  viewer: ViewerSettings;
  onUpload: (file: File) => Promise<void>;
  onClear: () => Promise<void>;
}) {
  return (
    <section aria-label="Avatar">
      {viewer.avatarUrl ? <img src={viewer.avatarUrl} alt="Profile avatar" width={96} height={96} /> : null}
      <label>
        Upload avatar
        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onUpload(file);
          }}
        />
      </label>
      {viewer.avatarKey ? <button onClick={() => void onClear()}>Remove avatar</button> : null}
    </section>
  );
}
```

Create `email-change-form.tsx` with props `{ pendingEmail, onSubmit, onVerify }`, one email input, one six-digit OTP input, and buttons gated by `pendingEmail`.

In `settings-container.tsx`, add imports for `uploadAvatarAction`, `clearAvatarAction`, `requestEmailChangeAction`, `verifyEmailChangeAction`, and render `AvatarPicker` and `EmailChangeForm`; update `viewer` from successful results and show errors in the existing `error` state. After `verifyEmailChangeAction` succeeds, call `window.location.assign("/login?emailChanged=1")`.

- [ ] **Step 5: Update verification test**

In `Frontend/tests/components/Auth/Verification.test.tsx`, add a case asserting that the email-change flow uses `verifyEmailChangeAction` and redirects to `/login?emailChanged=1` instead of `/`.

- [ ] **Step 6: Run focused tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/avatar.test.tsx tests/components/Auth/Verification.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add Frontend/shared/server/http.ts Frontend/features/settings Frontend/tests/settings/avatar.test.tsx Frontend/tests/components/Auth/Verification.test.tsx
git commit -m "feat(frontend): migrate avatar and email change UI"
```

---

### Task 9: Migrate block and devices UI

**Files:**
- Create: `Frontend/features/settings/client/ui-state.ts` (UI-only page/attribute stores)
- Create: `Frontend/features/settings/ui/components/blocked-users.tsx`
- Create: `Frontend/features/settings/ui/components/devices-list.tsx`
- Modify: `Frontend/features/settings/ui/containers/settings-container.tsx`
- Modify: `Frontend/components/Settings/Block.tsx`
- Modify: `Frontend/components/Settings/Devices.tsx`
- Create: `Frontend/tests/settings/blocks.test.tsx`
- Create: `Frontend/tests/settings/sessions.test.tsx`

**Interfaces:**
- Consumes: `blockedUsers`, `sessions` from provider; `unblockUserAction`, `revokeSessionAction`.
- Produces: presentational block/devices panels with no hardcoded `blockerID=1`.

- [ ] **Step 1: Write failing tests**

Create `Frontend/tests/settings/blocks.test.tsx`:

```tsx
jest.mock("@/features/settings/actions/blocks", () => ({
  unblockUserAction: jest.fn().mockResolvedValue({ ok: false, error: { code: "HTTP_ERROR", message: "Failed" } }),
}));

describe("blocked users", () => {
  it("does not remove a row when unblock fails", async () => {
    const { render, screen, fireEvent } = await import("@testing-library/react");
    const { BlockedUsers } = await import("@/features/settings/ui/components/blocked-users");
    const onRemove = jest.fn();
    render(
      <BlockedUsers
        blockedUsers={[{ id: "u2", username: "blocked", displayName: "Blocked", avatarKey: null, blockedAt: "2026-01-01T00:00:00.000Z" }]}
        onUnblock={async (id) => {
          const result = await (await import("@/features/settings/actions/blocks")).unblockUserAction(id);
          if (result.ok) onRemove(id);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /unblock/i }));
    await Promise.resolve();
    expect(onRemove).not.toHaveBeenCalled();
  });
});
```

Create `sessions.test.tsx` asserting the session with `current: true` renders “This device” and its revoke button is disabled.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/blocks.test.tsx tests/settings/sessions.test.tsx`
Expected: FAIL with missing components.

- [ ] **Step 3: Implement presentational components**

Create `blocked-users.tsx` with props `{ blockedUsers, onUnblock }`, rendering `displayName`, `username`, `blockedAt`, and an Unblock button. It never imports services or stores.

Create `devices-list.tsx` with props `{ sessions, onRevoke }`, rendering each session and disabling the revoke button when `session.current` is true.

Create `Frontend/features/settings/client/ui-state.ts` by moving the `useSettingsPageType` and `useWhoCanAttributes` `create(...)` definitions verbatim from `Frontend/store/settings.ts` (types still come from `@/types/settings`). These are UI-only navigation/draft stores, so module-level Zustand stores are acceptable here; the factory + provider rule applies only to server-hydrated settings data. Update `Block.tsx` and `Devices.tsx` to import `useSettingsPageType` from `@/features/settings/client/ui-state`.

- [ ] **Step 4: Wire into container**

In `settings-container.tsx`, read `blockedUsers` and `sessions` from the provider and pass callbacks that call `unblockUserAction` / `revokeSessionAction`; on success call `removeBlockedUser` / `removeSession` from the provider only for `result.ok`.

- [ ] **Step 5: Run focused tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/blocks.test.tsx tests/settings/sessions.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/settings Frontend/tests/settings
git commit -m "feat(frontend): migrate blocks and devices settings"
```

---

### Task 10: Fix upload gating and migrate remaining store consumers

**Files:**
- Modify: `Frontend/components/Chats/InputMessage/UploadFileOptions.tsx`
- Modify: `Frontend/components/Chats/InputMessage/UploadingAlert.tsx`
- Modify: `Frontend/components/SideBar/SideBar.tsx`
- Modify: `Frontend/components/SideBar/ChatsSearchBar.tsx`
- Modify: `Frontend/components/Settings/Nav.tsx`
- Modify: `Frontend/components/Settings/Logout.tsx`
- Modify: `Frontend/components/Settings/UpdateProfile.tsx`
- Modify: `Frontend/components/Settings/ShowProfileInfo.tsx`
- Modify: `Frontend/components/Settings/DisplayInfoList.tsx`
- Modify: `Frontend/components/Settings/PersonalSettings.tsx`
- Modify: `Frontend/components/Settings/SettingsOptions.tsx`
- Modify: `Frontend/components/Settings/PrivacySecurity.tsx`
- Modify: `Frontend/components/Settings/Privacy.tsx`
- Delete: `Frontend/components/Settings/Settings.tsx`
- Delete: `Frontend/store/settings.ts`
- Delete: `Frontend/services/Settings/index.ts`
- Update: `Frontend/tests/components/InputMessage/UploadFileOptions.test.tsx`
- Update: `Frontend/tests/components/SideBar/SideBar.test.tsx`
- Update: `Frontend/tests/components/Setting/Logout.test.tsx`
- Update: `Frontend/tests/components/Setting/PrivacySecurity.test.tsx`
- Update: `Frontend/tests/components/Setting/SettingsOptions.test.tsx`
- Update: `Frontend/tests/components/Setting/ShowProfileInfo.test.tsx`
- Update: `Frontend/tests/components/Setting/DisplayInfoList.test.tsx`
- Create: `Frontend/tests/settings/upload-gate.test.tsx`

**Interfaces:**
- Consumes: `useSettings` from `@/features/settings`.
- Produces: zero active imports of `@/store/settings` or `@/services/Settings`.

- [ ] **Step 1: Write the stale-snapshot regression test**

Create `Frontend/tests/settings/upload-gate.test.tsx`:

```tsx
jest.mock("@/features/settings", () => ({
  useSettings: (selector: (state: unknown) => unknown) =>
    selector({ storage: { autoDownloadSizeLimit: 20, maxLimitFileSize: 20 } }),
}));

describe("upload gate", () => {
  it("uses the provider value on the first selection", async () => {
    const { canUpload } = await import("@/features/settings/client/upload-gate");
    expect(canUpload(30 * 1024 * 1024, 20)).toBe(false);
    expect(canUpload(10 * 1024 * 1024, 20)).toBe(true);
  });
});
```

Create `Frontend/features/settings/client/upload-gate.ts`:

```ts
export function canUpload(sizeBytes: number, maxLimitFileSizeMb: number): boolean {
  return sizeBytes <= maxLimitFileSizeMb * 1024 * 1024;
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/upload-gate.test.tsx`
Expected: FAIL with missing `upload-gate` module.

- [ ] **Step 3: Implement and run the test**

The file from Step 1 is the implementation. Run the same command again; expected PASS.

- [ ] **Step 4: Rewrite UploadFileOptions legacy read**

In `Frontend/components/Chats/InputMessage/UploadFileOptions.tsx`, remove imports of `getProfile`, `useSettings` from `@/store/settings`, `useWhoAmI`, `router`, and legacy response types. Add:

```tsx
import { canUpload } from "@/features/settings/client/upload-gate";
import { useSettings } from "@/features/settings";
```

Replace `getSettings` and `filesChecks` with:

```tsx
  const maxLimitFileSize = useSettings((state) => state.storage.maxLimitFileSize);
  const filesChecks = (file: File | undefined) => {
    if (file && canUpload(file.size, maxLimitFileSize)) {
      convertFileToImageVideo(file, setFileType, setUrl, setIsOpenAlert);
      setUploadedFile(file);
    } else {
      setIsMaxSize(true);
      setIsOpenAlert(true);
    }
  };
```

Update `handleOnChooseCompress` and `handleOnChooseFile` to call `filesChecks` synchronously after the file is available.

- [ ] **Step 5: Migrate remaining store consumers**

`Frontend/store/settings.ts` exports three hooks; deleting the file requires replacing all three:

1. `useSettings` → `useSettings` from `@/features/settings`. There is no `state.settings` key in the new store, so every selector must read `state.viewer`, `state.storage`, or `state.privacy`.
2. `useSettingsPageType` and `useWhoCanAttributes` already live in `Frontend/features/settings/client/ui-state.ts` from Task 9. Update the remaining imports to `@/features/settings/client/ui-state`; do not recreate the stores here.
3. Replace legacy `SettingsObject` fields with the new selector targets:

- `SettingsObject.photo` → `viewer.avatarUrl`
- `SettingsObject.screenName` → `viewer.displayName`
- `SettingsObject.email` → `viewer.email`
- `SettingsObject.profilePicVisibility` → `privacy.profilePhotoVisibility`
- `SettingsObject.storyVisibility` → `privacy.storiesVisibility`
- `SettingsObject.readReceiptsEnabled` → `privacy.readReceiptsEnabled`
- `SettingsObject.autoDownloadSizeLimit` / `maxLimitFileSize` → `storage.*`

The full consumer set (verify with the `rg` command in Step 6) includes `components/Settings/{PersonalSettings,SettingsOptions,PrivacySecurity,Privacy,Nav,Logout,UpdateProfile,ShowProfileInfo,DisplayInfoList}` and their tests, plus the sidebar and upload components already listed.

- [ ] **Step 6: Delete dead legacy files**

Run: `cd Frontend && rg -n "@/store/settings|@/services/Settings" app components features lib shared store utils tests`
Expected: no runtime matches except tests being updated in this task. Then delete `Frontend/components/Settings/Settings.tsx` (the old root-mount shell, now unused), `Frontend/store/settings.ts`, and `Frontend/services/Settings/index.ts`.

- [ ] **Step 7: Update tests**

In `UploadFileOptions.test.tsx`, replace the `getProfile` mock with a `useSettings` mock returning `{ storage: { maxLimitFileSize: 20 } }` and remove assertions about `{status:"sucess"}`. In `SideBar.test.tsx`, replace the store mock with the feature provider mock. In `ShowProfileInfo.test.tsx` and `DisplayInfoList.test.tsx`, replace `@/store/settings` mocks with `@/features/settings` mocks selecting `viewer` fields.

- [ ] **Step 8: Run focused tests**

Run: `cd Frontend && npm test -- --runInBand --silent tests/settings/upload-gate.test.tsx tests/components/InputMessage/UploadFileOptions.test.tsx tests/components/SideBar/SideBar.test.tsx tests/components/Setting/Logout.test.tsx tests/components/Setting/PrivacySecurity.test.tsx tests/components/Setting/SettingsOptions.test.tsx tests/components/Setting/ShowProfileInfo.test.tsx tests/components/Setting/DisplayInfoList.test.tsx`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add Frontend/components/Chats/InputMessage/UploadFileOptions.tsx Frontend/components/Chats/InputMessage/UploadingAlert.tsx Frontend/components/SideBar/SideBar.tsx Frontend/components/SideBar/ChatsSearchBar.tsx Frontend/components/Settings/Nav.tsx Frontend/components/Settings/Logout.tsx Frontend/components/Settings/UpdateProfile.tsx Frontend/components/Settings/ShowProfileInfo.tsx Frontend/components/Settings/DisplayInfoList.tsx Frontend/components/Settings/PersonalSettings.tsx Frontend/components/Settings/SettingsOptions.tsx Frontend/components/Settings/PrivacySecurity.tsx Frontend/components/Settings/Privacy.tsx Frontend/tests/settings/upload-gate.test.tsx Frontend/tests/components/InputMessage/UploadFileOptions.test.tsx Frontend/tests/components/SideBar/SideBar.test.tsx Frontend/tests/components/Setting/Logout.test.tsx Frontend/tests/components/Setting/PrivacySecurity.test.tsx Frontend/tests/components/Setting/SettingsOptions.test.tsx Frontend/tests/components/Setting/ShowProfileInfo.test.tsx Frontend/tests/components/Setting/DisplayInfoList.test.tsx
git rm -- Frontend/components/Settings/Settings.tsx Frontend/store/settings.ts Frontend/services/Settings/index.ts
git commit -m "feat(frontend): finish settings store migration"
```

---

### Task 11: Cypress, docs, and full verification

**Files:**
- Modify: `Frontend/cypress/e2e/ui/settings.spec.cy.ts`
- Modify: `Frontend/docs/superpowers/follow-ups.md`
- Modify: `Frontend/docs/superpowers/remaining-audit-findings.md`
- Modify: `backend/README.md` (final API table review)

**Interfaces:**
- Consumes: all previous tasks.
- Produces: green backend and frontend gates; updated backlog status.

- [ ] **Step 1: Update Cypress settings spec**

In `Frontend/cypress/e2e/ui/settings.spec.cy.ts`, remove assertions for `screenName`, `"contacts"`, and immediate email persistence. Replace them with assertions that:

- `displayName` saves through the profile form.
- privacy radios offer only `everyone` and `nobody`.
- storage sliders persist via the new preferences UI.
- email change shows the verification form and redirects to `/login?emailChanged=1` after a mocked `204`.

- [ ] **Step 2: Update backlog docs**

In `Frontend/docs/superpowers/follow-ups.md`, add a row under Section 5 recording that settings/profile/privacy/blocks/devices/avatar/email-change/storage are now backend-integrated. Do not close rows `#51`, `#91-96`, or `#106` unless this slice explicitly covered them.

In `Frontend/docs/superpowers/remaining-audit-findings.md`, append a status note that C1 and the settings portion of the architecture findings are resolved by this slice, while C2–C5 and the remaining Important/Minor rows stay open.

- [ ] **Step 3: Run backend verify**

Run: `cd backend && npm run verify`
Expected: PASS. Then start the API and smoke-test each new endpoint with one success and one error path: `GET`/`PATCH /api/auth/me/storage-preferences` (valid patch and `501`), `POST /api/auth/me/email-change` plus `POST /api/auth/me/email-change/verify` (valid OTP and wrong OTP), `POST`/`DELETE /api/auth/me/avatar` (ready owned image and a pending/foreign `mediaId`), and `GET`/`PATCH /api/auth/me` (signed fields present and unauthenticated request rejected). Stop the API and clean up any temporary users afterward.

- [ ] **Step 4: Run frontend gates in order**

Run each from `Frontend/`:

```bash
npm test -- --runInBand --silent
npm run lint
npm run typecheck
npm run lint:full
npm run typecheck:full
npm run format:check
npm run build
```

Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/cypress/e2e/ui/settings.spec.cy.ts Frontend/docs/superpowers/follow-ups.md Frontend/docs/superpowers/remaining-audit-findings.md backend/README.md
git commit -m "docs: finalize settings integration verification"
```
