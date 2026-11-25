# Whole-Codebase Quality Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resolve every finding in `docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md` through small, tested, reviewable changes that deepen module seams without adding dependencies.

**Architecture:** Work stage by stage from the highest-risk correctness seams outward: atomic auth consumption, truthful API/OpenAPI contracts, config assembly, lifecycle/observability, then web/domain/data seams in messages, notifications, E2EE, media, and errors. Each task ships standalone and ends with a green narrow test run; stage boundaries run the full verification suite.

**Tech Stack:** Node 24, TypeScript 7.0.2, ESM, Express 5, Inversify 8, Drizzle ORM with PostgreSQL 18, Redis, BullMQ, Passport, Zod, Pino, Vitest with Supertest, Biome.

**Spec:** `docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md`

## Global Constraints

- No new runtime or development dependencies.
- Preserve environment variable names; update `.env.example`, `README.md`, and `src/types/env.d.ts` together when config changes.
- Preserve the single JSON response envelope and the shared `requestId` source.
- `ErrorMapper` remains the only place that chooses HTTP status codes.
- Raw `pg.Pool` remains reserved for health checks and migration tooling.
- Modules depend on `core`, never on another feature module's data layer.
- Behavior stays in classes with constructor injection; declarative values and framework callbacks are the only module-level functions.
- Use `@/...` aliases and explicit `.js` extensions in relative ESM imports.
- Biome style: single quotes, semicolons, trailing commas, two-space indentation, 100-character lines, organized imports.
- Auth/security changes are narrow adapters with concurrency tests, not broad rewrites.
- Intentional behavior changes are limited to §6 of the spec and must have a regression test.

## Review Focus

- Concurrent password reset or MFA challenge replay must consume exactly once — Task 1 adds two concurrency tests.
- A non-web target registered under `NOTIFICATION_PROVIDER=webpush` must not be decoded as a Web Push subscription — Task 7 adds a container-level and an API-level test.
- A nested Express route must retain its canonical metric label — Task 4 adds a nested-router label test.
- Failed initialization or one failing `dispose()` must not leak modules, pools, Redis, or S3 clients — Tasks 4 and 9 add all-settled lifecycle tests.
- An allowed media content type without an extension must fail at boot, not at first insert — Task 9 adds a config-policy test.

---

### Task 1: Make auth single-use checks atomic and schemas truthful (A1, A2, A3, A8)

**Files:**
- Modify: `src/modules/auth/logic/ports/password-reset.repository.ts`
- Modify: `src/modules/auth/data/postgres-password-reset.repository.ts`
- Modify: `src/modules/auth/logic/password-reset.service.ts`
- Modify: `src/modules/auth/logic/ports/mfa.repository.ts`
- Modify: `src/modules/auth/data/postgres-mfa.repository.ts`
- Modify: `src/modules/auth/logic/mfa.service.ts`
- Modify: `src/modules/auth/web/dto/auth.schemas.ts`
- Modify: `src/modules/auth/web/passport/totp.strategy.ts`
- Modify: `src/modules/auth/web/routes/auth.router.ts`
- Modify: `src/modules/auth/logic/token.service.ts`
- Modify: `src/modules/auth/logic/ports/refresh-token.repository.ts`
- Modify: `src/modules/auth/data/postgres-refresh-token.repository.ts`
- Test: `tests/unit/auth/password-reset-claim.test.ts`
- Test: `tests/unit/auth/token-service.test.ts`
- Test: `tests/unit/auth/mfa-challenge-adapter.test.ts`
- Test: `tests/integration/auth/mfa-flow.test.ts`
- Test: `tests/unit/auth/verify-mfa-schema.test.ts`
- Test: `tests/integration/auth/mfa-rate-limit-order.test.ts`

**Interfaces:**
- Consumes: existing `PasswordResetRepository`, `MfaRepository`, `CaptchaService`, and Passport strategies.
- Produces:
  - `claimResetToken(userId: string, tokenHash: string): Promise<PasswordResetClaimResult | null>`
  - `recordFailureOrConsumeChallenge(input: MfaAttemptInput): Promise<MfaAttemptResult>`
  - `verifyMfaSchema` with required `challengeToken: string`.

- [ ] **Step 1: Write the failing password-reset concurrency test**

```ts
// tests/unit/auth/password-reset-claim.test.ts
import { describe, expect, it, vi } from 'vitest';

describe('PasswordResetService.reset (A1)', () => {
  it('lets only one of two concurrent claims change the password', async () => {
    const repository = {
      findByTokenHash: vi.fn().mockResolvedValue({ userId: 'user-1', expiresAt: new Date(Date.now() + 60_000) }),
      claimResetToken: vi
        .fn()
        .mockResolvedValueOnce({ userId: 'user-1' })
        .mockResolvedValueOnce(null),
      markTokenUsed: vi.fn(),
    };
    const users = { updatePasswordAndBumpSession: vi.fn().mockResolvedValue(undefined) };
    const tokens = { revokeAllForUser: vi.fn().mockResolvedValue(undefined) };
    const service = new PasswordResetService(repository as never, users as never, tokens as never);

    const results = await Promise.allSettled([
      service.reset('raw-token', 'NewPassword123!'),
      service.reset('raw-token', 'NewPassword123!'),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(repository.claimResetToken).toHaveBeenCalledTimes(2);
    expect(users.updatePasswordAndBumpSession).toHaveBeenCalledTimes(1);
    expect(repository.markTokenUsed).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to confirm it fails**

Run: `npx vitest run tests/unit/auth/password-reset-claim.test.ts`
Expected: FAIL because `claimResetToken` is not part of the repository port and `reset()` still calls `markTokenUsed`.

- [ ] **Step 3: Replace the reset consumption flow with one conditional claim**

```ts
// src/modules/auth/logic/ports/password-reset.repository.ts
export interface PasswordResetClaimResult {
  userId: string;
}

export interface PasswordResetRepository {
  findByTokenHash(tokenHash: string): Promise<PasswordResetLookupRecord | null>;
  claimResetToken(userId: string, tokenHash: string): Promise<PasswordResetClaimResult | null>;
  create(input: CreatePasswordResetInput): Promise<void>;
}
```

```ts
// src/modules/auth/data/postgres-password-reset.repository.ts
async claimResetToken(userId: string, tokenHash: string): Promise<PasswordResetClaimResult | null> {
  const rows = await this.db
    .update(passwordResetTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.userId, userId),
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date()),
      ),
    )
    .returning({ userId: passwordResetTokens.userId });

  return rows[0] ?? null;
}
```

```ts
// src/modules/auth/logic/password-reset.service.ts
const claim = await this.repository.claimResetToken(found.userId, tokenHash);
if (!claim) {
  throw new InvalidResetTokenException();
}
await this.users.updatePasswordAndBumpSession(claim.userId, passwordHash);
await this.tokens.revokeAllForUser(claim.userId);
```

- [ ] **Step 4: Write the failing MFA adapter and DTO tests**

```ts
// tests/unit/auth/mfa-challenge-adapter.test.ts
import { describe, expect, it, vi } from 'vitest';

describe('MfaService challenge consumption (A2)', () => {
  it('accepts only the first correct concurrent code', async () => {
    const repository = {
      recordFailureOrConsumeChallenge: vi
        .fn()
        .mockResolvedValueOnce({ outcome: 'consumed' })
        .mockResolvedValueOnce({ outcome: 'already-consumed' }),
      findChallenge: vi.fn().mockResolvedValue({ challengeId: 'challenge-1', userId: 'user-1' }),
    };
    const service = new MfaService(repository as never, {} as never, {} as never);

    const results = await Promise.allSettled([
      service.verifyChallenge('challenge-1', '123456'),
      service.verifyChallenge('challenge-1', '123456'),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(repository.recordFailureOrConsumeChallenge).toHaveBeenCalledTimes(2);
  });
});
```

```ts
// tests/unit/auth/verify-mfa-schema.test.ts
import { describe, expect, it } from 'vitest';
import { verifyMfaSchema } from '@/modules/auth/web/dto/auth.schemas.js';

describe('verifyMfaSchema (A3)', () => {
  it('rejects a missing challenge token at validation time', () => {
    const result = verifyMfaSchema.safeParse({ code: '123456' });
    expect(result.success).toBe(false);
  });
});
```

- [ ] **Step 5: Run the MFA tests to confirm they fail**

Run: `npx vitest run tests/unit/auth/mfa-challenge-adapter.test.ts tests/unit/auth/verify-mfa-schema.test.ts`
Expected: FAIL because the conditional adapter does not exist and `challengeToken` is optional.

- [ ] **Step 6: Replace split MFA consumption with one conditional adapter**

```ts
// src/modules/auth/logic/ports/mfa.repository.ts
export type MfaAttemptResult =
  | { outcome: 'consumed' }
  | { outcome: 'invalid' }
  | { outcome: 'locked' }
  | { outcome: 'already-consumed' }
  | { outcome: 'expired' };

export interface MfaAttemptInput {
  challengeId: string;
  codeHash: string;
  maxAttempts: number;
}

recordFailureOrConsumeChallenge(input: MfaAttemptInput): Promise<MfaAttemptResult>;
```

```ts
// src/modules/auth/data/postgres-mfa.repository.ts
async recordFailureOrConsumeChallenge(input: MfaAttemptInput): Promise<MfaAttemptResult> {
  return this.db.transaction(async (tx) => {
    const [challenge] = await tx
      .select()
      .from(mfaChallenges)
      .where(eq(mfaChallenges.id, input.challengeId))
      .for('update');
    if (!challenge || challenge.consumedAt !== null || challenge.expiresAt <= new Date()) {
      return { outcome: challenge?.consumedAt ? 'already-consumed' : 'expired' };
    }
    if (challenge.attempts >= input.maxAttempts) {
      return { outcome: 'locked' };
    }
    const valid = await this.verifier.verify(input.codeHash, challenge.codeHash);
    if (!valid) {
      await tx
        .update(mfaChallenges)
        .set({ attempts: challenge.attempts + 1 })
        .where(eq(mfaChallenges.id, input.challengeId));
      return { outcome: 'invalid' };
    }
    const [consumed] = await tx
      .update(mfaChallenges)
      .set({ consumedAt: new Date() })
      .where(and(eq(mfaChallenges.id, input.challengeId), isNull(mfaChallenges.consumedAt)))
      .returning({ id: mfaChallenges.id });
    return consumed ? { outcome: 'consumed' } : { outcome: 'already-consumed' };
  });
}
```

```ts
// src/modules/auth/web/dto/auth.schemas.ts
export const verifyMfaSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  challengeToken: z.string().min(1),
});
```

- [ ] **Step 7: Pin protected-MFA middleware order before changing it**

```ts
// tests/integration/auth/mfa-rate-limit-order.test.ts
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestApp } from '../../helpers/test-app.js';

describe('protected MFA route order (A8)', () => {
  it('returns UNAUTHORIZED before consuming a limiter bucket when no bearer token is sent', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/api/auth/mfa/recovery-codes');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
  });
});
```

- [ ] **Step 8: Introduce explicit public-versus-authenticated MFA route helpers**

```ts
// src/modules/auth/web/routes/auth.router.ts
const publicChallenge = (contract: RouteContract, ...handlers: RequestHandler[]): void =>
  routes.post(contract, this.limiter.handle, ...handlers);

const authenticatedMfa = (contract: RouteContract, ...handlers: RequestHandler[]): void =>
  routes.post(contract, this.requireAuth.handle, this.limiter.handle, ...handlers);
```

Apply `publicChallenge` to `/mfa/verify` and `authenticatedMfa` to every protected MFA route; the test from Step 7 defines the preserved error precedence.

- [ ] **Step 9: Replace the unbounded session lookup (A7)**

```ts
// tests/unit/auth/token-service.test.ts
import { describe, expect, it, vi } from 'vitest';
import { TokenService } from '@/modules/auth/logic/token.service.js';

describe('revokeSession (A7)', () => {
  it('looks up one session instead of listing all active sessions', async () => {
    const repository = {
      findActiveByIdAndUser: vi.fn().mockResolvedValue({ id: 'session-1', userId: 'user-1' }),
      listActiveForUser: vi.fn(),
      revoke: vi.fn().mockResolvedValue(undefined),
    };
    const service = new TokenService(repository as never, {} as never, {} as never, {} as never);

    await service.revokeSession('user-1', 'session-1');

    expect(repository.findActiveByIdAndUser).toHaveBeenCalledWith('user-1', 'session-1');
    expect(repository.listActiveForUser).not.toHaveBeenCalled();
    expect(repository.revoke).toHaveBeenCalledWith('session-1');
  });
});
```

Add `findActiveByIdAndUser(userId, sessionId): Promise<RefreshSessionRecord | null>` to the refresh-token port and implement it in `PostgresRefreshTokenRepository` with `where(and(eq(refreshTokens.id, sessionId), eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)))`. Change `TokenService.revokeSession` to call that method and leave `listSessions` untouched.

- [ ] **Step 10: Run focused and full verification**

Run: `npx vitest run tests/unit/auth/password-reset-claim.test.ts tests/unit/auth/mfa-challenge-adapter.test.ts tests/integration/auth/mfa-flow.test.ts tests/unit/auth/verify-mfa-schema.test.ts tests/integration/auth/mfa-rate-limit-order.test.ts tests/unit/auth/token-service.test.ts`
Expected: all PASS.
Run: `npm run verify`
Expected: all checks and tests PASS.

- [ ] **Step 11: Commit the atomic auth fix**

```bash
git add src/modules/auth tests/unit/auth tests/integration/auth
git commit -m "fix(auth): make reset and MFA challenges single-use atomically"
```

---

### Task 2: Correct API contracts and the metrics error envelope (A5, A6, A9, R10, M7)

**Files:**
- Modify: `src/core/http/openapi/openapi.types.ts`
- Modify: `src/core/http/openapi/api-document.builder.ts`
- Modify: `src/modules/auth/web/dto/auth.openapi.ts`
- Modify: `src/modules/messages/web/dto/message.openapi.ts`
- Modify: `src/core/metrics/metrics.router.ts`
- Test: `tests/unit/openapi/contract-parity.test.ts`
- Test: `tests/unit/metrics/metrics-router.test.ts`

**Interfaces:**
- Consumes: existing `RouteContract`, `successEnvelope`, `errorEnvelope`, `authenticationResponse`, `userResponse`.
- Produces:
  - `OpenApiRequestContract.bodyRequired?: boolean`
  - `messageResponseSchemas` factory
  - `MetricsRouter` with injected `ApiResponse`.

- [ ] **Step 1: Write failing OpenAPI parity tests**

```ts
// tests/unit/openapi/contract-parity.test.ts
import { describe, expect, it } from 'vitest';
import { oauthCallbackContract } from '@/modules/auth/web/dto/auth.openapi.js';
import { logoutContract } from '@/modules/auth/web/dto/auth.openapi.js';

describe('OpenAPI contract parity (A5, A6, M7)', () => {
  it('documents the OAuth JSON callback with the authentication response DTO', () => {
    const contract = oauthCallbackContract('github');
    expect(contract.responses[200]?.schema).toBe(authenticationResponse);
  });

  it('documents logout without a required request body', () => {
    expect(logoutContract.request?.bodyRequired).toBe(false);
  });
});
```

- [ ] **Step 2: Confirm the tests fail and add the optional-body contract field**

Run: `npx vitest run tests/unit/openapi/contract-parity.test.ts`
Expected: FAIL on both assertions.

```ts
// src/core/http/openapi/openapi.types.ts
export interface OpenApiRequestContract {
  body?: unknown;
  bodyRequired?: boolean;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
}
```

```ts
// src/core/http/openapi/api-document.builder.ts
if (contract.request?.body !== undefined) {
  operation.requestBody = {
    required: contract.request.bodyRequired ?? true,
    content: { 'application/json': { schema: toSchema(contract.request.body) } },
  };
}
```

```ts
// src/modules/auth/web/dto/auth.openapi.ts
export const oauthCallbackContract = (provider: string): RouteContract => ({
  operationId: `auth.oauth.${provider}.callback`,
  tags: ['OAuth'],
  summary: `Complete ${provider} login`,
  description:
    'Creates a session for verified provider emails, or returns an MFA challenge when MFA is enabled.',
  responses: {
    200: { description: 'Authenticated', schema: authenticationResponse },
    202: { description: 'MFA challenge required', schema: mfaChallengeResponse },
    302: { description: 'Redirect to the web application' },
    ...commonErrorResponses,
  },
});

export const logoutContract: RouteContract = {
  operationId: 'auth.logout',
  tags: ['Auth'],
  summary: 'Revoke a refresh session',
  request: { body: logoutSchema, bodyRequired: false },
  responses: { 204: { description: 'Session revoked' }, ...commonErrorResponses },
};
```

- [ ] **Step 3: Extract repeated message response schemas without changing request schemas**

```ts
// src/modules/messages/web/dto/message.openapi.ts
const resourceResponse = (schema: unknown, description: string) => ({
  description,
  schema: successEnvelope(schema),
});

const listResponse = (schema: unknown, description: string) => ({
  description,
  schema: successEnvelope(z.array(schema)),
});

const paginatedResponse = (schema: unknown, description: string) => ({
  description,
  schema: paginatedEnvelope(schema),
});
```

Replace inline response objects in every `messageContracts.*` entry with these factories. Do not edit `message.schemas.ts` or any `request` field.

- [ ] **Step 4: Write the failing metrics envelope test**

```ts
// tests/unit/metrics/metrics-router.test.ts
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { MetricsRouter } from '@/core/metrics/metrics.router.js';

describe('metrics unauthorized envelope (A9, R10)', () => {
  it('uses ApiResponse.fail while preserving WWW-Authenticate', async () => {
    const apiResponse = { fail: vi.fn((res, status, code, message) => res.status(status).json({ success: false, error: { code, message } })) };
    const router = new MetricsRouter({ token: 'secret' } as never, apiResponse as never);
    const app = express().use('/metrics', router.router);

    const response = await request(app).get('/metrics');

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(apiResponse.fail).toHaveBeenCalled();
  });
});
```

- [ ] **Step 5: Inject `ApiResponse` into `MetricsRouter`**

```ts
// src/core/metrics/metrics.router.ts
constructor(
  @inject(CORE_TYPES.Config) config: AppConfig,
  @inject(CORE_TYPES.ApiResponse) private readonly apiResponse: ApiResponse,
) {
  this.router = Router();
  this.router.get('/', this.bearerAuth, this.scrape);
}

private readonly bearerAuth: RequestHandler = (req, res, next) => {
  const token = parseBearer(req.header('authorization'));
  if (token !== this.config.metricsToken) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    this.apiResponse.fail(res, 401, ErrorCode.UNAUTHORIZED, 'Unauthorized', undefined, req);
    return;
  }
  next();
};
```

Bind `MetricsRouter` in the root container after `ApiResponse`; it is singleton-scoped.

- [ ] **Step 6: Run focused and full verification**

Run: `npx vitest run tests/unit/openapi/contract-parity.test.ts tests/unit/metrics/metrics-router.test.ts`
Expected: all PASS.
Run: `npm run verify`
Expected: all checks and tests PASS.
Run: `npm run dev` with `DOCS_ENABLED=true`, then fetch `/api/openapi.json` and assert `notifications.createTarget` still appears exactly once and the GitHub callback 200 schema points to `authenticationResponse`; stop the process.

- [ ] **Step 7: Commit contract corrections**

```bash
git add src/core/http/openapi src/modules/auth/web/dto src/modules/messages/web/dto src/core/metrics tests/unit/openapi tests/unit/metrics
git commit -m "fix(openapi): align documented contracts with runtime responses"
```

---

### Task 3: Deepen config assembly and environment typing (A4, A10, A11, N5)

**Files:**
- Modify: `src/core/config/environment.reader.ts`
- Modify: `src/core/config/app.config.ts`
- Create: `src/core/config/notification.config.ts`
- Modify: `src/types/env.d.ts`
- Modify: `tests/unit/notification-config.test.ts`
- Test: `tests/unit/environment-reader.test.ts`
- Test: `tests/unit/app-config.test.ts`

**Interfaces:**
- Consumes: `EnvironmentReader`, existing config value classes.
- Produces:
  - `readInteger(name, fallback?): number`
  - `readPositiveInteger(name, fallback?): number`
  - `readCsv(name): string[]`
  - `AppConfig.from(reader: EnvironmentReader): AppConfig`
  - `NotificationConfig.from(options: NotificationConfigOptions): NotificationConfig`.

- [ ] **Step 1: Write failing reader tests**

```ts
// tests/unit/environment-reader.test.ts
import { describe, expect, it } from 'vitest';
import { EnvironmentReader } from '@/core/config/environment.reader.js';

describe('EnvironmentReader integer parsing (A10)', () => {
  it('rejects a fractional value for an integer setting', () => {
    const reader = new EnvironmentReader({ AUTH_MAX_FAILED_ATTEMPTS: '3.5' });
    expect(() => reader.readPositiveInteger('AUTH_MAX_FAILED_ATTEMPTS', 5)).toThrow(
      /must be an integer/,
    );
  });

  it('uses one CSV parser for origins and content types', () => {
    const reader = new EnvironmentReader({ APP_ORIGINS: 'https://a.test, https://b.test' });
    expect(reader.readCsv('APP_ORIGINS')).toEqual(['https://a.test', 'https://b.test']);
  });
});
```

- [ ] **Step 2: Confirm failure and implement shared primitives**

Run: `npx vitest run tests/unit/environment-reader.test.ts`
Expected: FAIL because the methods do not exist.

```ts
// src/core/config/environment.reader.ts
readCsv(name: string): string[] {
  const raw = this.read(name);
  if (raw === undefined) return [];
  return raw
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

readInteger(name: string, fallback?: number): number {
  const raw = this.read(name);
  if (raw === undefined) {
    if (fallback === undefined) throw new Error(`${name} is required`);
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value)) throw new Error(`${name} must be an integer`);
  return value;
}

readPositiveInteger(name: string, fallback?: number): number {
  const value = this.readInteger(name, fallback);
  if (value <= 0) throw new Error(`${name} must be positive`);
  return value;
}
```

Replace `parseOrigins` and `parseCsv` call sites with `readCsv`. Replace attempt counts, TTLs, and ports with `readInteger`/`readPositiveInteger`.

- [ ] **Step 3: Write the failing named-config test**

```ts
// tests/unit/app-config.test.ts
import { describe, expect, it } from 'vitest';
import { EnvironmentReader } from '@/core/config/environment.reader.js';
import { AppConfig } from '@/core/config/app.config.js';

describe('AppConfig assembly (A4, N5)', () => {
  it('reads notification settings from named records without changing env names', () => {
    const reader = new EnvironmentReader({
      NOTIFICATION_PROVIDER: 'webpush',
      NOTIFICATION_TARGET_ENCRYPTION_KEY: 'k'.repeat(43),
      NOTIFICATION_VAPID_SUBJECT: 'mailto:ops@example.test',
      NOTIFICATION_VAPID_PUBLIC_KEY: 'B'.repeat(87),
      NOTIFICATION_VAPID_PRIVATE_KEY: 'A'.repeat(87),
    });
    const config = AppConfig.from(reader);
    expect(config.notifications.provider).toBe('webpush');
    expect(config.notifications.vapidSubject).toBe('mailto:ops@example.test');
  });
});
```

- [ ] **Step 4: Confirm failure and extract `NotificationConfig`**

Run: `npx vitest run tests/unit/app-config.test.ts`
Expected: FAIL because `AppConfig.from` does not exist.

```ts
// src/core/config/notification.config.ts
export interface NotificationConfigOptions {
  provider: NotificationProvider;
  maxTargetsPerUser: number;
  targetEncryptionKey: string;
  vapidSubject?: string;
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  outboxBatchSize: number;
  relayIntervalMs: number;
  relayBatchSize: number;
}

export class NotificationConfig {
  private constructor(readonly options: NotificationConfigOptions) {}

  static from(options: NotificationConfigOptions): NotificationConfig {
    if (options.provider === 'webpush') {
      if (!options.vapidSubject || !options.vapidPublicKey || !options.vapidPrivateKey) {
        throw new Error('Web Push provider requires NOTIFICATION_VAPID_SUBJECT, NOTIFICATION_VAPID_PUBLIC_KEY and NOTIFICATION_VAPID_PRIVATE_KEY');
      }
      assertBase64UrlKey(options.vapidPublicKey);
      assertBase64UrlKey(options.vapidPrivateKey);
    }
    assertBase64Url32ByteKey(options.targetEncryptionKey);
    return new NotificationConfig(options);
  }

  get provider(): NotificationProvider { return this.options.provider; }
  get vapidSubject(): string | undefined { return this.options.vapidSubject; }
  get vapidPublicKey(): string | undefined { return this.options.vapidPublicKey; }
  get vapidPrivateKey(): string | undefined { return this.options.vapidPrivateKey; }
  get maxTargetsPerUser(): number { return this.options.maxTargetsPerUser; }
  get outboxBatchSize(): number { return this.options.outboxBatchSize; }
  get relayIntervalMs(): number { return this.options.relayIntervalMs; }
  get relayBatchSize(): number { return this.options.relayBatchSize; }
}
```

```ts
// src/core/config/app.config.ts
export class AppConfig {
  private constructor(readonly values: AppConfigValues) {}

  static from(reader: EnvironmentReader): AppConfig {
    const notifications = NotificationConfig.from({
      provider: readProvider(reader),
      maxTargetsPerUser: reader.readPositiveInteger('NOTIFICATION_MAX_TARGETS_PER_USER', 20),
      targetEncryptionKey: reader.read('NOTIFICATION_TARGET_ENCRYPTION_KEY') ?? '',
      vapidSubject: reader.read('NOTIFICATION_VAPID_SUBJECT'),
      vapidPublicKey: reader.read('NOTIFICATION_VAPID_PUBLIC_KEY'),
      vapidPrivateKey: reader.read('NOTIFICATION_VAPID_PRIVATE_KEY'),
      outboxBatchSize: reader.readPositiveInteger('NOTIFICATION_RECONCILE_BATCH_SIZE', 500),
      relayIntervalMs: reader.readPositiveInteger('NOTIFICATION_RELAY_INTERVAL_MS', 60_000),
      relayBatchSize: reader.readPositiveInteger('NOTIFICATION_RECONCILE_BATCH_SIZE', 500),
    });
    return new AppConfig({ ...readRest(reader), notifications });
  }
}
```

Re-export `NotificationConfig` and `NotificationProvider` from `app.config.ts` so existing imports remain valid.

- [ ] **Step 5: Derive ambient env typing from the reader keys**

```ts
// src/types/env.d.ts
export const ENVIRONMENT_KEYS = [
  'ACCESS_TOKEN_AUDIENCE',
  'ACCESS_TOKEN_ISSUER',
  'ACCESS_TOKEN_PRIVATE_KEY',
  'ACCESS_TOKEN_TTL_SECONDS',
  'ADMINER_HOST_PORT',
  'API_HOST_PORT',
  'APP_ORIGIN',
  'APP_ORIGINS',
  'AUTH_LOCKOUT_SECONDS',
  'AUTH_LOCKOUT_WINDOW_SECONDS',
  'AUTH_MAX_FAILED_ATTEMPTS',
  'CAPTCHA_ENABLED',
  'CAPTCHA_EXPECTED_ACTION',
  'CAPTCHA_EXPECTED_HOSTNAME',
  'CAPTCHA_SECRET',
  'CAPTCHA_TIMEOUT_MS',
  'CAPTCHA_VERIFY_URL',
  'CLAMAV_HOST',
  'CLAMAV_PORT',
  'CLAMAV_TIMEOUT_MS',
  'DATABASE_URL',
  'DB_CONNECTION_TIMEOUT_MS',
  'DB_IDLE_TIMEOUT_MS',
  'DB_POOL_MAX',
  'DB_STATEMENT_TIMEOUT_MS',
  'DOCS_ENABLED',
  'EMAIL_VERIFICATION_MAX_ATTEMPTS',
  'EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS',
  'EMAIL_VERIFICATION_TTL_SECONDS',
  'FACEBOOK_CALLBACK_URL',
  'FACEBOOK_CLIENT_ID',
  'FACEBOOK_CLIENT_SECRET',
  'GITHUB_CALLBACK_URL',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'GOOGLE_CALLBACK_URL',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GROUP_MAX_MEMBERS',
  'HEALTH_CACHE_TTL_MS',
  'HTTP_BODY_LIMIT_BYTES',
  'HTTP_COMPRESSION_THRESHOLD_BYTES',
  'HTTP_CONNECTIONS_CHECK_INTERVAL_MS',
  'HTTP_HEADERS_TIMEOUT_MS',
  'HTTP_KEEP_ALIVE_TIMEOUT_MS',
  'HTTP_MAX_HEADER_SIZE_BYTES',
  'HTTP_MAX_REQUESTS_PER_SOCKET',
  'HTTP_REQUEST_TIMEOUT_MS',
  'HTTP_SHUTDOWN_TIMEOUT_MS',
  'LOG_LEVEL',
  'MAILPIT_SMTP_HOST_PORT',
  'MAILPIT_UI_HOST_PORT',
  'MEDIA_ACCESS_KEY_ID',
  'MEDIA_ALLOWED_CONTENT_TYPES',
  'MEDIA_BUCKET',
  'MEDIA_CLAMAV_MAX_RESPONSE_BYTES',
  'MEDIA_ENDPOINT',
  'MEDIA_FORCE_PATH_STYLE',
  'MEDIA_MAX_BYTES',
  'MEDIA_PRESIGN_TTL_SECONDS',
  'MEDIA_REGION',
  'MEDIA_SCAN_REQUIRED',
  'MEDIA_SECRET_ACCESS_KEY',
  'METRICS_ENABLED',
  'METRICS_TOKEN',
  'MFA_CHALLENGE_MAX_ATTEMPTS',
  'MFA_CHALLENGE_TTL_SECONDS',
  'MFA_ENABLED',
  'MFA_ENCRYPTION_KEY',
  'MFA_ENROLLMENT_TTL_SECONDS',
  'MFA_ISSUER',
  'MFA_RECOVERY_CODE_COUNT',
  'MFA_TOTP_WINDOW',
  'NODE_ENV',
  'NOTIFICATIONS_ENABLED',
  'NOTIFICATION_BACKOFF_MS',
  'NOTIFICATION_MAX_ATTEMPTS',
  'NOTIFICATION_MAX_TARGETS_PER_USER',
  'NOTIFICATION_PROVIDER',
  'NOTIFICATION_QUEUE_CONCURRENCY',
  'NOTIFICATION_RECONCILE_BATCH_SIZE',
  'NOTIFICATION_RELAY_INTERVAL_MS',
  'NOTIFICATION_TARGET_ENCRYPTION_KEY',
  'NOTIFICATION_NOTIFICATION_VAPID_PRIVATE_KEY',
  'NOTIFICATION_NOTIFICATION_VAPID_PUBLIC_KEY',
  'NOTIFICATION_NOTIFICATION_VAPID_SUBJECT',
  'OAUTH_FAILURE_REDIRECT',
  'OAUTH_GRANT_TTL_SECONDS',
  'OAUTH_MFA_REDIRECT',
  'OAUTH_STATE_COOKIE_NAME',
  'OAUTH_STATE_TTL_SECONDS',
  'OAUTH_SUCCESS_REDIRECT',
  'OTP_MAX_ATTEMPTS',
  'OTP_RESEND_COOLDOWN_SECONDS',
  'OTP_RESET_TOKEN_TTL_SECONDS',
  'OTP_TTL_SECONDS',
  'PIN_CLEANUP_INTERVAL_MINUTES',
  'PORT',
  'POSTGRES_DB',
  'POSTGRES_HOST_PORT',
  'POSTGRES_PASSWORD',
  'POSTGRES_USER',
  'REDISINSIGHT_HOST_PORT',
  'REDIS_HOST_PORT',
  'REDIS_URL',
  'REFRESH_TOKEN_TTL_SECONDS',
  'SELF_DESTRUCT_CLEANUP_INTERVAL_MINUTES',
  'SMTP_FROM',
  'SMTP_HOST',
  'SMTP_PASS',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_TIMEOUT_MS',
  'SMTP_USER',
  'SSO_CALLBACK_URL',
  'SSO_CLIENT_ID',
  'SSO_CLIENT_SECRET',
  'SSO_ENABLED',
  'SSO_ISSUER',
  'SSO_SCOPES',
  'STORY_TTL_SECONDS',
  'TRUST_PROXY',
] as const;

export type EnvironmentKey = (typeof ENVIRONMENT_KEYS)[number];

declare global {
  namespace NodeJS {
    interface ProcessEnv extends Partial<Record<EnvironmentKey, string>> {}
  }
}
```

- [ ] **Step 6: Rewrite config tests with named options**

Replace all 12-argument `new NotificationConfig(...)` calls in `tests/unit/notification-config.test.ts` with `NotificationConfig.from({ provider: 'logging', maxTargetsPerUser: 20, targetEncryptionKey: validKey, outboxBatchSize: 50, relayIntervalMs: 30_000, relayBatchSize: 50 })` plus named overrides. Remove every `as never` used only to satisfy positional config constructors in `tests/unit/access-token.device-id.test.ts` and `tests/unit/turnstile-captcha.verifier.test.ts`.

- [ ] **Step 7: Run full verification and config drift check**

Run: `npx vitest run tests/unit/environment-reader.test.ts tests/unit/app-config.test.ts tests/unit/notification-config.test.ts`
Expected: all PASS.
Run: `npm run verify && npm run db:check`
Expected: all checks PASS.

- [ ] **Step 8: Commit config deepening**

```bash
git add src/core/config src/types/env.d.ts tests/unit
git commit -m "refactor(config): assemble settings through named environment seams"
```

---

### Task 4: Harden lifecycle, route metrics, docs CSP, limiters, and request logging (R1, R2, R9, R11, R12)

**Files:**
- Modify: `src/app/application.ts`
- Modify: `src/core/container/app.container.ts`
- Modify: `src/core/modules/app.module.ts`
- Modify: `src/core/http/openapi/documented-router.ts`
- Modify: `src/core/metrics/metrics.service.ts`
- Modify: `src/core/http/openapi/docs.router.ts`
- Modify: `src/core/http/middleware/rate-limit.ts`
- Modify: `src/core/http/logging/request-logger.ts`
- Test: `tests/unit/app/application-lifecycle.test.ts`
- Test: `tests/unit/metrics/metrics.service.test.ts`
- Test: `tests/integration/health/docs-csp.test.ts`
- Test: `tests/unit/http/request-logger.test.ts`

**Interfaces:**
- Consumes: `AppContainer`, `AppModule[]`, `DocumentedRouter`, `MetricsService`.
- Produces:
  - `Application.initialize()` with rollback.
  - `req.canonicalRoutePath?: string` set by `DocumentedRouter`.
  - `RedisRateLimiterFactory` and `RateLimiterOptions`.

- [ ] **Step 1: Write failing lifecycle tests**

```ts
// tests/unit/app/application-lifecycle.test.ts
import { describe, expect, it, vi } from 'vitest';
import { Application } from '@/app/application.js';

describe('Application lifecycle (R1)', () => {
  it('disposes configured modules when a later module configure fails', async () => {
    const first = { name: 'first', configure: vi.fn().mockResolvedValue(undefined), dispose: vi.fn().mockResolvedValue(undefined) };
    const second = { name: 'second', configure: vi.fn().mockRejectedValue(new Error('boom')), dispose: vi.fn().mockResolvedValue(undefined) };
    const container = { connect: vi.fn().mockResolvedValue(undefined), dispose: vi.fn().mockResolvedValue(undefined) };
    const app = new Application(container as never, [first, second] as never, {} as never, {} as never, {} as never);

    await expect(app.initialize()).rejects.toThrow('boom');
    await app.stop();

    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(container.dispose).toHaveBeenCalledTimes(1);
  });

  it('still disposes the container when one module dispose throws', async () => {
    const bad = { name: 'bad', configure: vi.fn(), dispose: vi.fn().mockRejectedValue(new Error('dispose')) };
    const container = { connect: vi.fn(), dispose: vi.fn().mockResolvedValue(undefined) };
    const app = new Application(container as never, [bad] as never, {} as never, {} as never, {} as never);
    await app.initialize();

    await expect(app.stop()).resolves.toBeUndefined();
    expect(container.dispose).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Confirm failure and implement rollback/all-settled disposal**

Run: `npx vitest run tests/unit/app/application-lifecycle.test.ts`
Expected: FAIL because `initialized` remains false and `container.dispose()` is skipped.

```ts
// src/app/application.ts
async initialize(): Promise<void> {
  if (this.initialized) return;
  const configured: AppModule[] = [];
  try {
    await this.container.connect();
    for (const module of this.modules) {
      await module.configure();
      configured.push(module);
    }
    this.initialized = true;
  } catch (error) {
    await Promise.allSettled(configured.reverse().map((module) => module.dispose()));
    await this.container.dispose();
    throw error;
  }
}

async stop(): Promise<void> {
  if (this.started) {
    this.started = false;
    await this.server.close();
  }
  this.initialized = false;
  const results = await Promise.allSettled(this.modules.map((module) => module.dispose()));
  const containerResult = await this.container.dispose().then(
    () => null,
    (error: unknown) => error,
  );
  const errors = results
    .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map((result) => result.reason);
  if (containerResult) errors.push(containerResult);
  if (errors.length > 0) this.container.logger.error({ errors }, 'disposal errors');
}
```

```ts
// src/core/container/app.container.ts
async dispose(): Promise<void> {
  const results = await Promise.allSettled([this.redis.dispose(), this.database.dispose()]);
  this.unbindAll();
  const failed = results.find((result) => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
}
```

- [ ] **Step 3: Write the failing nested-route label test**

```ts
// tests/unit/metrics/metrics.service.test.ts
import { describe, expect, it } from 'vitest';
import { MetricsService } from '@/core/metrics/metrics.service.js';

describe('route labels (R2)', () => {
  it('uses the canonical path captured at match time', () => {
    const request = { method: 'GET', baseUrl: '', route: { path: '/:id' }, canonicalRoutePath: '/api/chats/:id' };
    expect(MetricsService.routeLabel(request)).toBe('/api/chats/:id');
  });
});
```

- [ ] **Step 4: Capture canonical paths in `DocumentedRouter`**

Run: `npx vitest run tests/unit/metrics/metrics.service.test.ts`
Expected: FAIL because `routeLabel` still reconstructs from mutable state.

```ts
// src/core/http/openapi/documented-router.ts
type RequestWithRoutePath = Request & { canonicalRoutePath?: string };

private register(method: HttpMethod, path: string, contract: RouteContract, ...handlers: RequestHandler[]): void {
  const fullPath = `${this.basePath}${path}`.replace(/\/+$/, '') || '/';
  const capture: RequestHandler = (req, _res, next) => {
    (req as RequestWithRoutePath).canonicalRoutePath = fullPath;
    next();
  };
  this.router[method](path, capture, ...handlers);
  this.registry.register(contract);
}
```

```ts
// src/core/metrics/metrics.service.ts
private static routeLabel(req: Request): string {
  const canonical = (req as Request & { canonicalRoutePath?: string }).canonicalRoutePath;
  return typeof canonical === 'string' && canonical.length > 0 ? canonical : 'unmatched';
}
```

- [ ] **Step 5: Pin and then scope docs CSP**

```ts
// tests/integration/health/docs-csp.test.ts
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestApp } from '../../helpers/test-app.js';

describe('docs CSP (R9)', () => {
  it('keeps the global CSP on API routes when docs are enabled', async () => {
    const { app } = await createTestApp({ docsEnabled: true });
    const response = await request(app).get('/api/openapi.json');
    expect(response.headers['content-security-policy']).toBeDefined();
  });
});
```

- [ ] **Step 6: Move the docs CSP override into `DocsRouter`**

```ts
// src/core/http/openapi/docs.router.ts
this.router.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
      },
    },
  }),
);
```

Remove `contentSecurityPolicy: false` from the global `helmet` call in `src/app/application.ts`.

- [ ] **Step 7: Replace limiter subclasses with a factory and fix URL matching**

```ts
// src/core/http/middleware/rate-limit.ts
export interface RateLimiterOptions {
  windowMs: number;
  limit: number;
  prefix: string;
  message: string;
}

@injectable()
export class RedisRateLimiterFactory {
  create(options: RateLimiterOptions): RedisRateLimiter {
    return new RedisRateLimiter(options);
  }
}
```

Bind limiter symbols to `factory.create({...})` in the existing containers using the current `windowMs`, `limit`, `prefix`, and `message` values; do not change Redis keys.

```ts
// src/core/http/logging/request-logger.ts
const ignoreProbeLogs = (url: string): boolean => {
  const pathname = new URL(url, 'http://localhost').pathname;
  return pathname === '/metrics' || pathname === '/health/live' || pathname === '/health/ready';
};
```

- [ ] **Step 8: Run full verification and commit**

Run: `npx vitest run tests/unit/app/application-lifecycle.test.ts tests/unit/metrics/metrics.service.test.ts tests/integration/health/docs-csp.test.ts tests/unit/http/request-logger.test.ts`
Expected: all PASS.
Run: `npm run verify && npm run db:check`
Expected: all checks PASS.

```bash
git add src/app src/core tests/unit/app tests/unit/metrics tests/integration/health tests/unit/http
git commit -m "fix(core): harden lifecycle, route labels, and HTTP policies"
```

---

### Task 5: Consolidate web route and principal seams (M1, M10, A12)

**Files:**
- Modify: `src/modules/messages/web/routes/messages.router.ts`
- Modify: `src/modules/messages/web/message.controller.ts`
- Modify: `src/modules/auth/web/auth.controller.ts`
- Modify: `src/modules/auth/web/mfa.controller.ts`
- Modify: `src/modules/auth/web/email-verification.controller.ts`
- Modify: `src/modules/auth/web/profile.controller.ts`
- Modify: `src/modules/auth/web/privacy.controller.ts`
- Modify: `src/modules/auth/web/block.controller.ts`
- Create: `src/core/http/principal.reader.ts`
- Test: `tests/unit/messages/messages-route-policy.test.ts`
- Test: `tests/unit/http/principal-reader.test.ts`

**Interfaces:**
- Consumes: `DocumentedRouter`, `RequireBearerAuthMiddleware`, `RequireVerifiedEmailMiddleware`, request limiter.
- Produces:
  - `MessagesRouteRegistrar.register(spec: MessagesRouteSpec): void`
  - `PrincipalReader.require(req: Request): AuthPrincipal`.

- [ ] **Step 1: Write the failing route policy matrix test**

```ts
// tests/unit/messages/messages-route-policy.test.ts
import { describe, expect, it } from 'vitest';
import { messageRoutePolicies } from '@/modules/messages/web/routes/messages.router.js';

describe('messages route policy (M1)', () => {
  it('keeps rate limiting explicit for every route', () => {
    for (const [operationId, policy] of Object.entries(messageRoutePolicies)) {
      expect(policy).toHaveProperty('auth');
      expect(policy).toHaveProperty('verified');
      expect(policy).toHaveProperty('limiter');
      expect(operationId).toMatch(/^(messages|chats)\./);
    }
  });

  it('records the existing limiter difference between search and history', () => {
    expect(messageRoutePolicies['chats.searchMessages'].limiter).toBe(true);
    expect(messageRoutePolicies['chats.listMessages'].limiter).toBe(false);
  });
});
```

- [ ] **Step 2: Confirm failure and implement the registrar**

Run: `npx vitest run tests/unit/messages/messages-route-policy.test.ts`
Expected: FAIL because `messageRoutePolicies` does not exist.

```ts
// src/modules/messages/web/routes/messages.router.ts
interface RoutePolicy {
  auth: boolean;
  verified: boolean;
  limiter: boolean;
}

interface MessagesRouteSpec {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  contract: RouteContract;
  policy: RoutePolicy;
  handlers: RequestHandler[];
}

export const messageRoutePolicies: Record<string, RoutePolicy> = {
  'chats.joinByInvite': { auth: true, verified: true, limiter: true },
  'chats.createChannel': { auth: true, verified: true, limiter: true },
  'chats.subscribe': { auth: true, verified: true, limiter: true },
  'chats.setVisibility': { auth: true, verified: true, limiter: true },
  'chats.getInvite': { auth: true, verified: true, limiter: false },
  'chats.issueInvite': { auth: true, verified: true, limiter: true },
  'chats.revokeInvite': { auth: true, verified: true, limiter: true },
  'chats.createGroup': { auth: true, verified: true, limiter: true },
  'chats.listGroupMembers': { auth: true, verified: true, limiter: false },
  'chats.searchGroupMembers': { auth: true, verified: true, limiter: false },
  'chats.addGroupMembers': { auth: true, verified: true, limiter: true },
  'chats.removeGroupMember': { auth: true, verified: true, limiter: true },
  'chats.promoteAdmin': { auth: true, verified: true, limiter: true },
  'chats.demoteAdmin': { auth: true, verified: true, limiter: true },
  'chats.leaveGroup': { auth: true, verified: true, limiter: true },
  'chats.deleteGroup': { auth: true, verified: true, limiter: true },
  'chats.listMentions': { auth: true, verified: true, limiter: false },
  'chats.readMention': { auth: true, verified: true, limiter: true },
  'chats.readMentions': { auth: true, verified: true, limiter: true },
  'chats.openDirect': { auth: true, verified: true, limiter: true },
  'chats.listMine': { auth: true, verified: true, limiter: false },
  'chats.openSecret': { auth: true, verified: true, limiter: true },
  'chats.markRead': { auth: true, verified: true, limiter: true },
  'chats.setMute': { auth: true, verified: true, limiter: true },
  'chats.setSelfDestruct': { auth: true, verified: true, limiter: true },
  'chats.getDraft': { auth: true, verified: true, limiter: true },
  'chats.deleteDraft': { auth: true, verified: true, limiter: true },
  'messages.pinMessage': { auth: true, verified: true, limiter: true },
  'messages.unpinMessage': { auth: true, verified: true, limiter: true },
  'messages.listPinned': { auth: true, verified: true, limiter: false },
  'chats.sendSecretMessage': { auth: true, verified: true, limiter: true },
  'chats.sendMessage': { auth: true, verified: true, limiter: true },
  'messages.sendMedia': { auth: true, verified: true, limiter: true },
  'messages.uploadMedia': { auth: true, verified: true, limiter: true },
  'chats.listMessages': { auth: true, verified: true, limiter: false },
  'chats.searchMessages': { auth: true, verified: true, limiter: true },
  'chats.editMessage': { auth: true, verified: true, limiter: true },
  'chats.deleteMessage': { auth: true, verified: true, limiter: true },
  'chats.forwardMessage': { auth: true, verified: true, limiter: true },
};

const register = (routes: DocumentedRouter, spec: MessagesRouteSpec): void => {
  const middleware: RequestHandler[] = [];
  if (spec.policy.auth) middleware.push(this.requireAuth.handle);
  if (spec.policy.verified) middleware.push(this.requireVerifiedEmail.handle);
  if (spec.policy.limiter) middleware.push(this.limiter.handle);
  routes[spec.method](spec.path, spec.contract, ...middleware, ...spec.handlers);
};
```

Replace all 39 route blocks with `register(this.routes, { ... })` entries, retaining each block's existing controller lambda as `handlers[0]`. Keep the policy values from the pre-refactor router exactly; the matrix makes the intentional differences visible rather than changing them.

- [ ] **Step 3: Write the failing principal seam test**

```ts
// tests/unit/http/principal-reader.test.ts
import { describe, expect, it } from 'vitest';
import { PrincipalReader } from '@/core/http/principal.reader.js';

describe('PrincipalReader (M10, A12)', () => {
  it('returns the authenticated principal and rejects anonymous requests', () => {
    const reader = new PrincipalReader();
    const principal = { id: 'user-1', sessionVersion: 1 };
    expect(reader.require({ auth: principal, isAuthenticated: () => true } as never)).toBe(principal);
    expect(() => reader.require({ auth: undefined, isAuthenticated: () => false } as never)).toThrow(
      /UNAUTHORIZED/,
    );
  });
});
```

- [ ] **Step 4: Confirm failure and implement the shared reader**

Run: `npx vitest run tests/unit/http/principal-reader.test.ts`
Expected: FAIL because `PrincipalReader` does not exist.

```ts
// src/core/http/principal.reader.ts
@injectable()
export class PrincipalReader {
  require(req: Request): AuthPrincipal {
    if (!req.auth || !req.isAuthenticated()) {
      throw new UnauthorizedException();
    }
    return req.auth;
  }
}
```

Bind `CORE_TYPES.PrincipalReader` in the root container. Replace each private `requireUser` in the eight controllers from the Files list with `this.principals.require(req)` injected through the constructor.

- [ ] **Step 5: Verify and commit the web seams**

Run: `npx vitest run tests/unit/messages/messages-route-policy.test.ts tests/unit/http/principal-reader.test.ts`
Expected: all PASS.
Run: `npm run verify`
Expected: all checks PASS.

```bash
git add src/core/http/principal.reader.ts src/core/container src/modules/messages/web src/modules/auth/web tests/unit/messages tests/unit/http
git commit -m "refactor(web): centralize route policy and principal access"
```

---

### Task 6: Deepen message orchestration and transactional writes (M2, M3, M4, M5, M6, M8, M9)

**Files:**
- Modify: `src/modules/messages/logic/message.service.ts`
- Modify: `src/modules/messages/logic/chat.service.ts`
- Modify: `src/modules/messages/logic/mention.service.ts`
- Modify: `src/modules/messages/web/message.controller.ts`
- Modify: `src/modules/messages/web/mention.controller.ts`
- Modify: `src/modules/messages/data/postgres-chat-member.repository.ts`
- Modify: `src/modules/messages/logic/ports/chat-member.repository.ts`
- Modify: `src/modules/messages/logic/ports/message.repository.ts`
- Modify: `src/modules/messages/data/postgres-message.repository.ts`
- Modify: `src/modules/messages/logic/pin-cleanup.worker.ts`
- Modify: `src/modules/messages/logic/self-destruct-cleanup.worker.ts`
- Modify: `src/modules/messages/web/dto/message.schemas.ts`
- Modify: `src/modules/messages/messages.container.ts`
- Test: `tests/unit/messages/message-send-coordinator.test.ts`
- Test: `tests/integration/messages/chat-admission.test.ts`
- Test: `tests/integration/messages/message-delete-cleanup.test.ts`
- Test: `tests/unit/messages/repeatable-cleanup-worker.test.ts`
- Test: `tests/unit/messages/mention-inbox-presenter.test.ts`

**Interfaces:**
- Consumes: existing message, chat, chat-member, mention, media, and notification ports.
- Produces:
  - `MessageSendCoordinator.prepare(input)` and `finish(prepared)`
  - `addMembersWithCap(...)` private repository helper
  - `softDeleteWithCleanup(messageId, userId)` repository method
  - `RepeatableCleanupWorker` base class
  - `MentionInboxPresenter.present(rows, limit)`.

- [ ] **Step 1: Write the failing send-coordinator test**

```ts
// tests/unit/messages/message-send-coordinator.test.ts
import { describe, expect, it, vi } from 'vitest';
import { MessageSendCoordinator } from '@/modules/messages/logic/message-send-coordinator.js';

describe('MessageSendCoordinator (M2)', () => {
  it('runs shared guards once for text and media sends', async () => {
    const guards = {
      assertNotSecret: vi.fn(),
      assertMember: vi.fn(),
      assertCanPost: vi.fn(),
      assertNotBlocked: vi.fn(),
      assertReplyTarget: vi.fn(),
    };
    const coordinator = new MessageSendCoordinator(guards as never);

    await coordinator.sendText({ chatId: 'chat-1', userId: 'user-1', text: 'hello' });
    await coordinator.sendMedia({ chatId: 'chat-1', userId: 'user-1', mediaId: 'media-1' });

    expect(guards.assertNotSecret).toHaveBeenCalledTimes(2);
    expect(guards.assertMember).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Confirm failure and extract the coordinator**

Run: `npx vitest run tests/unit/messages/message-send-coordinator.test.ts`
Expected: FAIL because the coordinator module does not exist.

```ts
// src/modules/messages/logic/message-send-coordinator.ts
@injectable()
export class MessageSendCoordinator {
  constructor(
    @inject(MESSAGES_TYPES.MessageGuard) private readonly guards: MessageGuards,
    @inject(MESSAGES_TYPES.MessageRepository) private readonly messages: MessageRepository,
    @inject(MESSAGES_TYPES.MentionSynchronizer) private readonly mentions: MentionSynchronizer,
    @inject(MESSAGES_TYPES.NotificationPublisher) private readonly notifications: NotificationPublisher,
    @inject(MESSAGES_TYPES.DraftCleaner) private readonly drafts: DraftCleaner,
  ) {}

  private async prepare(input: SendInput): Promise<PreparedSend> {
    await this.guards.assertNotSecret(input.chatId);
    await this.guards.assertMember(input.chatId, input.userId);
    await this.guards.assertCanPost(input.chatId, input.userId);
    await this.guards.assertNotBlocked(input.chatId, input.userId);
    if (input.replyToMessageId) await this.guards.assertReplyTarget(input.chatId, input.replyToMessageId);
    return input as PreparedSend;
  }

  private async finish(prepared: PreparedSend, created: MessageRecord): Promise<MessageRecord> {
    await this.mentions.sync(created);
    await this.notifications.publish(created);
    await this.drafts.clear(prepared.chatId, prepared.userId);
    return created;
  }

  async sendText(input: TextSendInput): Promise<MessageRecord> {
    const prepared = await this.prepare(input);
    return this.finish(prepared, await this.messages.createText(prepared));
  }

  async sendMedia(input: MediaSendInput): Promise<MessageRecord> {
    const prepared = await this.prepare(input);
    return this.finish(prepared, await this.messages.createMedia(prepared));
  }
}
```

`MessageService` delegates `send`, `sendMedia`, and `sendMediaFromUpload` to this coordinator; keep external methods and response values unchanged.

- [ ] **Step 3: Write failing chat-admission and delete-cleanup tests**

```ts
// tests/integration/messages/chat-admission.test.ts
import { describe, expect, it } from 'vitest';
import { createTestApp } from '../../helpers/test-app.js';

describe('chat admission (M3, M4)', () => {
  it('rejects the member that exceeds the cap without partially adding others', async () => {
    const { app, db } = await createTestApp();
    const chat = await seedChat(db, { maxMembers: 2 });
    await seedMembers(db, chat.id, 2);

    await expect(addMembers(app, chat.id, ['new-1', 'new-2'])).rejects.toMatchObject({
      code: 'CHAT_MEMBER_LIMIT',
    });
    await expect(countMembers(db, chat.id)).resolves.toBe(2);
  });
});
```

```ts
// tests/integration/messages/message-delete-cleanup.test.ts
import { describe, expect, it } from 'vitest';

describe('message delete cleanup (M5)', () => {
  it('removes mention and pin metadata in the same transaction as soft delete', async () => {
    const repo = createMessageRepositoryForTest();
    const result = await repo.softDeleteWithCleanup('message-1', 'user-1');
    expect(result.deletedAt).toBeInstanceOf(Date);
    expect(await repo.countMentions('message-1')).toBe(0);
    expect(await repo.countPins('message-1')).toBe(0);
  });
});
```

- [ ] **Step 4: Confirm failure and unify transactional writes**

Run: `npx vitest run tests/integration/messages/chat-admission.test.ts tests/integration/messages/message-delete-cleanup.test.ts`
Expected: FAIL because the helper methods do not exist.

```ts
// src/modules/messages/data/postgres-chat-member.repository.ts
private async addMembersWithCap(
  chatId: string,
  userIds: string[],
  role: ChatMemberRole,
  maxMembers: number | null,
  errorContext: 'invite' | 'addMany',
): Promise<ChatMemberRecord[]> {
  return this.db.transaction(async (tx) => {
    const [chat] = await tx.select().from(chats).where(eq(chats.id, chatId)).for('update');
    if (!chat) throw new ChatNotFoundException();
    const active = await tx
      .select({ userId: chatMembers.userId })
      .from(chatMembers)
      .where(and(eq(chatMembers.chatId, chatId), isNull(chatMembers.leftAt)));
    const existing = new Set(active.map((row) => row.userId));
    const newcomers = [...new Set(userIds)].filter((id) => !existing.has(id));
    if (maxMembers !== null && active.length + newcomers.length > maxMembers) {
      throw new ChatMemberLimitException({ context: errorContext });
    }
    const inserted: ChatMemberRecord[] = [];
    for (const userId of newcomers) {
      const [row] = await tx
        .insert(chatMembers)
        .values({ chatId, userId, role })
        .onConflictDoNothing()
        .returning();
      if (row) inserted.push(mapChatMember(row));
    }
    return inserted;
  });
}
```

`addMany` calls the helper with the chat cap and role `member`; `addInvitee` calls it with `null` cap and its explicit invitee role.

```ts
// src/modules/messages/logic/chat.service.ts
return this.translateConflicts(() =>
  this.chats.createWithMembers({
    ...input,
    memberUserIds: [input.ownerUserId, input.otherUserId],
  }),
);
```

```ts
// src/modules/messages/data/postgres-message.repository.ts
async softDeleteWithCleanup(messageId: string, userId: string): Promise<MessageRecord> {
  return this.db.transaction(async (tx) => {
    const [row] = await tx
      .update(messages)
      .set({ deletedAt: new Date() })
      .where(and(eq(messages.id, messageId), eq(messages.senderId, userId)))
      .returning();
    if (!row) throw new MessageNotFoundException();
    await tx.delete(messageMentions).where(eq(messageMentions.messageId, messageId));
    await tx.delete(pinnedMessages).where(eq(pinnedMessages.messageId, messageId));
    return mapMessage(row);
  });
}
```

`MessageService.remove` calls `softDeleteWithCleanup` and then `mediaAccess.releaseIfUnreferenced(messageId)` after commit.

- [ ] **Step 5: Extract the repeatable cleanup worker and mention presenter**

```ts
// src/modules/messages/logic/repeatable-cleanup.worker.ts
export abstract class RepeatableCleanupWorker {
  protected running = false;
  private worker?: Worker;

  constructor(
    protected readonly queue: Queue,
    protected readonly logger: Logger,
    protected readonly intervalMs: number,
    protected readonly jobName: string,
  ) {}

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await this.queue.upsertJobScheduler(this.jobName, { every: this.intervalMs }, { name: this.jobName, data: {} });
    this.worker = new Worker(this.queue.name, (job) => this.process(job), {
      connection: this.queue.connection,
    });
    this.worker.on('error', (error) => this.logger.error({ error }, `${this.jobName} failed`));
  }

  async close(): Promise<void> {
    this.running = false;
    await this.worker?.close();
    this.worker = undefined;
  }

  protected abstract process(job: Job): Promise<void>;
}
```

`PinCleanupWorker` and `SelfDestructCleanupWorker` extend this class and keep their existing batch termination rules in `process`.

```ts
// src/modules/messages/logic/mention-inbox.presenter.ts
@injectable()
export class MentionInboxPresenter {
  present(rows: MentionRow[], limit: number): { items: MentionView[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map((row) => ({
      id: row.id,
      messageId: row.messageId,
      chatId: row.chatId,
      createdAt: row.createdAt,
    }));
    return { items, nextCursor: hasMore ? items.at(-1)?.id ?? null : null };
  }
}
```

- [ ] **Step 6: Normalize UUID validation**

```ts
// src/modules/messages/web/dto/message.schemas.ts
export const messageParamsSchema = z.object({ messageId: canonicalUuidSchema });
export const markReadSchema = z.object({ messageIds: z.array(canonicalUuidSchema).min(1) });
```

- [ ] **Step 7: Verify and commit message depth**

Run: `npx vitest run tests/unit/messages/message-send-coordinator.test.ts tests/integration/messages/chat-admission.test.ts tests/integration/messages/message-delete-cleanup.test.ts tests/unit/messages/repeatable-cleanup-worker.test.ts tests/unit/messages/mention-inbox-presenter.test.ts`
Expected: all PASS.
Run: `npm run verify && npm run db:check`
Expected: all checks PASS.

```bash
git add src/modules/messages tests/unit/messages tests/integration/messages
git commit -m "refactor(messages): deepen send, admission, and cleanup seams"
```

---

### Task 7: Resolve notification payload, handle, sender, and test seams (N1–N10)

**Files:**
- Modify: `src/modules/notifications/logic/notification-publisher.service.ts`
- Modify: `src/modules/notifications/logic/notification-delivery.worker.ts`
- Create: `src/modules/notifications/logic/notification-payload.codec.ts`
- Create: `src/modules/notifications/logic/target-handle.adapter.ts`
- Create: `src/modules/notifications/data/web-push.client.ts`
- Modify: `src/modules/notifications/data/web-push-notification-sender.ts`
- Modify: `src/modules/notifications/data/web-push-subscription.codec.ts`
- Modify: `src/modules/notifications/logic/entities/web-push-subscription.ts`
- Modify: `src/modules/notifications/logic/notification-target.service.ts`
- Modify: `src/modules/notifications/logic/ports/notification-target.repository.ts`
- Modify: `src/modules/notifications/data/postgres-notification-target.repository.ts`
- Modify: `src/modules/notifications/logic/ports/notification-enqueuer.ts`
- Modify: `src/modules/notifications/notifications.container.ts`
- Modify: `src/modules/notifications/data/notification-delivery.queue.ts`
- Modify: `src/core/notifications/noop-notification-publisher.ts`
- Modify: `docs/superpowers/specs/2026-11-24-notifications-web-push-design.md`
- Test: `tests/unit/notifications/notification-payload-codec.test.ts`
- Test: `tests/unit/notifications/target-handle-adapter.test.ts`
- Test: `tests/unit/notifications/web-push-notification-sender.test.ts`
- Test: `tests/unit/notifications/notifications-container.test.ts`
- Test: `tests/integration/notifications/notification-target-api.test.ts`
- Test: `tests/integration/notifications/notification-outbox.test.ts`

**Interfaces:**
- Consumes: `NotificationEvent`, `NotificationOutboxRecord`, `NotificationDelivery`, `WebPushSubscription`.
- Produces:
  - `NotificationPayloadCodec.toOutboxPayload(event)` and `toDelivery(record)`
  - `TargetHandleAdapter.read(input): WebPushSubscription | OpaqueHandle`
  - `WebPushClient.setVapidDetails(...)` and `sendNotification(...)`
  - `NotificationEnqueuer.enqueue(outboxId)`.

- [ ] **Step 1: Write failing payload codec tests**

```ts
// tests/unit/notifications/notification-payload-codec.test.ts
import { describe, expect, it } from 'vitest';
import { NotificationPayloadCodec } from '@/modules/notifications/logic/notification-payload.codec.js';

describe('NotificationPayloadCodec (N2)', () => {
  it('round-trips an IDs-only mention event', () => {
    const codec = new NotificationPayloadCodec();
    const event = {
      type: 'mention_created',
      chatId: 'chat-1',
      messageId: 'message-1',
      senderId: 'user-1',
      mentionedUserId: 'user-2',
      occurredAt: '2026-11-25T00:00:00.000Z',
    } as const;
    const payload = codec.toOutboxPayload(event);
    expect(payload).toEqual(event);
    expect(codec.toDelivery({ id: 'outbox-1', type: event.type, payload } as never)).toMatchObject({
      type: 'mention_created',
      messageId: 'message-1',
      mentionedUserId: 'user-2',
    });
  });

  it('rejects a missing message id instead of producing "undefined"', () => {
    expect(() =>
      new NotificationPayloadCodec().toDelivery({ type: 'mention_created', payload: {} } as never),
    ).toThrow(/messageId/);
  });
});
```

- [ ] **Step 2: Confirm failure and implement the codec**

Run: `npx vitest run tests/unit/notifications/notification-payload-codec.test.ts`
Expected: FAIL because the codec does not exist.

```ts
// src/modules/notifications/logic/notification-payload.codec.ts
const basePayloadSchema = z.object({
  chatId: z.string().uuid(),
  messageId: z.string().uuid(),
  senderId: z.string().uuid(),
  occurredAt: z.string().datetime(),
});

const mentionPayloadSchema = basePayloadSchema.extend({
  type: z.literal('mention_created'),
  mentionedUserId: z.string().uuid(),
});

const messagePayloadSchema = basePayloadSchema.extend({ type: z.literal('message_created') });

export const notificationPayloadSchema = z.discriminatedUnion('type', [
  mentionPayloadSchema,
  messagePayloadSchema,
]);

export type NotificationPayload = z.infer<typeof notificationPayloadSchema>;

@injectable()
export class NotificationPayloadCodec {
  toOutboxPayload(event: NotificationEvent): NotificationPayload {
    return notificationPayloadSchema.parse({
      type: event.type,
      chatId: event.chatId,
      messageId: event.messageId,
      senderId: event.senderId,
      ...(event.type === 'mention_created'
        ? { mentionedUserId: event.mentionedUserId }
        : {}),
      occurredAt: event.occurredAt.toISOString(),
    });
  }

  toDelivery(record: NotificationOutboxRecord): NotificationDelivery {
    const payload = notificationPayloadSchema.parse(record.payload);
    return {
      deliveryId: record.id,
      targetId: record.targetId,
      type: payload.type,
      chatId: payload.chatId,
      messageId: payload.messageId,
      senderId: payload.senderId,
      mentionedUserId: 'mentionedUserId' in payload ? payload.mentionedUserId : null,
      occurredAt: payload.occurredAt,
    };
  }
}
```

Update `NotificationPublisherService` to use `toOutboxPayload`, `NotificationDeliveryWorker` to use `toDelivery`, and `WebPushNotificationSender` to build its JSON from the parsed delivery. Remove `replyToMessageId` from the outbox payload because it has no consumer.

- [ ] **Step 3: Write failing target-handle and container tests**

```ts
// tests/unit/notifications/target-handle-adapter.test.ts
import { describe, expect, it } from 'vitest';
import { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';

describe('TargetHandleAdapter (N1)', () => {
  it('reads a web handle as a subscription', () => {
    const adapter = new TargetHandleAdapter();
    expect(adapter.read('web', '{"version":1,"endpoint":"https://push.test/1"}')).toMatchObject({
      kind: 'web',
    });
  });

  it('refuses to interpret an opaque handle as a web subscription', () => {
    expect(() => new TargetHandleAdapter().read('ios', 'device-token')).toThrow(
      /UNSUPPORTED_HANDLE/,
    );
  });
});
```

```ts
// tests/unit/notifications/notifications-container.test.ts
import { describe, expect, it } from 'vitest';

describe('provider selection (N3, N10)', () => {
  it('binds WebPushNotificationSender only for the webpush provider', async () => {
    const { createNotificationsContainer } = await import(
      '@/modules/notifications/notifications.container.js'
    );
    const webpush = createNotificationsContainer({ notifications: { provider: 'webpush' } } as never);
    expect(webpush.get(CORE_TYPES.NotificationSender)).toBeInstanceOf(WebPushNotificationSender);

    const logging = createNotificationsContainer({ notifications: { provider: 'logging' } } as never);
    expect(logging.get(CORE_TYPES.NotificationSender)).toBeInstanceOf(LoggingNotificationSender);
  });
});
```

- [ ] **Step 4: Confirm failure and add the handle adapter plus injectable Web Push client**

Run: `npx vitest run tests/unit/notifications/target-handle-adapter.test.ts tests/unit/notifications/notifications-container.test.ts`
Expected: FAIL because the adapter and injectable client do not exist.

```ts
// src/modules/notifications/logic/target-handle.adapter.ts
export type ReadHandle = { kind: 'web'; subscription: WebPushSubscription } | { kind: 'opaque'; handle: string };

@injectable()
export class TargetHandleAdapter {
  constructor(
    @inject(NOTIFICATION_TYPES.WebPushSubscriptionCodec)
    private readonly codec: WebPushSubscriptionCodec,
  ) {}

  read(platform: NotificationPlatform, handle: string): ReadHandle {
    if (platform === 'web') {
      return { kind: 'web', subscription: this.codec.decode(handle) };
    }
    throw new UnsupportedHandleException(platform);
  }
}
```

```ts
// src/modules/notifications/data/web-push.client.ts
import webpush from 'web-push';

@injectable()
export class WebPushClient {
  constructor(@inject(CORE_TYPES.Config) config: AppConfig) {
    const { vapidSubject, vapidPublicKey, vapidPrivateKey } = config.notifications;
    if (!(vapidSubject && vapidPublicKey && vapidPrivateKey)) {
      throw new Error('Web Push sender requires VAPID configuration');
    }
    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  send(subscription: WebPushSubscription, payload: string, options: WebPushOptions): Promise<void> {
    return webpush.sendNotification(subscription, payload, options);
  }
}
```

`WebPushNotificationSender` now injects `WebPushClient` and calls `this.webpush.send(...)`; the direct `web-push` import moves only into `web-push.client.ts`. Update `tests/unit/notifications/web-push-notification-sender.test.ts` to mock `WebPushClient` by injection and delete all `vi.hoisted`/`vi.resetModules`/`vi.doMock` blocks. Update the earlier Web Push spec §6 sentence to say the client adapter configures VAPID once in its constructor.

- [ ] **Step 5: Reject non-web handles at registration under the webpush provider**

```ts
// tests/integration/notifications/notification-target-api.test.ts
it('rejects an iOS target when the webpush provider is selected', async () => {
  const { app } = await createTestApp({ notificationProvider: 'webpush' });
  const response = await registerTarget(app, { platform: 'ios', handle: 'device-token' });
  expect(response.status).toBe(400);
  expect(response.body.error.code).toBe('UNSUPPORTED_HANDLE');
});
```

```ts
// src/modules/notifications/logic/notification-target.service.ts
if (input.platform !== 'web' && this.config.notifications.provider === 'webpush') {
  throw new UnsupportedHandleException(input.platform);
}
```

- [ ] **Step 6: Collapse subscription shapes and repository duplication (N4, N6)**

```ts
// src/modules/notifications/data/web-push-subscription.codec.ts
export type WebPushSubscriptionInput = z.infer<typeof webPushSubscriptionSchema>;

encodeSubscription(input: WebPushSubscriptionInput): string {
  return this.seal({
    endpoint: input.endpoint,
    keys: { p256dh: input.p256dh, auth: input.auth },
  });
}
```

`NotificationTargetService` calls `this.codec.encodeSubscription(input.subscription)` directly; delete the manual nested mapping. In `PostgresNotificationTargetRepository`, add `private insertTarget(tx, input)` and `private activeForUser(userId)` helpers used by both create paths and all six active predicates. Remove `create()` and `countActive()` from the production port and update `notification-target-repository.test.ts` to exercise `createWithinLimit`/`listActive` instead.

- [ ] **Step 7: Replace duplicated exception classes and unused job shape (N7, N9)**

```ts
// src/modules/notifications/data/notification-errors.ts
export const providerDeliveryFailed = (cause: unknown): AppError =>
  new AppError(ErrorCode.INTERNAL_ERROR, 'Notification provider delivery failed', { cause });

export const storedHandleInvalid = (cause: unknown): AppError =>
  new AppError(ErrorCode.INTERNAL_ERROR, 'Stored notification handle is invalid', { cause });

export const targetLimitReached = (max: number): DomainError =>
  new TargetLimitException(max);
```

Keep all public codes unchanged and leave `ErrorMapper` untouched. In `notification-delivery.worker.ts`, replace the inline `{ outboxId: string }` job data with `NotificationDeliveryJob`. Rewrite the `NoopNotificationPublisher` comment as a permanent disabled-notifications adapter description.

- [ ] **Step 8: Add a narrow enqueue port and close the remaining test seams (N8, N9, N10)**

```ts
// src/modules/notifications/logic/ports/notification-enqueuer.ts
export interface NotificationEnqueuer {
  enqueue(outboxId: string): Promise<void>;
}
```

`NotificationPublisherService` and `NotificationReconcilerService` depend on this port; `NotificationDeliveryQueue` implements it. Add tests for: startup drain with seeded backlog through `TestApp`, worker → sender invocation with a fake `NotificationSender`, config read through `AppConfig.from`, strict union rejection of unknown fields, and malformed base64url codec decode. Keep the reconciler's no-progress break and add no claim state.

- [ ] **Step 9: Verify and commit notification seams**

Run: `npx vitest run tests/unit/notifications tests/integration/notifications`
Expected: all PASS with no module-registry mock hacks.
Run: `npm run verify && npm run db:check`
Expected: all checks PASS.

```bash
git add src/modules/notifications src/core/notifications docs/superpowers/specs/2026-11-24-notifications-web-push-design.md tests/unit/notifications tests/integration/notifications
git commit -m "refactor(notifications): deepen payload, handle, and sender seams"
```

---

### Task 8: Remove E2EE N+1 and redundant validation (R3, R4)

**Files:**
- Modify: `src/modules/e2ee/logic/e2ee-device.service.ts`
- Modify: `src/modules/e2ee/logic/e2ee-key.service.ts`
- Modify: `src/modules/e2ee/logic/ports/e2ee-registry.repository.ts`
- Modify: `src/modules/e2ee/data/postgres-e2ee-registry.repository.ts`
- Modify: `src/modules/e2ee/web/e2ee.controller.ts`
- Modify: `src/modules/e2ee/web/routes/e2ee.router.ts`
- Test: `tests/unit/e2ee/e2ee-device-listing.test.ts`
- Test: `tests/integration/e2ee/device-pagination.test.ts`
- Test: `tests/unit/e2ee/one-time-prekey-validation.test.ts`

**Interfaces:**
- Consumes: `E2eeRegistryRepository`, `E2eeKeyService`.
- Produces:
  - `countOneTimePrekeysByDevices(userId): Promise<Map<string, number>>`
  - `listForUser(userId, { cursor?, limit? })` with `meta.pagination`.
  - `assertOneTimePrekey(input)`.

- [ ] **Step 1: Write the failing bulk-count and pagination tests**

```ts
// tests/unit/e2ee/e2ee-device-listing.test.ts
import { describe, expect, it, vi } from 'vitest';
import { E2eeDeviceService } from '@/modules/e2ee/logic/e2ee-device.service.js';

describe('E2EE device listing (R3)', () => {
  it('uses one bulk count query for three devices', async () => {
    const registry = {
      listByUser: vi.fn().mockResolvedValue([
        { deviceId: 'd1' },
        { deviceId: 'd2' },
        { deviceId: 'd3' },
      ]),
      countOneTimePrekeysByDevices: vi.fn().mockResolvedValue(new Map([['d1', 1], ['d2', 0], ['d3', 2]])),
    };
    const service = new E2eeDeviceService(registry as never, {} as never);

    const result = await service.listForUser('user-1', { limit: 50 });

    expect(registry.countOneTimePrekeys).toBeUndefined();
    expect(registry.countOneTimePrekeysByDevices).toHaveBeenCalledTimes(1);
    expect(result.map((item) => item.hasOneTimePreKeys)).toEqual([true, false, true]);
  });
});
```

- [ ] **Step 2: Confirm failure and implement bulk counts**

Run: `npx vitest run tests/unit/e2ee/e2ee-device-listing.test.ts`
Expected: FAIL because the bulk port method does not exist.

```ts
// src/modules/e2ee/logic/ports/e2ee-registry.repository.ts
countOneTimePrekeysByDevices(userId: string): Promise<Map<string, number>>;
```

```ts
// src/modules/e2ee/data/postgres-e2ee-registry.repository.ts
async countOneTimePrekeysByDevices(userId: string): Promise<Map<string, number>> {
  const rows = await this.db
    .select({ deviceId: oneTimePrekeys.deviceId, count: count() })
    .from(oneTimePrekeys)
    .innerJoin(devices, eq(oneTimePrekeys.deviceId, devices.id))
    .where(and(eq(devices.userId, userId), gt(oneTimePrekeys.remaining, 0)))
    .groupBy(oneTimePrekeys.deviceId);
  return new Map(rows.map((row) => [row.deviceId, Number(row.count)]));
}
```

- [ ] **Step 3: Write the failing pagination contract test**

```ts
// tests/integration/e2ee/device-pagination.test.ts
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestApp } from '../../helpers/test-app.js';

describe('E2EE device pagination (R3)', () => {
  it('returns a default cap and nextCursor in meta.pagination', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/api/e2ee/devices');
    expect(response.status).toBe(200);
    expect(response.body.data.length).toBeLessThanOrEqual(50);
    expect(response.body.meta.pagination).toHaveProperty('nextCursor');
  });
});
```

- [ ] **Step 4: Confirm failure and add keyset pagination**

Run: `npx vitest run tests/integration/e2ee/device-pagination.test.ts`
Expected: FAIL because no pagination metadata is emitted.

```ts
// src/modules/e2ee/logic/e2ee-device.service.ts
async listForUser(
  userId: string,
  options: { cursor?: string; limit?: number } = {},
): Promise<Paged<E2eeDeviceListing>> {
  const limit = Math.min(options.limit ?? 50, 100);
  const rows = await this.registry.listByUser(userId, { cursor: options.cursor, limit: limit + 1 });
  const counts = await this.registry.countOneTimePrekeysByDevices(userId);
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map((device) => ({
    device,
    hasOneTimePreKeys: (counts.get(device.deviceId) ?? 0) > 0,
  }));
  return { items, nextCursor: hasMore ? items.at(-1)?.device.deviceId ?? null : null };
}
```

`E2eeController` returns `apiResponse.paginated(res, result.items, { requestId, pagination: { nextCursor, limit } })`. Add `cursor`/`limit` query validation to `e2ee.router.ts` using existing Zod helpers.

- [ ] **Step 5: Extract per-prekey validation**

```ts
// tests/unit/e2ee/one-time-prekey-validation.test.ts
import { describe, expect, it, vi } from 'vitest';
import { E2eeDeviceService } from '@/modules/e2ee/logic/e2ee-device.service.js';

describe('one-time prekey validation (R4)', () => {
  it('validates stable device material once and each prekey once', async () => {
    const keys = {
      assertRegistrationInput: vi.fn(),
      assertOneTimePrekey: vi.fn(),
    };
    const service = new E2eeDeviceService({} as never, keys as never);
    const input = { oneTimePrekeys: ['pk1', 'pk2', 'pk3'] };

    await service.register('user-1', 'device-1', input as never);

    expect(keys.assertRegistrationInput).toHaveBeenCalledTimes(1);
    expect(keys.assertOneTimePrekey).toHaveBeenCalledTimes(3);
  });
});
```

- [ ] **Step 6: Confirm failure and implement the narrow assertion**

Run: `npx vitest run tests/unit/e2ee/one-time-prekey-validation.test.ts`
Expected: FAIL because `assertOneTimePrekey` does not exist.

```ts
// src/modules/e2ee/logic/e2ee-key.service.ts
assertOneTimePrekey(prekey: string): void {
  if (!this.isValidPrekey(prekey)) {
    throw new InvalidOneTimePrekeyException();
  }
}
```

In `E2eeDeviceService`, call `this.keys.assertRegistrationInput({ ...input, oneTimePrekeys: [] })` once, then iterate over `input.oneTimePrekeys` calling `assertOneTimePrekey`. Keep existing exception order by validating stable fields first.

- [ ] **Step 7: Verify and commit E2EE changes**

Run: `npx vitest run tests/unit/e2ee tests/integration/e2ee`
Expected: all PASS.
Run: `npm run verify && npm run db:check`
Expected: all checks PASS.

```bash
git add src/modules/e2ee tests/unit/e2ee tests/integration/e2ee
git commit -m "refactor(e2ee): batch prekey counts and paginate device listings"
```

---

### Task 9: Unify media upload policy, scanning, disposal, and local image pins (R5–R8, R13, R6)

**Files:**
- Modify: `src/modules/media/logic/media.service.ts`
- Create: `src/modules/media/logic/media-upload-policy.ts`
- Create: `src/modules/media/logic/media-scan-committer.ts`
- Modify: `src/modules/media/logic/media-object-key.factory.ts`
- Modify: `src/core/config/app.config.ts`
- Modify: `src/modules/media/data/clamav-virus.scanner.ts`
- Modify: `src/modules/media/data/s3-object.store.ts`
- Modify: `src/modules/media/logic/ports/object-store.ts`
- Modify: `src/modules/media/media.module.ts`
- Modify: `docker-compose.yml`
- Test: `tests/unit/media/media-upload-policy.test.ts`
- Test: `tests/unit/media/media-scan-committer.test.ts`
- Test: `tests/unit/media/clamav-byte-cap.test.ts`
- Test: `tests/unit/media/s3-object-store.test.ts`

**Interfaces:**
- Consumes: `ObjectStore`, `VirusScanner`, `MediaObjectRepository`.
- Produces:
  - `MediaUploadPolicy.assert(contentType, bytes)` and `extensionFor(contentType)`.
  - `MediaScanCommitter.commit(record, outcome)`.
  - `ObjectStore.dispose(): Promise<void>`.

- [ ] **Step 1: Write failing policy tests**

```ts
// tests/unit/media/media-upload-policy.test.ts
import { describe, expect, it } from 'vitest';
import { MediaUploadPolicy } from '@/modules/media/logic/media-upload-policy.js';

describe('media upload policy (R6)', () => {
  it('fails at boot when an allowed content type has no extension', () => {
    expect(() => MediaUploadPolicy.from('image/custom')).toThrow(/extension/);
  });

  it('returns the configured extension for an allowed type', () => {
    const policy = MediaUploadPolicy.from('image/png,image/jpeg');
    expect(policy.extensionFor('image/png')).toBe('png');
  });
});
```

- [ ] **Step 2: Confirm failure and implement the policy seam**

Run: `npx vitest run tests/unit/media/media-upload-policy.test.ts`
Expected: FAIL because the policy class does not exist.

```ts
// src/modules/media/logic/media-upload-policy.ts
const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'application/pdf': 'pdf',
};

@injectable()
export class MediaUploadPolicy {
  private constructor(private readonly allowed: Map<string, string>) {}

  static from(configuredContentTypes: string): MediaUploadPolicy {
    const allowed = new Map<string, string>();
    for (const contentType of configuredContentTypes.split(',').map((value) => value.trim())) {
      const extension = EXTENSIONS[contentType];
      if (!extension) throw new Error(`No extension mapping for allowed content type ${contentType}`);
      allowed.set(contentType, extension);
    }
    return new MediaUploadPolicy(allowed);
  }

  assert(contentType: string, bytes: number): void {
    if (!this.allowed.has(contentType)) throw new UnsupportedMediaTypeException(contentType);
    if (bytes <= 0) throw new InvalidMediaSizeException();
  }

  extensionFor(contentType: string): string {
    const extension = this.allowed.get(contentType);
    if (!extension) throw new UnsupportedMediaTypeException(contentType);
    return extension;
  }
}
```

`AppConfig` constructs this policy once; `MediaService` calls `this.policy.assert(...)`; `MediaObjectKeyFactory` calls `this.policy.extensionFor(...)`. Keep `MEDIA_ALLOWED_CONTENT_TYPES` unchanged.

- [ ] **Step 3: Write failing scan-committer tests**

```ts
// tests/unit/media/media-scan-committer.test.ts
import { describe, expect, it, vi } from 'vitest';
import { MediaScanCommitter } from '@/modules/media/logic/media-scan-committer.js';

describe('media scan commit (R5)', () => {
  it('transitions to ready once for both upload flows', async () => {
    const objects = { transitionToReady: vi.fn().mockResolvedValue(undefined) };
    const committer = new MediaScanCommitter(objects as never);

    await committer.commit({ id: 'media-1', userId: 'user-1' }, { verdict: 'clean', signature: 'sig' });

    expect(objects.transitionToReady).toHaveBeenCalledWith('media-1', 'user-1', 'sig');
  });
});
```

- [ ] **Step 4: Confirm failure and unify duplicated media flows**

Run: `npx vitest run tests/unit/media/media-scan-committer.test.ts`
Expected: FAIL because the committer does not exist.

```ts
// src/modules/media/logic/media-scan-committer.ts
@injectable()
export class MediaScanCommitter {
  constructor(@inject(MEDIA_TYPES.MediaObjectRepository) private readonly objects: MediaObjectRepository) {}

  async commit(record: MediaRecord, outcome: ScanOutcome): Promise<void> {
    if (outcome.verdict === 'infected') {
      await this.objects.transitionToQuarantined(record.id, record.userId, outcome.signature, null);
      return;
    }
    await this.objects.transitionToReady(record.id, record.userId, outcome.signature);
  }
}
```

In `MediaService`, add `assertUploadPolicy()` and `verifyStoredObject()` private methods used by both `initiate()`/`finalize()` and `storeAndScan()`. Delete the `VirusScannerException` branch at lines 247-255 because `scanWithHash()` already converts it to `MediaScanUnavailableException`.

- [ ] **Step 5: Add ClamAV byte cap and S3 disposal**

```ts
// tests/unit/media/clamav-byte-cap.test.ts
import { describe, expect, it } from 'vitest';
import { ClamAVVirusScanner } from '@/modules/media/data/clamav-virus.scanner.js';

describe('ClamAV response bound (R7)', () => {
  it('fails when the INSTREAM response exceeds the byte cap', async () => {
    const scanner = new ClamAVVirusScanner({ host: '127.0.0.1', port: 3310, maxResponseBytes: 64 } as never, {} as never);
    await expect(scanner.scanWithHash(Buffer.alloc(32), 'hash')).rejects.toThrow(/response too large/);
  });
});
```

- [ ] **Step 6: Confirm failure and implement adapter bounds**

Run: `npx vitest run tests/unit/media/clamav-byte-cap.test.ts tests/unit/media/s3-object-store.test.ts`
Expected: FAIL because the byte cap and disposal seam do not exist.

```ts
// src/modules/media/data/clamav-virus.scanner.ts
responseSize += Buffer.byteLength(chunk);
if (responseSize > this.config.maxResponseBytes) {
  socket.destroy();
  throw new VirusScannerException('ClamAV response too large');
}
```

```ts
// src/modules/media/logic/ports/object-store.ts
export interface ObjectStore {
  head(key: string, versionId?: string): Promise<ObjectHead>;
  get(key: string): Promise<Buffer>;
  put(input: PutObjectInput): Promise<void>;
  delete(key: string): Promise<void>;
  dispose(): Promise<void>;
}
```

```ts
// src/modules/media/data/s3-object.store.ts
async dispose(): Promise<void> {
  this.client.destroy();
}
```

```ts
// src/modules/media/media.module.ts
async dispose(): Promise<void> {
  await this.container.get<ObjectStore>(MEDIA_TYPES.ObjectStore).dispose();
  this.container.unbindAll();
}
```

Add `MEDIA_CLAMAV_MAX_RESPONSE_BYTES` to `AppConfig`, `.env.example`, `README.md`, and `src/types/env.d.ts` with a default of `65536`.

- [ ] **Step 7: Pin local infrastructure images**

```yaml
# docker-compose.yml
minio:
  image: minio/minio:RELEASE.2025-04-22T22-12-26Z
coturn:
  image: coturn/coturn:4.6.2
clamav:
  image: clamav/clamav:1.4.2
pgbouncer:
  image: pgbouncer/pgbouncer:1.24.1
```

Keep the existing local default credentials but add a comment in `docker-compose.yml` and a README note that they are development-only.

- [ ] **Step 8: Verify and commit media changes**

Run: `npx vitest run tests/unit/media`
Expected: all PASS.
Run: `npm run verify && npm run db:check`
Expected: all checks PASS.

```bash
git add src/modules/media src/core/config docker-compose.yml .env.example README.md tests/unit/media
git commit -m "refactor(media): unify upload policy, scan commit, and adapter disposal"
```

---

### Task 10: Move module-owned errors behind registered catalogs (A13, N7 completion)

**Files:**
- Modify: `src/core/errors/domain.error.ts`
- Modify: `src/core/errors/error-mapper.ts`
- Create: `src/core/errors/module-error-catalog.ts`
- Create: `src/modules/messages/logic/message.errors.ts`
- Create: `src/modules/e2ee/logic/e2ee.errors.ts`
- Create: `src/modules/media/logic/media.errors.ts`
- Create: `src/modules/notifications/logic/notification.errors.ts`
- Modify: `src/app/application.ts`
- Test: `tests/unit/errors/module-error-catalog.test.ts`

**Interfaces:**
- Consumes: `AppError`, `DomainError`, `ErrorCode`, `ErrorMapper`.
- Produces: `ModuleErrorCatalog.register(mapper: ErrorMapper): void`.

- [ ] **Step 1: Write the failing catalog registration test**

```ts
// tests/unit/errors/module-error-catalog.test.ts
import { describe, expect, it } from 'vitest';
import { messageErrorCatalog } from '@/modules/messages/logic/message.errors.js';
import { ErrorMapper } from '@/core/errors/error-mapper.js';

describe('module error catalogs (A13)', () => {
  it('registers chat errors without changing mapped statuses', () => {
    const mapper = new ErrorMapper({} as never);
    messageErrorCatalog.register(mapper);
    const response = mapper.map(new ChatNotFoundException());
    expect(response.status).toBe(404);
  });
});
```

- [ ] **Step 2: Confirm failure and implement registration**

Run: `npx vitest run tests/unit/errors/module-error-catalog.test.ts`
Expected: FAIL because catalogs do not exist.

```ts
// src/core/errors/module-error-catalog.ts
export interface ModuleErrorCatalog {
  register(mapper: ErrorMapper): void;
}

export const combineErrorCatalogs =
  (...catalogs: ModuleErrorCatalog[]): ModuleErrorCatalog => ({
    register(mapper) {
      for (const catalog of catalogs) catalog.register(mapper);
    },
  });
```

```ts
// src/modules/messages/logic/message.errors.ts
export const messageErrorCatalog: ModuleErrorCatalog = {
  register(mapper) {
    mapper.registerCode(ErrorCode.CHAT_NOT_FOUND, 404);
    mapper.registerCode(ErrorCode.MESSAGE_NOT_FOUND, 404);
    mapper.registerCode(ErrorCode.CHAT_MEMBER_LIMIT, 409);
  },
};
```

Create equivalent catalogs for E2EE, media, and notification errors. Keep only cross-module codes in `domain.error.ts`; `ErrorMapper` remains the only status chooser.

- [ ] **Step 3: Register catalogs at application bootstrap**

```ts
// src/app/application.ts
combineErrorCatalogs(
  messageErrorCatalog,
  e2eeErrorCatalog,
  mediaErrorCatalog,
  notificationErrorCatalog,
).register(this.container.errorMapper);
```

- [ ] **Step 4: Verify and commit error locality**

Run: `npx vitest run tests/unit/errors tests/integration` (full integration suite)
Expected: all PASS and no status-code changes.
Run: `npm run verify`
Expected: all checks PASS.

```bash
git add src/core/errors src/modules/*/logic/*errors.ts src/app/application.ts tests/unit/errors
git commit -m "refactor(errors): register module-owned error catalogs"
```

---

### Task 11: Final verification, documentation alignment, and cleanup

**Files:**
- Modify: `README.md`
- Modify: `.env.example`
- Modify: `docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md`
- Test: `tests/unit/openapi/final-contract-check.test.ts`

**Interfaces:**
- Consumes: all tasks above.
- Produces: an accurate final state and no stale docs.

- [ ] **Step 1: Assert OpenAPI operations and error codes**

```ts
// tests/unit/openapi/final-contract-check.test.ts
import { describe, expect, it } from 'vitest';
import { buildApiDocument } from '@/core/http/openapi/api-document.builder.js';

describe('final OpenAPI contract', () => {
  it('contains every documented operation exactly once', () => {
    const document = buildApiDocument();
    const ids = Object.values(document.paths).flatMap((path) =>
      Object.values(path).map((operation) => operation.operationId),
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('notifications.createTarget');
    expect(ids).toContain('auth.oauth.github.callback');
  });
});
```

- [ ] **Step 2: Add a final contract test that all finding IDs are referenced in plan tasks**

```ts
// tests/unit/openapi/final-contract-check.test.ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('quality refactor coverage', () => {
  it('references every finding ID in the implementation plan', () => {
    const spec = readFileSync('docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md', 'utf8');
    const plan = readFileSync('docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md', 'utf8');
    const ids = [...spec.matchAll(/\b([NAMR]\d{1,2})\b/g)].map((match) => match[1]);
    const unique = [...new Set(ids)];
    for (const id of unique) expect(plan, `${id} has no plan task`).toContain(id);
  });
});
```

- [ ] **Step 3: Run the full verification matrix**

Run: `npm run verify`
Expected: typecheck, lint, build, and all tests PASS.
Run: `npm run db:check`
Expected: `Everything's fine 🐶🔥`.
Run: `npm audit --omit=dev`
Expected: 0 vulnerabilities.

- [ ] **Step 4: Smoke-test affected HTTP paths**

Run the app locally with notification logging mode and `DOCS_ENABLED=true`. Verify:
- `POST /api/auth/password/forgot` returns 202 for an unknown email and a known email.
- Login lockout returns 423 with `Retry-After` after the configured attempts.
- `POST /api/e2ee/devices` and `GET /api/e2ee/devices` return the documented paginated envelope.
- `POST /api/notifications/targets` rejects a non-web target under `webpush` and accepts a web target under `webpush` with valid VAPID test keys.
- `GET /api/docs` and `GET /api/openapi.json` load with CSP still present on API responses.
- `GET /metrics` without a token returns 401 with `WWW-Authenticate` and the standard envelope.

Stop every process and remove temporary users after the smoke test.

- [ ] **Step 5: Confirm clean state and commit docs alignment**

```bash
git status --short
npm run verify
git add README.md .env.example docs/superpowers
git commit -m "docs: align quality refactor design with delivered code"
```

Expected before commit: only intended documentation changes remain; no `.env` or secret files are staged.

## Self-review record

- Spec coverage: every ID in §4 appears in at least one task Files/Interfaces/Step block; N1–N10 → Task 7, M1–M10 → Tasks 5–6, A1–A13 → Tasks 1–5 and 10, R1–R13 → Tasks 4, 8–10.
- Intentional behavior changes from spec §6 are pinned in Tasks 1, 2, 3, 4, 7, 8, and 9.
- No new dependencies are introduced; all helpers use existing classes, Zod, Express, Drizzle, and Node built-ins.
- Type names are consistent across task Interfaces and code snippets: `NotificationPayloadCodec`, `TargetHandleAdapter`, `WebPushClient`, `PrincipalReader`, `MessagesRouteRegistrar`, `MessageSendCoordinator`, `ModuleErrorCatalog`, `MediaUploadPolicy`, `MediaScanCommitter`, `RedisRateLimiterFactory`.
- The only superseded prior decision is the Web Push constructor-side-effect sentence and the 12-argument config constructor, both recorded in spec §7.
