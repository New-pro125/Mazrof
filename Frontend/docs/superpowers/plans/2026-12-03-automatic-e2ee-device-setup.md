# Automatic E2EE Device Setup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in, verified browser generates its own E2EE key material, stores private keys in IndexedDB as non-extractable `CryptoKey` objects, registers the public bundle automatically, and shows a read-only Settings status — with no registration form or prompt.

**Architecture:** Add one read-only backend endpoint (`GET /api/e2ee/devices/current`) so the browser learns its real auth-device id. On the frontend, add `client/crypto.ts` (WebCrypto Ed25519/X25519), `client/key-store.ts` (IndexedDB), `client/bootstrap.ts` (orchestration state machine), a global client provider under `SessionProvider`, and a separate read-only Settings panel. The existing auth-session `DevicesList` stays untouched.

**Tech Stack:** Express 5 + Inversify 8 + Drizzle + Zod + Vitest/Supertest (backend); Next 14 App Router + React + native WebCrypto + IndexedDB + server actions + Jest (frontend).

**Spec:** `Frontend/docs/superpowers/specs/2026-12-03-automatic-e2ee-device-setup-design.md`

## Global Constraints

- Use `pnpm` only. Never use `npm` or `npx`.
- Work inline on local `main`. Do **not** push, open a PR, merge, or rewrite history.
- TDD: write the failing test, run it red, implement, run it green, then commit.
- Stage exact changed/new paths only. Never `git add -A`, `git add .`, or a bare directory.
- Do not run `pnpm run build` in `Frontend/` while a Next dev server is running.
- No backend database schema change and no migration.
- E2EE slice scope is device setup only. Secret-chat send/receive, message crypto, prekey replenishment, and media stay out.
- Private key material must never cross a server action, network request, log, toast, or error message.
- The Settings panel is read-only except for an explicit, confirmed reset. There is no manual registration UI.
- Follow `backend/AGENTS.md` and `Frontend/AGENTS.MD` layer/boundary rules. `Frontend/features/*/index.ts` must stay client-safe.
- Update `docs/frontend-refactor-and-backend-integration-audit.md` with the decision and verification evidence.

## Review Focus

- The current-device endpoint must return only the caller's own device and never private/prekey material; pinned by backend integration tests.
- Keys are stored per backend device id, not just per user id; pinned by the key-store per-device test and the bootstrap current-device wiring.
- Registration input contains public values only; pinned by a bootstrap test that inspects the exact `registerDeviceAction` argument.
- Missing or mismatched local keys never auto-rotate; they produce `keys_missing` until an explicit confirmed reset; pinned by bootstrap and panel tests.
- A registration conflict is reconciled through the current-device endpoint. `E2EE_DEVICE_CONFLICT` must map to its own action code instead of the generic `RATE_LIMITED` → `CONFLICT` bucket; pinned by the shared error test.
- Pending-rotation reconciliation handles a lost rotation response: promote only when server public keys match, otherwise clear without destroying the prior active material.
- Existing Settings tests stay green: they mock the E2EE barrel, and `E2eeStatus` itself renders `null` when its provider context is absent.

---

### Task 1: Backend current-device service method

**Files:**
- Create: `backend/tests/unit/e2ee/e2ee-device-current.test.ts`
- Modify: `backend/src/modules/e2ee/logic/e2ee-device.service.ts`

**Interfaces:**
- Consumes: existing `E2eeRegistryRepository.findByUserAndDevice` and `countOneTimePrekeysByDevices`.
- Produces: `E2eeDeviceService.findForDevice(userId: string, deviceId: string): Promise<E2eeDeviceListing | null>`.

- [ ] **Step 1: Write the failing unit test**

Create `backend/tests/unit/e2ee/e2ee-device-current.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest';
import { E2eeDeviceRecord } from '@/modules/e2ee/logic/entities/e2ee-device-record.js';
import { E2eeDeviceService } from '@/modules/e2ee/logic/e2ee-device.service.js';

const at = new Date('2026-12-03T00:00:00.000Z');
const deviceId = '00000000-0000-7000-8000-000000000001';

function device(): E2eeDeviceRecord {
  return new E2eeDeviceRecord(
    deviceId,
    'user-1',
    'signing',
    'identity',
    'identity-signature',
    1,
    'prekey',
    'prekey-signature',
    at,
    at,
    null,
  );
}

describe('E2eeDeviceService.findForDevice', () => {
  it('returns the caller listing with prekey availability', async () => {
    const registry = {
      findByUserAndDevice: vi.fn(async () => device()),
      countOneTimePrekeysByDevices: vi.fn(async () => new Map([[deviceId, 2]])),
      countOneTimePrekeys: vi.fn(() =>
        Promise.reject(new Error('findForDevice must not issue a per-device count')),
      ),
    };
    const service = new E2eeDeviceService(registry as never, {} as never);

    const result = await service.findForDevice('user-1', deviceId);

    expect(registry.findByUserAndDevice).toHaveBeenCalledWith('user-1', deviceId);
    expect(registry.countOneTimePrekeysByDevices).toHaveBeenCalledWith('user-1');
    expect(registry.countOneTimePrekeys).not.toHaveBeenCalled();
    expect(result).toMatchObject({ device: { deviceId }, hasOneTimePreKeys: true });
  });

  it('returns null without counting prekeys when the device is unregistered', async () => {
    const registry = {
      findByUserAndDevice: vi.fn(async () => null),
      countOneTimePrekeysByDevices: vi.fn(async () => new Map<string, number>()),
      countOneTimePrekeys: vi.fn(),
    };
    const service = new E2eeDeviceService(registry as never, {} as never);

    await expect(service.findForDevice('user-1', deviceId)).resolves.toBeNull();
    expect(registry.countOneTimePrekeysByDevices).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
cd backend
pnpm test -- tests/unit/e2ee/e2ee-device-current.test.ts
```

Expected: FAIL with `service.findForDevice is not a function`.

- [ ] **Step 3: Implement `findForDevice`**

Add this method to `backend/src/modules/e2ee/logic/e2ee-device.service.ts` immediately after `listForUser`:

```ts
  async findForDevice(userId: string, deviceId: string): Promise<E2eeDeviceListing | null> {
    const device = await this.registry.findByUserAndDevice(userId, deviceId);

    if (!device) {
      return null;
    }

    const counts = await this.registry.countOneTimePrekeysByDevices(userId);

    return {
      device,
      hasOneTimePreKeys: (counts.get(device.deviceId) ?? 0) > 0,
    };
  }
```

- [ ] **Step 4: Run the focused test**

Run:

```bash
cd backend
pnpm test -- tests/unit/e2ee/e2ee-device-current.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/modules/e2ee/logic/e2ee-device.service.ts backend/tests/unit/e2ee/e2ee-device-current.test.ts
git commit -m "feat(e2ee): add current-device service lookup"
```

---

### Task 2: Backend current-device endpoint and OpenAPI contract

**Files:**
- Modify: `backend/src/modules/e2ee/web/e2ee.controller.ts`
- Modify: `backend/src/modules/e2ee/web/routes/e2ee.router.ts`
- Modify: `backend/src/modules/e2ee/web/dto/e2ee.openapi.ts`
- Modify: `backend/tests/integration/e2ee/e2ee-api.test.ts`

**Interfaces:**
- Consumes: `E2eeDeviceService.findForDevice` from Task 1; `ApiResponse.ok`; existing `presentDevice` mapping.
- Produces: `GET /api/e2ee/devices/current` returning `{ deviceId: string, device: E2eeDevice | null }`; operation id `e2ee.currentDevice`.

- [ ] **Step 1: Extend the failing integration test first**

Open `backend/tests/integration/e2ee/e2ee-api.test.ts` and add a new `it` block inside `describe('/api/e2ee', ...)` after the first test:

```ts
  it('reports the current token device and its registration without private material', async () => {
    const app = await TestApp.create();
    const fixture = new MessagingApiFixture(app);

    try {
      await app.clearDatabase();
      const user = await fixture.verifiedUser('Current E2EE Device User');

      const before = await app.request.get('/api/e2ee/devices/current').set(user.headers);
      expect(before.status).toBe(200);
      expect(before.body.data.deviceId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(before.body.data.device).toBeNull();

      const created = await app.request
        .post('/api/e2ee/devices')
        .set(user.headers)
        .send(makeE2eeRegistration(2));
      expect(created.status).toBe(201);

      const after = await app.request.get('/api/e2ee/devices/current').set(user.headers);
      expect(after.status).toBe(200);
      expect(after.body.data).toMatchObject({
        deviceId: created.body.data.deviceId,
        device: {
          deviceId: created.body.data.deviceId,
          userId: user.id,
          identityPublicKey: created.body.data.identityPublicKey,
          signingPublicKey: created.body.data.signingPublicKey,
          identitySignature: created.body.data.identitySignature,
          signedPrekeyId: created.body.data.signedPrekeyId,
          hasOneTimePreKeys: true,
          rotatedAt: null,
        },
      });
      expect(after.body.data.device).not.toHaveProperty('signedPrekeyPublicKey');
      expect(after.body.data.device).not.toHaveProperty('oneTimePrekeys');
    } finally {
      await app.close();
    }
  });

  it('documents the current-device operation in OpenAPI', async () => {
    const app = await TestApp.create();

    try {
      const docs = await app.request.get('/api/openapi.json');
      expect(docs.status).toBe(200);
      const paths = docs.body.paths as Record<
        string,
        { get?: { operationId?: string } } | undefined
      >;
      expect(paths['/api/e2ee/devices/current']?.get?.operationId).toBe('e2ee.currentDevice');
    } finally {
      await app.close();
    }
  });
```

Also extend the existing `requires bearer authentication and a verified email` test with the current route:

```ts
      const anonymousCurrent = await app.request.get('/api/e2ee/devices/current');
      expect(anonymousCurrent.status).toBe(401);

      const unverifiedCurrent = await app.request
        .get('/api/e2ee/devices/current')
        .set(unverified.headers);
      expect(unverifiedCurrent.status).toBe(403);
      expect(unverifiedCurrent.body.error.code).toBe('EMAIL_NOT_VERIFIED');
```

- [ ] **Step 2: Run the focused integration test to verify it fails**

Run:

```bash
cd backend
pnpm test -- tests/integration/e2ee/e2ee-api.test.ts
```

Expected: FAIL with `404` for `/api/e2ee/devices/current` (and the OpenAPI operation missing).

- [ ] **Step 3: Add the controller method**

In `backend/src/modules/e2ee/web/e2ee.controller.ts`, add this method after `listMine`:

```ts
  current: RequestHandler = async (req, res) => {
    const { userId, deviceId } = this.requireAuth(req);
    const listing = await this.devices.findForDevice(userId, deviceId);

    this.response.ok(res, {
      deviceId,
      device: listing ? this.presentDevice(listing) : null,
    });
  };
```

- [ ] **Step 4: Add the OpenAPI contract**

In `backend/src/modules/e2ee/web/dto/e2ee.openapi.ts`, add the current-device schema and response after `deviceListResponse`:

```ts
const currentDeviceSchema = z
  .object({
    deviceId: z.uuid(),
    device: deviceSchema.nullable(),
  })
  .meta({ id: 'E2eeCurrentDevice' });

const currentDeviceResponse = successEnvelope(
  currentDeviceSchema,
  'E2eeCurrentDeviceResponse',
);
```

Then add this contract inside `e2eeContracts` after `listDevices`:

```ts
  currentDevice: {
    operationId: 'e2ee.currentDevice',
    tags: ['E2EE'],
    summary: 'Get the current token device and its registration',
    description:
      'Returns the device id derived from the access token and the caller device registration, or null when the current device has not registered. This endpoint never returns private keys, prekey contents, or another user devices.',
    security: bearerSecurity,
    responses: {
      200: { description: 'The current device registration', schema: currentDeviceResponse },
      ...commonErrorResponses,
    },
  },
```

- [ ] **Step 5: Register the route**

In `backend/src/modules/e2ee/web/routes/e2ee.router.ts`, add this route after the `/devices` GET route:

```ts
    routes.get(
      '/devices/current',
      e2eeContracts.currentDevice,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<E2eeController>(E2EE_TYPES.E2eeController).current(req, res, next),
    );
```

- [ ] **Step 6: Run the focused integration test**

Run:

```bash
cd backend
pnpm test -- tests/integration/e2ee/e2ee-api.test.ts
```

Expected: PASS.

- [ ] **Step 7: Run the backend static gates for this slice**

Run:

```bash
cd backend
pnpm run typecheck
pnpm run lint
```

Expected: both exit 0. If lint reports formatting, run `pnpm run check`, then re-run `pnpm run lint`.

- [ ] **Step 8: Commit**

```bash
git add backend/src/modules/e2ee/web/e2ee.controller.ts backend/src/modules/e2ee/web/routes/e2ee.router.ts backend/src/modules/e2ee/web/dto/e2ee.openapi.ts backend/tests/integration/e2ee/e2ee-api.test.ts
git commit -m "feat(e2ee): expose the current device registration"
```

---

### Task 3: Frontend action-error code for registration conflicts

**Files:**
- Modify: `Frontend/shared/lib/action-result.ts`
- Modify: `Frontend/tests/shared/errors.test.ts`

**Interfaces:**
- Consumes: existing `toActionError` and `ActionErrorCode` union.
- Produces: `ActionErrorCode` includes `"E2EE_DEVICE_CONFLICT"`; backend `E2EE_DEVICE_CONFLICT` maps to it, while `RATE_LIMITED` keeps mapping to `CONFLICT`.

- [ ] **Step 1: Write the failing test**

Add this test to `Frontend/tests/shared/errors.test.ts` after the rate-limit test:

```ts
  it("keeps an E2EE device conflict distinct from rate limiting", () => {
    expect(
      toActionError(new AppError("E2EE_DEVICE_CONFLICT", "already registered", 409)),
    ).toMatchObject({
      code: "E2EE_DEVICE_CONFLICT",
      message: "already registered",
    });
    expect(toActionError(new AppError("RATE_LIMITED", "slow down", 429))).toMatchObject({
      code: "CONFLICT",
    });
  });
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent tests/shared/errors.test.ts
```

Expected: FAIL because the returned code is `HTTP_ERROR`.

- [ ] **Step 3: Add the code and mapping**

In `Frontend/shared/lib/action-result.ts`, add `"E2EE_DEVICE_CONFLICT"` to `ActionErrorCode`:

```ts
  | "E2EE_NOT_ALLOWED"
  | "E2EE_DEVICE_CONFLICT"
  | "NOT_FOUND"
```

Then add the mapping in `known`:

```ts
      E2EE_NOT_ALLOWED: "E2EE_NOT_ALLOWED",
      E2EE_DEVICE_CONFLICT: "E2EE_DEVICE_CONFLICT",
```

- [ ] **Step 4: Run the focused test**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent tests/shared/errors.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/shared/lib/action-result.ts Frontend/tests/shared/errors.test.ts
git commit -m "feat(e2ee): map device conflicts distinctly"
```

---

### Task 4: Frontend current-device contract, gateway, command, and action

**Files:**
- Modify: `Frontend/features/e2ee/contract/dto.ts`
- Modify: `Frontend/features/e2ee/domain/e2ee.ts`
- Modify: `Frontend/features/e2ee/server/gateway.ts`
- Modify: `Frontend/features/e2ee/server/commands.ts`
- Modify: `Frontend/features/e2ee/actions/devices.ts`
- Modify: `Frontend/features/e2ee/index.ts`
- Modify: `Frontend/features/e2ee/__tests__/server.test.ts`
- Modify: `Frontend/features/e2ee/__tests__/actions.test.ts`

**Interfaces:**
- Consumes: backend `GET /api/e2ee/devices/current` from Task 2.
- Produces: `currentDeviceDtoSchema`, `E2eeCurrentDevice`, `getCurrentDevice(token)`, `getCurrentDeviceCommand()`, `getCurrentDeviceAction(): Promise<ActionResult<E2eeCurrentDevice>>`.

- [ ] **Step 1: Write the failing gateway tests**

In `Frontend/features/e2ee/__tests__/server.test.ts`, add `getCurrentDevice` to the import list:

```ts
import {
  getCurrentDevice,
  listMyDevices,
  listUserDevices,
  registerDevice,
  replenishPrekeys,
  rotateDevice,
} from "../server/gateway";
```

Add these tests inside `describe("e2ee gateway", ...)`:

```ts
  it("maps a current device with no registration", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ deviceId, device: null });

    await expect(getCurrentDevice(token)).resolves.toEqual({ deviceId, device: null });
    expect(backendFetch).toHaveBeenCalledWith("/api/e2ee/devices/current", {
      cache: "no-store",
      token,
    });
  });

  it("maps a current registered device", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ deviceId, device: deviceDto });

    await expect(getCurrentDevice(token)).resolves.toEqual({ deviceId, device: deviceDto });
  });
```

- [ ] **Step 2: Write the failing action tests**

In `Frontend/features/e2ee/__tests__/actions.test.ts`, add `getCurrentDeviceAction` to the first import:

```ts
import { getCurrentDeviceAction, registerDeviceAction, rotateDeviceAction } from "../actions/devices";
```

Add `getCurrentDeviceCommand` to both the commands import list and the mocked commands object:

```ts
  getCurrentDeviceCommand: jest.fn(),
```

Add these tests:

```ts
  it("returns the current device from the command", async () => {
    (getCurrentDeviceCommand as jest.Mock).mockResolvedValue({ deviceId, device });

    await expect(getCurrentDeviceAction()).resolves.toEqual({
      ok: true,
      data: { deviceId, device },
    });
  });

  it("surfaces a current-device lookup failure", async () => {
    (getCurrentDeviceCommand as jest.Mock).mockRejectedValue(
      new AppError("UNAUTHORIZED", "Authentication required", 401),
    );

    await expect(getCurrentDeviceAction()).resolves.toEqual({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Authentication required", fieldErrors: undefined },
    });
  });
```

Add this import at the top of the action test:

```ts
import { AppError } from "@/shared/lib/errors";
```

- [ ] **Step 3: Run both tests to verify they fail**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/server.test.ts features/e2ee/__tests__/actions.test.ts
```

Expected: FAIL because `getCurrentDevice`, `currentDeviceDtoSchema`, and `getCurrentDeviceAction` do not exist.

- [ ] **Step 4: Add the contract and domain types**

In `Frontend/features/e2ee/contract/dto.ts`, add after `deviceDtoSchema`:

```ts
export const currentDeviceDtoSchema = z.object({
  deviceId: z.string().regex(uuidRegex),
  device: deviceDtoSchema.nullable(),
});
```

and after the existing type exports:

```ts
export type CurrentDeviceDto = z.infer<typeof currentDeviceDtoSchema>;
```

In `Frontend/features/e2ee/domain/e2ee.ts`, add after `E2eeDevice`:

```ts
export type E2eeCurrentDevice = {
  deviceId: string;
  device: E2eeDevice | null;
};
```

- [ ] **Step 5: Add the gateway call**

In `Frontend/features/e2ee/server/gateway.ts`, add `currentDeviceDtoSchema` to the DTO import and `E2eeCurrentDevice` to the domain type import. Then add after `listMyDevices`:

```ts
export async function getCurrentDevice(token: string): Promise<E2eeCurrentDevice> {
  const raw = await backendFetch<unknown>(`/api/e2ee/devices/current`, {
    cache: "no-store",
    token,
  });
  const dto = parse(currentDeviceDtoSchema, raw);

  return {
    deviceId: dto.deviceId,
    device: dto.device ? toDomainDevice(dto.device) : null,
  };
}
```

- [ ] **Step 6: Add the command**

In `Frontend/features/e2ee/server/commands.ts`, add `getCurrentDevice` to the gateway import and `E2eeCurrentDevice` to the domain type import. Then add:

```ts
export async function getCurrentDeviceCommand(): Promise<E2eeCurrentDevice> {
  const token = await getAuthToken();
  return getCurrentDevice(token);
}
```

- [ ] **Step 7: Add the action**

In `Frontend/features/e2ee/actions/devices.ts`, import `getCurrentDeviceCommand`, add `E2eeCurrentDevice` to the domain type import, and add:

```ts
export async function getCurrentDeviceAction(): Promise<ActionResult<E2eeCurrentDevice>> {
  try {
    const current = await getCurrentDeviceCommand();
    return { ok: true, data: current };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
```

- [ ] **Step 8: Update the feature barrel**

In `Frontend/features/e2ee/index.ts`:

- Add `E2eeCurrentDevice` to the first type export.
- Export `currentDeviceDtoSchema` from `./contract/dto`.
- Export `getCurrentDeviceAction` from `./actions/devices`.

The result includes these lines:

```ts
export type { E2eeDevice, E2eeBundle, E2eeDevicePage, E2eeCurrentDevice } from "./domain/e2ee";
export { oneTimePrekeyDtoSchema, deviceDtoSchema, currentDeviceDtoSchema, listPaginationDtoSchema, bundleDtoSchema } from "./contract/dto";
export { registerDeviceAction, getCurrentDeviceAction, listMyDevicesAction, listUserDevicesAction, rotateDeviceAction } from "./actions/devices";
```

- [ ] **Step 9: Run the focused tests**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/server.test.ts features/e2ee/__tests__/actions.test.ts
```

Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add Frontend/features/e2ee/contract/dto.ts Frontend/features/e2ee/domain/e2ee.ts Frontend/features/e2ee/server/gateway.ts Frontend/features/e2ee/server/commands.ts Frontend/features/e2ee/actions/devices.ts Frontend/features/e2ee/index.ts Frontend/features/e2ee/__tests__/server.test.ts Frontend/features/e2ee/__tests__/actions.test.ts
git commit -m "feat(e2ee): add current-device client plumbing"
```

---

### Task 5: Frontend WebCrypto key generation

**Files:**
- Create: `Frontend/features/e2ee/client/crypto.ts`
- Create: `Frontend/features/e2ee/__tests__/crypto.test.ts`

**Interfaces:**
- Consumes: native `globalThis.crypto.subtle` Ed25519/X25519.
- Produces: `isE2eeCryptoSupported(subtle?)`, `createKeyMaterial(subtle?)`, `base64UrlEncode`, `base64UrlDecode`, `GeneratedE2eeKeyMaterial`.

- [ ] **Step 1: Write the failing crypto tests**

Create `Frontend/features/e2ee/__tests__/crypto.test.ts`. The docblock must be the first line so Jest uses Node, which provides `crypto.subtle` and `structuredClone`:

```ts
/** @jest-environment node */
import {
  base64UrlDecode,
  base64UrlEncode,
  createKeyMaterial,
  isE2eeCryptoSupported,
} from "../client/crypto";

const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();

function concat(...parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

async function verifySignature(
  signingPublicKey: string,
  signature: string,
  payload: Uint8Array,
): Promise<boolean> {
  const key = await subtle.importKey(
    "raw",
    base64UrlDecode(signingPublicKey),
    { name: "Ed25519" },
    false,
    ["verify"],
  );
  return subtle.verify({ name: "Ed25519" }, key, base64UrlDecode(signature), payload);
}

describe("E2EE WebCrypto", () => {
  it("detects support and rejects a missing or failing subtle implementation", async () => {
    await expect(isE2eeCryptoSupported()).resolves.toBe(true);
    await expect(isE2eeCryptoSupported(null)).resolves.toBe(false);
    await expect(
      isE2eeCryptoSupported({
        generateKey: () => Promise.reject(new Error("unsupported")),
      } as unknown as SubtleCrypto),
    ).resolves.toBe(false);
  });

  it("round-trips unpadded base64url", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const encoded = base64UrlEncode(bytes);

    expect(encoded).not.toMatch(/[+/=]/);
    expect(Array.from(base64UrlDecode(encoded))).toEqual(Array.from(bytes));
  });

  it("generates public material with backend-compatible lengths and signatures", async () => {
    const material = await createKeyMaterial();

    expect(material.signingPublicKey).toHaveLength(43);
    expect(material.identityPublicKey).toHaveLength(43);
    expect(material.identitySignature).toHaveLength(86);
    expect(material.signedPrekey.publicKey).toHaveLength(43);
    expect(material.signedPrekey.signature).toHaveLength(86);
    expect(material.oneTimePrekeys).toHaveLength(50);
    expect(material.signingPrivateKey.extractable).toBe(false);
    expect(material.identityPrivateKey.extractable).toBe(false);
    expect(material.signingPrivateKey.usages).toEqual(["sign"]);

    await expect(
      verifySignature(
        material.signingPublicKey,
        material.identitySignature,
        concat(encoder.encode("e2ee-identity:"), base64UrlDecode(material.identityPublicKey)),
      ),
    ).resolves.toBe(true);

    await expect(
      verifySignature(
        material.signingPublicKey,
        material.signedPrekey.signature,
        concat(
          encoder.encode(`e2ee-signed-prekey:${material.signedPrekey.id}:`),
          base64UrlDecode(material.signedPrekey.publicKey),
        ),
      ),
    ).resolves.toBe(true);
  });

  it("generates 50 unique positive 31-bit one-time prekey ids", async () => {
    const material = await createKeyMaterial();
    const ids = material.oneTimePrekeys.map((prekey) => prekey.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toBeGreaterThan(0);
      expect(id).toBeLessThanOrEqual(2_147_483_647);
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/crypto.test.ts
```

Expected: FAIL with `Cannot find module '../client/crypto'`.

- [ ] **Step 3: Implement `client/crypto.ts`**

Create `Frontend/features/e2ee/client/crypto.ts`:

```ts
const ONE_TIME_PREKEY_COUNT = 50;
const MAX_31_BIT_ID = 2_147_483_647;
const encoder = new TextEncoder();

export type GeneratedE2eeKeyMaterial = {
  signingPrivateKey: CryptoKey;
  identityPrivateKey: CryptoKey;
  signingPublicKey: string;
  identityPublicKey: string;
  identitySignature: string;
  signedPrekey: {
    id: number;
    privateKey: CryptoKey;
    publicKey: string;
    signature: string;
  };
  oneTimePrekeys: Array<{
    id: number;
    privateKey: CryptoKey;
    publicKey: string;
  }>;
};

export async function isE2eeCryptoSupported(
  subtle: SubtleCrypto | null | undefined = globalThis.crypto?.subtle,
): Promise<boolean> {
  if (!subtle) {
    return false;
  }

  try {
    await subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
    await subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]);
    return true;
  } catch {
    return false;
  }
}

export function base64UrlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";

  for (const byte of view) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlDecode(value: string): Uint8Array {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function random31BitId(): number {
  const buffer = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buffer);
  const value = buffer[0] & 0x7fffffff;

  return value === 0 ? 1 : value;
}

function uniquePrekeyIds(count: number): number[] {
  const ids = new Set<number>();

  while (ids.size < count) {
    ids.add(random31BitId());
  }

  return [...ids];
}

async function exportRaw(subtle: SubtleCrypto, key: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await subtle.exportKey("raw", key));
}

async function signLabeled(
  subtle: SubtleCrypto,
  privateKey: CryptoKey,
  label: string,
  payload: Uint8Array,
): Promise<Uint8Array> {
  const prefix = encoder.encode(label);
  const data = new Uint8Array(prefix.length + payload.length);
  data.set(prefix);
  data.set(payload, prefix.length);

  return new Uint8Array(await subtle.sign({ name: "Ed25519" }, privateKey, data));
}

export async function createKeyMaterial(
  subtle: SubtleCrypto = globalThis.crypto.subtle,
): Promise<GeneratedE2eeKeyMaterial> {
  const signing = (await subtle.generateKey({ name: "Ed25519" }, false, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const identity = (await subtle.generateKey({ name: "X25519" }, false, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const signedPrekey = (await subtle.generateKey({ name: "X25519" }, false, [
    "deriveBits",
  ])) as CryptoKeyPair;

  const identityPublic = await exportRaw(subtle, identity.publicKey);
  const signedPrekeyPublic = await exportRaw(subtle, signedPrekey.publicKey);
  const signedPrekeyId = random31BitId();
  const identitySignature = await signLabeled(
    subtle,
    signing.privateKey,
    "e2ee-identity:",
    identityPublic,
  );
  const signedPrekeySignature = await signLabeled(
    subtle,
    signing.privateKey,
    `e2ee-signed-prekey:${signedPrekeyId}:`,
    signedPrekeyPublic,
  );

  const oneTimePrekeys = await Promise.all(
    uniquePrekeyIds(ONE_TIME_PREKEY_COUNT).map(async (id) => {
      const pair = (await subtle.generateKey({ name: "X25519" }, false, [
        "deriveBits",
      ])) as CryptoKeyPair;

      return {
        id,
        privateKey: pair.privateKey,
        publicKey: base64UrlEncode(await exportRaw(subtle, pair.publicKey)),
      };
    }),
  );

  return {
    signingPrivateKey: signing.privateKey,
    identityPrivateKey: identity.privateKey,
    signingPublicKey: base64UrlEncode(await exportRaw(subtle, signing.publicKey)),
    identityPublicKey: base64UrlEncode(identityPublic),
    identitySignature: base64UrlEncode(identitySignature),
    signedPrekey: {
      id: signedPrekeyId,
      privateKey: signedPrekey.privateKey,
      publicKey: base64UrlEncode(signedPrekeyPublic),
      signature: base64UrlEncode(signedPrekeySignature),
    },
    oneTimePrekeys,
  };
}

export { MAX_31_BIT_ID };
```

- [ ] **Step 4: Run the focused crypto test**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/crypto.test.ts
```

Expected: PASS. If TypeScript complains about the fake `SubtleCrypto` in the support test, keep the `as unknown as SubtleCrypto` assertion.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/e2ee/client/crypto.ts Frontend/features/e2ee/__tests__/crypto.test.ts
git commit -m "feat(e2ee): generate browser key material"
```

---

### Task 6: Frontend IndexedDB key store

**Files:**
- Create: `Frontend/features/e2ee/client/key-store.ts`
- Create: `Frontend/features/e2ee/__tests__/key-store.test.ts`
- Modify: `Frontend/package.json`
- Modify: `Frontend/pnpm-lock.yaml`

**Interfaces:**
- Consumes: `GeneratedE2eeKeyMaterial` from `client/crypto.ts`; `fake-indexeddb` for tests.
- Produces: `E2eeKeyMaterial`, `StoredE2eeKeyBundle`, `E2eeKeyStore`, `E2eeStorageError`, `IndexedDbE2eeKeyStore`, `createIndexedDbKeyStore(factory?)`.

- [ ] **Step 1: Add the test-only IndexedDB dependency**

Run:

```bash
cd Frontend
pnpm add -D fake-indexeddb --ignore-scripts
```

Expected: `package.json` and `pnpm-lock.yaml` change. Do not commit `node_modules`. `--ignore-scripts` is required because this repository runs `husky install` from a subdirectory where `.git` is not present; `fake-indexeddb` needs no install script.

- [ ] **Step 2: Write the failing key-store tests**

Create `Frontend/features/e2ee/__tests__/key-store.test.ts` with the Node docblock first:

```ts
/** @jest-environment node */
import { IDBFactory } from "fake-indexeddb";

import { E2eeStorageError, IndexedDbE2eeKeyStore } from "../client/key-store";
import type { StoredE2eeKeyBundle } from "../client/key-store";

const subtle = globalThis.crypto.subtle;

async function privateKey(): Promise<CryptoKey> {
  const pair = (await subtle.generateKey({ name: "X25519" }, false, [
    "deriveBits",
  ])) as CryptoKeyPair;
  return pair.privateKey;
}

async function record(
  userId: string,
  deviceId: string,
  overrides: Partial<StoredE2eeKeyBundle> = {},
): Promise<StoredE2eeKeyBundle> {
  const key = await privateKey();
  const now = "2026-12-03T00:00:00.000Z";

  return {
    id: `${userId}:${deviceId}`,
    version: 1,
    userId,
    deviceId,
    createdAt: now,
    registeredAt: null,
    active: {
      signingPrivateKey: key,
      identityPrivateKey: key,
      signingPublicKey: "B".repeat(43),
      identityPublicKey: "A".repeat(43),
      identitySignature: "C".repeat(86),
      signedPrekey: {
        id: 1,
        privateKey: key,
        publicKey: "D".repeat(43),
        signature: "E".repeat(86),
      },
      oneTimePrekeys: [{ id: 2, privateKey: key, publicKey: "F".repeat(43) }],
      createdAt: now,
    },
    pendingRotation: null,
    ...overrides,
  };
}

function newStore(): IndexedDbE2eeKeyStore {
  return new IndexedDbE2eeKeyStore(new IDBFactory() as unknown as IDBFactory);
}

describe("IndexedDbE2eeKeyStore", () => {
  it("keys records by user and device", async () => {
    const store = newStore();
    const first = await record("user-1", "device-1");
    const second = await record("user-1", "device-2");

    await store.createIfAbsent(first);
    await store.createIfAbsent(second);

    await expect(store.get("user-1", "device-1")).resolves.toMatchObject({
      id: "user-1:device-1",
    });
    await expect(store.get("user-1", "device-2")).resolves.toMatchObject({
      id: "user-1:device-2",
    });
    await expect(store.get("user-2", "device-1")).resolves.toBeNull();
  });

  it("returns the existing record when createIfAbsent loses a race", async () => {
    const store = newStore();
    const original = await record("user-1", "device-1", { registeredAt: "2026-12-03T01:00:00.000Z" });
    await store.createIfAbsent(original);

    const raced = await record("user-1", "device-1", {
      active: { ...original.active!, identityPublicKey: "G".repeat(43) },
    });
    const result = await store.createIfAbsent(raced);

    expect(result.registeredAt).toBe("2026-12-03T01:00:00.000Z");
    expect(result.active?.identityPublicKey).toBe("A".repeat(43));
  });

  it("round-trips a non-extractable CryptoKey", async () => {
    const store = newStore();
    const stored = await record("user-1", "device-1");
    const publicKey = (await subtle.generateKey({ name: "X25519" }, false, [
      "deriveBits",
    ])) as CryptoKeyPair;
    stored.active!.signedPrekey.privateKey = stored.active!.identityPrivateKey;

    await store.createIfAbsent(stored);
    const loaded = await store.get("user-1", "device-1");

    expect(loaded?.active?.identityPrivateKey).toBeInstanceOf(CryptoKey);
    expect(loaded?.active?.identityPrivateKey.extractable).toBe(false);
    expect(loaded?.active?.identityPrivateKey.algorithm.name).toBe("X25519");
    await expect(
      subtle.deriveBits(
        { name: "X25519", public: publicKey.publicKey },
        loaded!.active!.identityPrivateKey,
        256,
      ),
    ).resolves.toBeInstanceOf(ArrayBuffer);
  });

  it("persists an active bundle and a pending rotation", async () => {
    const store = newStore();
    const active = await record("user-1", "device-1");
    const pending = await record("user-1", "device-1");
    const combined: StoredE2eeKeyBundle = {
      ...active,
      pendingRotation: pending.active,
    };

    await store.put(combined);

    const loaded = await store.get("user-1", "device-1");
    expect(loaded?.active?.identityPublicKey).toBe("A".repeat(43));
    expect(loaded?.pendingRotation?.identityPublicKey).toBe("A".repeat(43));
  });

  it("deletes a record", async () => {
    const store = newStore();
    await store.createIfAbsent(await record("user-1", "device-1"));

    await store.delete("user-1", "device-1");

    await expect(store.get("user-1", "device-1")).resolves.toBeNull();
  });

  it("reports an open failure as E2eeStorageError", async () => {
    const store = new IndexedDbE2eeKeyStore({
      open: () => {
        throw new Error("indexedDB unavailable");
      },
    } as unknown as IDBFactory);

    await expect(store.get("user-1", "device-1")).rejects.toBeInstanceOf(E2eeStorageError);
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/key-store.test.ts
```

Expected: FAIL with `Cannot find module '../client/key-store'`.

- [ ] **Step 4: Implement `client/key-store.ts`**

Create `Frontend/features/e2ee/client/key-store.ts`:

```ts
import type { GeneratedE2eeKeyMaterial } from "./crypto";

const DB_NAME = "mazrof-e2ee";
const DB_VERSION = 1;
const STORE_NAME = "key-bundles";

export type E2eeKeyMaterial = GeneratedE2eeKeyMaterial & {
  createdAt: string;
};

export type StoredE2eeKeyBundle = {
  id: string;
  version: 1;
  userId: string;
  deviceId: string;
  createdAt: string;
  registeredAt: string | null;
  active: E2eeKeyMaterial | null;
  pendingRotation: E2eeKeyMaterial | null;
};

export interface E2eeKeyStore {
  get(userId: string, deviceId: string): Promise<StoredE2eeKeyBundle | null>;
  createIfAbsent(record: StoredE2eeKeyBundle): Promise<StoredE2eeKeyBundle>;
  put(record: StoredE2eeKeyBundle): Promise<void>;
  delete(userId: string, deviceId: string): Promise<void>;
}

export class E2eeStorageError extends Error {
  constructor(
    message = "Encryption keys could not be stored",
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "E2eeStorageError";
  }
}

function recordId(userId: string, deviceId: string): string {
  return `${userId}:${deviceId}`;
}

function isConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: string }).name === "ConstraintError"
  );
}

function toStorageError(error: unknown): E2eeStorageError {
  if (error instanceof E2eeStorageError) {
    return error;
  }

  return new E2eeStorageError("Encryption keys could not be stored", error);
}

export class IndexedDbE2eeKeyStore implements E2eeKeyStore {
  private database: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly factory: IDBFactory | undefined = globalThis.indexedDB,
  ) {}

  async get(userId: string, deviceId: string): Promise<StoredE2eeKeyBundle | null> {
    const db = await this.open();

    try {
      const value = await this.read<StoredE2eeKeyBundle | undefined>(db, (store) =>
        store.get(recordId(userId, deviceId)),
      );

      return value ?? null;
    } catch (error) {
      throw toStorageError(error);
    }
  }

  async createIfAbsent(record: StoredE2eeKeyBundle): Promise<StoredE2eeKeyBundle> {
    const db = await this.open();

    try {
      await this.add(db, record);
      return record;
    } catch (error) {
      if (isConstraintError(error)) {
        const existing = await this.get(record.userId, record.deviceId);
        if (existing) {
          return existing;
        }
      }

      throw toStorageError(error);
    }
  }

  async put(record: StoredE2eeKeyBundle): Promise<void> {
    const db = await this.open();

    try {
      await this.write(db, (store) => store.put(record));
    } catch (error) {
      throw toStorageError(error);
    }
  }

  async delete(userId: string, deviceId: string): Promise<void> {
    const db = await this.open();

    try {
      await this.write(db, (store) => store.delete(recordId(userId, deviceId)));
    } catch (error) {
      throw toStorageError(error);
    }
  }

  private open(): Promise<IDBDatabase> {
    if (!this.database) {
      this.database = new Promise<IDBDatabase>((resolve, reject) => {
        if (!this.factory) {
          reject(new E2eeStorageError("IndexedDB is unavailable"));
          return;
        }

        let request: IDBOpenDBRequest;

        try {
          request = this.factory.open(DB_NAME, DB_VERSION);
        } catch (error) {
          reject(toStorageError(error));
          return;
        }

        request.onupgradeneeded = () => {
          const db = request.result;

          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "id" });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(new E2eeStorageError("IndexedDB could not be opened", request.error));
        request.onblocked = () =>
          reject(new E2eeStorageError("IndexedDB upgrade was blocked"));
      });
    }

    return this.database;
  }

  private read<T>(db: IDBDatabase, operation: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readonly");
      const request = operation(transaction.objectStore(STORE_NAME));

      transaction.oncomplete = () => resolve(request.result as T);
      transaction.onerror = () =>
        reject(new E2eeStorageError("Encryption keys could not be read", transaction.error));
      transaction.onabort = () =>
        reject(new E2eeStorageError("Encryption key read was aborted", transaction.error));
    });
  }

  private add(db: IDBDatabase, record: StoredE2eeKeyBundle): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const request = transaction.objectStore(STORE_NAME).add(record);
      let failure: unknown = null;

      request.onerror = (event) => {
        failure = request.error;
        event.preventDefault();
      };
      transaction.oncomplete = () =>
        failure ? reject(failure) : resolve();
      transaction.onerror = () => reject(failure ?? transaction.error);
      transaction.onabort = () => reject(failure ?? transaction.error);
    });
  }

  private write(db: IDBDatabase, operation: (store: IDBObjectStore) => IDBRequest): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const request = operation(transaction.objectStore(STORE_NAME));
      let failure: unknown = null;

      request.onerror = (event) => {
        failure = request.error;
        event.preventDefault();
      };
      transaction.oncomplete = () =>
        failure ? reject(failure) : resolve();
      transaction.onerror = () => reject(failure ?? transaction.error);
      transaction.onabort = () => reject(failure ?? transaction.error);
    });
  }
}

export function createIndexedDbKeyStore(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): E2eeKeyStore {
  return new IndexedDbE2eeKeyStore(factory);
}
```

- [ ] **Step 5: Run the focused key-store test**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/key-store.test.ts
```

Expected: PASS. If the CryptoKey round-trip fails, confirm the docblock is the first line and that the test is using Jest's Node environment.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/e2ee/client/key-store.ts Frontend/features/e2ee/__tests__/key-store.test.ts Frontend/package.json Frontend/pnpm-lock.yaml
git commit -m "feat(e2ee): persist browser keys in IndexedDB"
```

---

### Task 7: Frontend bootstrap orchestration

**Files:**
- Create: `Frontend/features/e2ee/client/bootstrap.ts`
- Create: `Frontend/features/e2ee/__tests__/bootstrap.test.tsx`

**Interfaces:**
- Consumes: `GeneratedE2eeKeyMaterial`, `E2eeKeyStore`, `E2eeCurrentDevice`, `E2eeDevice`, `DeviceRegistrationInput`, `SessionUser`, `ActionResult`.
- Produces: `createE2eeBootstrap(deps)` with `run(session, emit?)` and `reset(session, emit?)`; `E2eeBootstrapDeps`; `E2eeBootstrapStatus`, `E2eeBootstrapState` (defined in `domain/e2ee.ts` for UI-layer access).

- [ ] **Step 1: Add the bootstrap state types to the domain layer**

In `Frontend/features/e2ee/domain/e2ee.ts`, add:

```ts
export type E2eeBootstrapStatus =
  | "idle"
  | "checking"
  | "generating"
  | "registering"
  | "ready"
  | "keys_missing"
  | "unsupported"
  | "storage_unavailable"
  | "error";

export type E2eeBootstrapState = {
  status: E2eeBootstrapStatus;
  message: string | null;
  registeredAt: string | null;
  deviceId: string | null;
};
```

- [ ] **Step 2: Write the failing bootstrap tests**

Create `Frontend/features/e2ee/__tests__/bootstrap.test.tsx`. Keep every fake private key as `{} as CryptoKey`; the bootstrap never reads them.

```tsx
import type { ActionResult } from "@/shared/lib/action-result";
import type { SessionUser } from "@/shared/lib/session";

import { createE2eeBootstrap } from "../client/bootstrap";
import type { E2eeBootstrapDeps } from "../client/bootstrap";
import type { GeneratedE2eeKeyMaterial } from "../client/crypto";
import type { E2eeKeyStore, StoredE2eeKeyBundle } from "../client/key-store";
import type { E2eeCurrentDevice, E2eeDevice } from "../domain/e2ee";

let materialCounter = 0;

function material(): GeneratedE2eeKeyMaterial {
  materialCounter += 1;
  const publicKey = (name: string) => `${name}${materialCounter}`.padEnd(43, "A");

  return {
    signingPrivateKey: {} as CryptoKey,
    identityPrivateKey: {} as CryptoKey,
    signingPublicKey: publicKey("S"),
    identityPublicKey: publicKey("I"),
    identitySignature: "C".repeat(86),
    signedPrekey: {
      id: materialCounter,
      privateKey: {} as CryptoKey,
      publicKey: publicKey("P"),
      signature: "D".repeat(86),
    },
    oneTimePrekeys: [
      {
        id: materialCounter + 100,
        privateKey: {} as CryptoKey,
        publicKey: publicKey("O"),
      },
    ],
  };
}

type PublicKeys = {
  identityPublicKey: string;
  signingPublicKey: string;
  identitySignature: string;
  signedPrekey: { id: number };
};

function deviceFor(value: PublicKeys, createdAt = "2026-12-03T00:00:00.000Z"): E2eeDevice {
  return {
    deviceId: "device-1",
    userId: "user-1",
    identityPublicKey: value.identityPublicKey,
    signingPublicKey: value.signingPublicKey,
    identitySignature: value.identitySignature,
    signedPrekeyId: value.signedPrekey.id,
    hasOneTimePreKeys: true,
    rotatedAt: null,
    createdAt,
  };
}

class MemoryStore implements E2eeKeyStore {
  records = new Map<string, StoredE2eeKeyBundle>();
  failGet = false;
  failPut = false;
  failCreate = false;

  async get(userId: string, deviceId: string) {
    if (this.failGet) throw new Error("storage failed");
    return this.records.get(`${userId}:${deviceId}`) ?? null;
  }

  async createIfAbsent(record: StoredE2eeKeyBundle) {
    if (this.failCreate) throw new Error("storage failed");
    const key = `${record.userId}:${record.deviceId}`;
    const existing = this.records.get(key);

    if (existing) return existing;

    this.records.set(key, record);
    return record;
  }

  async put(record: StoredE2eeKeyBundle) {
    if (this.failPut) throw new Error("storage failed");
    this.records.set(`${record.userId}:${record.deviceId}`, record);
  }

  async delete(userId: string, deviceId: string) {
    this.records.delete(`${userId}:${deviceId}`);
  }
}

const session: SessionUser = {
  id: "user-1",
  email: "user@example.com",
  displayName: "User",
  emailVerifiedAt: "2026-12-01T00:00:00.000Z",
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
};

function setup(overrides: Partial<E2eeBootstrapDeps> = {}) {
  const store = new MemoryStore();
  const actions = {
    getCurrentDevice: jest.fn<Promise<ActionResult<E2eeCurrentDevice>>, []>(),
    register: jest.fn<Promise<ActionResult<E2eeDevice>>, [unknown]>(),
    rotate: jest.fn<Promise<ActionResult<E2eeDevice>>, [unknown]>(),
  };
  const deps: E2eeBootstrapDeps = {
    crypto: {
      isSupported: jest.fn(async () => true),
      createKeyMaterial: jest.fn(async () => material()),
    },
    keyStore: store,
    actions,
    ...overrides,
  };
  const runner = createE2eeBootstrap(deps);
  const statuses: string[] = [];
  const emit = (state: { status: string }) => statuses.push(state.status);

  return { runner, store, actions, statuses, emit, deps };
}

function current(device: E2eeDevice | null): ActionResult<E2eeCurrentDevice> {
  return { ok: true, data: { deviceId: "device-1", device } };
}

describe("E2EE bootstrap", () => {
  it("does nothing without a verified session", async () => {
    const { runner, actions, emit, deps } = setup();

    await expect(runner.run(null, emit)).resolves.toMatchObject({ status: "idle" });
    await expect(
      runner.run({ ...session, emailVerifiedAt: null }, emit),
    ).resolves.toMatchObject({ status: "idle" });
    expect(deps.crypto.isSupported).not.toHaveBeenCalled();
    expect(actions.getCurrentDevice).not.toHaveBeenCalled();
  });

  it("reports unsupported cryptography before contacting the backend", async () => {
    const { runner, actions, deps } = setup({
      crypto: { isSupported: jest.fn(async () => false), createKeyMaterial: jest.fn() },
    });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "unsupported" });
    expect(actions.getCurrentDevice).not.toHaveBeenCalled();
  });

  it("reports storage_unavailable before registration when key creation cannot persist", async () => {
    const { runner, store, actions, deps } = setup();
    store.failCreate = true;
    actions.getCurrentDevice.mockResolvedValue(current(null));
    actions.register.mockResolvedValue({ ok: true, data: {} as E2eeDevice });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "storage_unavailable" });
    expect(actions.register).not.toHaveBeenCalled();
    expect(deps.crypto.createKeyMaterial).toHaveBeenCalledTimes(1);
  });

  it("generates, persists, and registers a fresh device without leaking private keys", async () => {
    const { runner, store, actions, statuses, emit } = setup();
    actions.getCurrentDevice.mockResolvedValue(current(null));
    actions.register.mockImplementation(async (input) => ({
      ok: true,
      data: deviceFor(input as PublicKeys),
    }));

    const state = await runner.run(session, emit);

    expect(statuses).toEqual(["checking", "generating", "registering", "ready"]);
    expect(state).toMatchObject({ status: "ready", deviceId: "device-1" });
    expect(store.records.get("user-1:device-1")?.registeredAt).toBeTypeOf("string");

    const registrationInput = actions.register.mock.calls[0][0] as Record<string, unknown>;
    expect(registrationInput).not.toHaveProperty("identityPrivateKey");
    expect(registrationInput).not.toHaveProperty("signingPrivateKey");
    expect(registrationInput).not.toHaveProperty("signedPrekey.privateKey");
    expect(registrationInput).toHaveProperty("oneTimePrekeys");
  });

  it("reuses a matching active bundle and reports ready", async () => {
    const { runner, actions, store } = setup();
    const value = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...value, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(value)));

    await expect(runner.run(session)).resolves.toMatchObject({ status: "ready" });
    expect(actions.register).not.toHaveBeenCalled();
  });

  it("reports keys_missing when the registered device has no local keys", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(material())));

    await expect(runner.run(session)).resolves.toMatchObject({ status: "keys_missing" });
    expect(actions.register).not.toHaveBeenCalled();
  });

  it("reports keys_missing when local and server public keys differ", async () => {
    const { runner, actions, store } = setup();
    const local = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...local, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(material())));

    await expect(runner.run(session)).resolves.toMatchObject({ status: "keys_missing" });
  });

  it("resolves a registration conflict when the server matches the local active bundle", async () => {
    const { runner, actions, store, deps } = setup();
    const value = material();
    deps.crypto.createKeyMaterial = jest.fn(async () => value);
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(null))
      .mockResolvedValueOnce(current(deviceFor(value)));
    actions.register.mockResolvedValue({
      ok: false,
      error: { code: "E2EE_DEVICE_CONFLICT", message: "already registered" },
    });

    const state = await runner.run(session);

    expect(state).toMatchObject({ status: "ready" });
    expect(store.records.get("user-1:device-1")?.registeredAt).toBeTypeOf("string");
  });

  it("reports keys_missing when a registration conflict does not match local keys", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(null))
      .mockResolvedValueOnce(current(deviceFor(material())));
    actions.register.mockResolvedValue({
      ok: false,
      error: { code: "E2EE_DEVICE_CONFLICT", message: "already registered" },
    });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "keys_missing" });
  });

  it("surfaces a network or backend error with the action message", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice.mockResolvedValue(current(null));
    actions.register.mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Backend unavailable" },
    });

    await expect(runner.run(session)).resolves.toMatchObject({
      status: "error",
      message: "Backend unavailable",
    });
  });

  it("succeeds on retry after an initial error", async () => {
    const { runner, actions } = setup();
    actions.getCurrentDevice.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(current(null));
    actions.register.mockResolvedValue({ ok: true, data: deviceFor(material()) });

    await expect(runner.run(session)).resolves.toMatchObject({ status: "error" });
    await expect(runner.run(session)).resolves.toMatchObject({ status: "ready" });
  });

  it("promotes a leftover pending rotation when the server matches it", async () => {
    const { runner, actions, store } = setup();
    const active = material();
    const pending = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: { ...pending, createdAt: "2026-12-03T00:00:00.000Z" },
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(pending)));

    const state = await runner.run(session);

    expect(state).toMatchObject({ status: "ready" });
    const stored = store.records.get("user-1:device-1");
    expect(stored?.active?.identityPublicKey).toBe(pending.identityPublicKey);
    expect(stored?.pendingRotation).toBeNull();
  });

  it("clears a leftover pending rotation that the server does not match", async () => {
    const { runner, actions, store } = setup();
    const active = material();
    const pending = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: { ...pending, createdAt: "2026-12-03T00:00:00.000Z" },
    });
    actions.getCurrentDevice.mockResolvedValue(current(deviceFor(active)));

    const state = await runner.run(session);

    expect(state).toMatchObject({ status: "ready" });
    const stored = store.records.get("user-1:device-1");
    expect(stored?.active?.identityPublicKey).toBe(active.identityPublicKey);
    expect(stored?.pendingRotation).toBeNull();
  });

  it("resets keys only through an explicit reset and promotes on a matching server response", async () => {
    const { runner, actions, store, deps } = setup();
    const active = material();
    const pending = material();
    deps.crypto.createKeyMaterial = jest.fn(async () => pending);
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(deviceFor(active)))
      .mockResolvedValueOnce(current(deviceFor(pending)));
    actions.rotate.mockResolvedValue({ ok: true, data: deviceFor(pending) });

    const state = await runner.reset(session);

    expect(state).toMatchObject({ status: "ready" });
    expect(actions.rotate).toHaveBeenCalledTimes(1);
    const stored = store.records.get("user-1:device-1");
    expect(stored?.pendingRotation).toBeNull();
    expect(stored?.active?.identityPublicKey).not.toBe(active.identityPublicKey);
  });

  it("keeps the pending rotation when the reset cannot be confirmed", async () => {
    const { runner, actions, store } = setup();
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(null))
      .mockResolvedValueOnce({ ok: false, error: { code: "HTTP_ERROR", message: "offline" } });
    actions.rotate.mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "offline" },
    });

    await expect(runner.reset(session)).resolves.toMatchObject({ status: "error" });
    expect(store.records.get("user-1:device-1")?.pendingRotation).not.toBeNull();
  });

  it("clears an unapplied reset and keeps the prior active material", async () => {
    const { runner, actions, store } = setup();
    const active = material();
    store.records.set("user-1:device-1", {
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...active, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });
    actions.getCurrentDevice
      .mockResolvedValueOnce(current(deviceFor(active)))
      .mockResolvedValueOnce(current(deviceFor(active)));
    actions.rotate.mockResolvedValue({
      ok: false,
      error: { code: "CONFLICT", message: "rotation rejected" },
    });

    const state = await runner.reset(session);

    expect(state).toMatchObject({ status: "error", message: "rotation rejected" });
    const stored = store.records.get("user-1:device-1");
    expect(stored?.active?.identityPublicKey).toBe(active.identityPublicKey);
    expect(stored?.pendingRotation).toBeNull();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/bootstrap.test.tsx
```

Expected: FAIL with `Cannot find module '../client/bootstrap'`.

- [ ] **Step 4: Implement `client/bootstrap.ts`**

Create `Frontend/features/e2ee/client/bootstrap.ts`:

```ts
import type { GeneratedE2eeKeyMaterial } from "./crypto";
import type {
  E2eeKeyMaterial,
  E2eeKeyStore,
  StoredE2eeKeyBundle,
} from "./key-store";
import type { DeviceRegistrationInput } from "../contract/inputs";
import type {
  E2eeBootstrapState,
  E2eeBootstrapStatus,
  E2eeCurrentDevice,
  E2eeDevice,
} from "../domain/e2ee";
import type { ActionResult } from "@/shared/lib/action-result";
import type { SessionUser } from "@/shared/lib/session";

export type E2eeBootstrapDeps = {
  crypto: {
    isSupported(): Promise<boolean>;
    createKeyMaterial(): Promise<GeneratedE2eeKeyMaterial>;
  };
  keyStore: E2eeKeyStore;
  actions: {
    getCurrentDevice(): Promise<ActionResult<E2eeCurrentDevice>>;
    register(input: DeviceRegistrationInput): Promise<ActionResult<E2eeDevice>>;
    rotate(input: DeviceRegistrationInput): Promise<ActionResult<E2eeDevice>>;
  };
};

type Emit = (state: E2eeBootstrapState) => void;

const IDLE: E2eeBootstrapState = {
  status: "idle",
  message: null,
  registeredAt: null,
  deviceId: null,
};

function state(
  status: E2eeBootstrapStatus,
  extra: Partial<E2eeBootstrapState> = {},
): E2eeBootstrapState {
  return { ...IDLE, status, ...extra };
}

function recordId(userId: string, deviceId: string): string {
  return `${userId}:${deviceId}`;
}

function storedMaterial(
  material: GeneratedE2eeKeyMaterial,
  createdAt: string,
): E2eeKeyMaterial {
  return { ...material, createdAt };
}

function emptyRecord(userId: string, deviceId: string): StoredE2eeKeyBundle {
  return {
    id: recordId(userId, deviceId),
    version: 1,
    userId,
    deviceId,
    createdAt: new Date().toISOString(),
    registeredAt: null,
    active: null,
    pendingRotation: null,
  };
}

export function publicMaterial(material: GeneratedE2eeKeyMaterial): DeviceRegistrationInput {
  return {
    signingPublicKey: material.signingPublicKey,
    identityPublicKey: material.identityPublicKey,
    identitySignature: material.identitySignature,
    signedPrekey: {
      id: material.signedPrekey.id,
      publicKey: material.signedPrekey.publicKey,
      signature: material.signedPrekey.signature,
    },
    oneTimePrekeys: material.oneTimePrekeys.map(({ id, publicKey }) => ({ id, publicKey })),
  };
}

function matches(device: E2eeDevice, material: GeneratedE2eeKeyMaterial): boolean {
  return (
    device.identityPublicKey === material.identityPublicKey &&
    device.signingPublicKey === material.signingPublicKey
  );
}

export function createE2eeBootstrap(deps: E2eeBootstrapDeps) {
  const inFlight = new Map<string, Promise<E2eeBootstrapState>>();

  async function emit(
    emitState: Emit | undefined,
    next: E2eeBootstrapState,
  ): Promise<E2eeBootstrapState> {
    emitState?.(next);
    return next;
  }

  async function supported(): Promise<boolean> {
    try {
      return await deps.crypto.isSupported();
    } catch {
      return false;
    }
  }

  async function setup(
    session: SessionUser,
    current: E2eeCurrentDevice,
    emitState: Emit | undefined,
  ): Promise<E2eeBootstrapState> {
    const userId = session.id;
    const deviceId = current.deviceId;
    let record: StoredE2eeKeyBundle | null;

    try {
      record = await deps.keyStore.get(userId, deviceId);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    if (record?.pendingRotation) {
      const pending = record.pendingRotation;

      if (current.device && matches(current.device, pending)) {
        const promoted: StoredE2eeKeyBundle = {
          ...record,
          active: pending,
          pendingRotation: null,
          registeredAt: record.registeredAt ?? new Date().toISOString(),
        };

        try {
          await deps.keyStore.put(promoted);
        } catch {
          return emit(emitState, state("storage_unavailable", { deviceId }));
        }

        return emit(
          emitState,
          state("ready", { registeredAt: promoted.registeredAt, deviceId }),
        );
      }

      const cleared: StoredE2eeKeyBundle = { ...record, pendingRotation: null };

      try {
        await deps.keyStore.put(cleared);
      } catch {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      record = cleared;
    }

    if (!current.device) {
      if (!record?.active) {
        await emit(emitState, state("generating", { deviceId }));

        let material: GeneratedE2eeKeyMaterial;

        try {
          material = await deps.crypto.createKeyMaterial();
        } catch {
          return emit(
            emitState,
            state("error", { message: "Encryption keys could not be created.", deviceId }),
          );
        }

        const fresh: StoredE2eeKeyBundle = {
          ...emptyRecord(userId, deviceId),
          active: storedMaterial(material, new Date().toISOString()),
        };

        try {
          record = await deps.keyStore.createIfAbsent(fresh);
        } catch {
          return emit(emitState, state("storage_unavailable", { deviceId }));
        }
      }

      const active = record?.active;

      if (!active) {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      await emit(emitState, state("registering", { deviceId }));
      const result = await deps.actions.register(publicMaterial(active));

      if (result.ok) {
        const registered: StoredE2eeKeyBundle = {
          ...(record ?? emptyRecord(userId, deviceId)),
          active,
          registeredAt: new Date().toISOString(),
        };

        try {
          await deps.keyStore.put(registered);
        } catch {
          return emit(emitState, state("storage_unavailable", { deviceId }));
        }

        return emit(
          emitState,
          state("ready", { registeredAt: registered.registeredAt, deviceId }),
        );
      }

      if (result.error.code === "E2EE_DEVICE_CONFLICT") {
        let refreshed: ActionResult<E2eeCurrentDevice>;

        try {
          refreshed = await deps.actions.getCurrentDevice();
        } catch {
          return emit(
            emitState,
            state("error", { message: "Encryption setup could not reach the server.", deviceId }),
          );
        }

        if (refreshed.ok && refreshed.data.device && matches(refreshed.data.device, active)) {
          const registered: StoredE2eeKeyBundle = {
            ...(record ?? emptyRecord(userId, deviceId)),
            active,
            registeredAt: new Date().toISOString(),
          };

          try {
            await deps.keyStore.put(registered);
          } catch {
            return emit(emitState, state("storage_unavailable", { deviceId }));
          }

          return emit(
            emitState,
            state("ready", { registeredAt: registered.registeredAt, deviceId }),
          );
        }

        return emit(emitState, state("keys_missing", { deviceId }));
      }

      return emit(emitState, state("error", { message: result.error.message, deviceId }));
    }

    const active = record?.active;

    if (!active || !matches(current.device, active)) {
      return emit(emitState, state("keys_missing", { deviceId }));
    }

    let registeredAt = record?.registeredAt ?? current.device.createdAt;

    if (record && record.registeredAt === null) {
      const registered: StoredE2eeKeyBundle = { ...record, registeredAt };

      try {
        await deps.keyStore.put(registered);
      } catch {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      registeredAt = registered.registeredAt;
    }

    return emit(emitState, state("ready", { registeredAt, deviceId }));
  }

  async function run(
    session: SessionUser | null,
    emitState?: Emit,
  ): Promise<E2eeBootstrapState> {
    if (!session || !session.emailVerifiedAt) {
      return emit(emitState, state("idle"));
    }

    if (!(await supported())) {
      return emit(emitState, state("unsupported"));
    }

    const existing = inFlight.get(session.id);

    if (existing) {
      return existing;
    }

    const promise = (async () => {
      await emit(emitState, state("checking"));

      let current: ActionResult<E2eeCurrentDevice>;

      try {
        current = await deps.actions.getCurrentDevice();
      } catch {
        return emit(
          emitState,
          state("error", { message: "Encryption setup could not reach the server." }),
        );
      }

      if (!current.ok) {
        return emit(emitState, state("error", { message: current.error.message }));
      }

      return setup(session, current.data, emitState);
    })().finally(() => {
      inFlight.delete(session.id);
    });

    inFlight.set(session.id, promise);
    return promise;
  }

  async function reset(
    session: SessionUser | null,
    emitState?: Emit,
  ): Promise<E2eeBootstrapState> {
    if (!session || !session.emailVerifiedAt) {
      return emit(emitState, state("idle"));
    }

    if (!(await supported())) {
      return emit(emitState, state("unsupported"));
    }

    await emit(emitState, state("checking"));

    let current: ActionResult<E2eeCurrentDevice>;

    try {
      current = await deps.actions.getCurrentDevice();
    } catch {
      return emit(
        emitState,
        state("error", { message: "Encryption setup could not reach the server." }),
      );
    }

    if (!current.ok) {
      return emit(emitState, state("error", { message: current.error.message }));
    }

    const userId = session.id;
    const deviceId = current.data.deviceId;
    let record: StoredE2eeKeyBundle | null;

    try {
      record = await deps.keyStore.get(userId, deviceId);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    const base = record ?? emptyRecord(userId, deviceId);
    await emit(emitState, state("generating", { deviceId }));

    let pending: E2eeKeyMaterial;

    try {
      const material = await deps.crypto.createKeyMaterial();
      pending = storedMaterial(material, new Date().toISOString());
    } catch {
      return emit(
        emitState,
        state("error", { message: "Encryption keys could not be created.", deviceId }),
      );
    }

    try {
      record = { ...base, pendingRotation: pending };
      await deps.keyStore.put(record);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    await emit(emitState, state("registering", { deviceId }));

    let rotation: ActionResult<E2eeDevice>;

    try {
      rotation = await deps.actions.rotate(publicMaterial(pending));
    } catch {
      return emit(
        emitState,
        state("error", {
          message: "Encryption keys could not be rotated. Reload to finish.",
          deviceId,
        }),
      );
    }

    let refreshed: ActionResult<E2eeCurrentDevice>;

    try {
      refreshed = await deps.actions.getCurrentDevice();
    } catch {
      return emit(
        emitState,
        state("error", {
          message: "Could not confirm the encryption key reset. Reload to finish.",
          deviceId,
        }),
      );
    }

    if (!refreshed.ok) {
      return emit(
        emitState,
        state("error", {
          message: "Could not confirm the encryption key reset. Reload to finish.",
          deviceId,
        }),
      );
    }

    if (refreshed.data.device && matches(refreshed.data.device, pending)) {
      const promoted: StoredE2eeKeyBundle = {
        ...record,
        active: pending,
        pendingRotation: null,
        registeredAt: new Date().toISOString(),
      };

      try {
        await deps.keyStore.put(promoted);
      } catch {
        return emit(emitState, state("storage_unavailable", { deviceId }));
      }

      return emit(
        emitState,
        state("ready", { registeredAt: promoted.registeredAt, deviceId }),
      );
    }

    const cleared: StoredE2eeKeyBundle = { ...record, pendingRotation: null };

    try {
      await deps.keyStore.put(cleared);
    } catch {
      return emit(emitState, state("storage_unavailable", { deviceId }));
    }

    return emit(
      emitState,
      state("error", {
        message: rotation.ok
          ? "Encryption key reset was not applied. Try again."
          : rotation.error.message,
        deviceId,
      }),
    );
  }

  return { run, reset };
}
```

- [ ] **Step 5: Run the focused bootstrap tests**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/bootstrap.test.tsx
```

Expected: PASS. If a test revealed that the fake registration input assertion is brittle, assert that the serialized input has no `CryptoKey` values instead of exact object equality.

- [ ] **Step 6: Commit**

```bash
git add Frontend/features/e2ee/client/bootstrap.ts Frontend/features/e2ee/domain/e2ee.ts Frontend/features/e2ee/__tests__/bootstrap.test.tsx
git commit -m "feat(e2ee): orchestrate automatic device setup"
```

---

### Task 8: Frontend bootstrap provider and layout mounting

**Files:**
- Create: `Frontend/features/e2ee/client/e2ee-dependencies.ts`
- Create: `Frontend/features/e2ee/client/use-e2ee-bootstrap.tsx`
- Modify: `Frontend/features/e2ee/index.ts`
- Modify: `Frontend/app/layout.tsx`
- Create: `Frontend/features/e2ee/__tests__/bootstrap-provider.test.tsx`

**Interfaces:**
- Consumes: `createE2eeBootstrap`, `createDefaultE2eeDependencies`, server session.
- Produces: `E2eeBootstrapProvider`, `useE2eeBootstrap(): E2eeBootstrapContextValue | null`.

- [ ] **Step 1: Write the failing provider tests**

Create `Frontend/features/e2ee/__tests__/bootstrap-provider.test.tsx`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { SessionUser } from "@/shared/lib/session";

import { E2eeBootstrapProvider, useE2eeBootstrap } from "../client/use-e2ee-bootstrap";
import type { E2eeBootstrapDeps } from "../client/bootstrap";
import type { GeneratedE2eeKeyMaterial } from "../client/crypto";
import type { E2eeKeyStore, StoredE2eeKeyBundle } from "../client/key-store";

jest.mock("../client/e2ee-dependencies", () => ({
  createDefaultE2eeDependencies: jest.fn(),
}));

const session: SessionUser = {
  id: "user-1",
  email: "user@example.com",
  displayName: "User",
  emailVerifiedAt: "2026-12-01T00:00:00.000Z",
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
};

const material: GeneratedE2eeKeyMaterial = {
  signingPrivateKey: {} as CryptoKey,
  identityPrivateKey: {} as CryptoKey,
  signingPublicKey: "S".repeat(43),
  identityPublicKey: "I".repeat(43),
  identitySignature: "C".repeat(86),
  signedPrekey: {
    id: 1,
    privateKey: {} as CryptoKey,
    publicKey: "P".repeat(43),
    signature: "D".repeat(86),
  },
  oneTimePrekeys: [{ id: 2, privateKey: {} as CryptoKey, publicKey: "O".repeat(43) }],
};

const device = {
  deviceId: "device-1",
  userId: "user-1",
  identityPublicKey: material.identityPublicKey,
  signingPublicKey: material.signingPublicKey,
  identitySignature: material.identitySignature,
  signedPrekeyId: 1,
  hasOneTimePreKeys: true,
  rotatedAt: null,
  createdAt: "2026-12-03T00:00:00.000Z",
};

class MemoryStore implements E2eeKeyStore {
  records = new Map<string, StoredE2eeKeyBundle>();
  async get(userId: string, deviceId: string) {
    return this.records.get(`${userId}:${deviceId}`) ?? null;
  }
  async createIfAbsent(record: StoredE2eeKeyBundle) {
    this.records.set(`${record.userId}:${record.deviceId}`, record);
    return record;
  }
  async put(record: StoredE2eeKeyBundle) {
    this.records.set(`${record.userId}:${record.deviceId}`, record);
  }
  async delete(userId: string, deviceId: string) {
    this.records.delete(`${userId}:${deviceId}`);
  }
}

function dependencies(getCurrentDevice: jest.Mock): E2eeBootstrapDeps {
  return {
    crypto: {
      isSupported: jest.fn(async () => true),
      createKeyMaterial: jest.fn(async () => material),
    },
    keyStore: new MemoryStore(),
    actions: {
      getCurrentDevice,
      register: jest.fn(),
      rotate: jest.fn(),
    },
  };
}

function Probe() {
  const value = useE2eeBootstrap();

  return (
    <div>
      <span data-testid="status">{value?.status ?? "no-context"}</span>
      <button type="button" onClick={value?.retry}>
        Retry setup
      </button>
    </div>
  );
}

describe("E2eeBootstrapProvider", () => {
  it("renders children immediately and stays idle without a verified session", async () => {
    const getCurrentDevice = jest.fn();
    render(
      <E2eeBootstrapProvider session={null} dependencies={dependencies(getCurrentDevice)}>
        <Probe />
      </E2eeBootstrapProvider>,
    );

    expect(screen.getByTestId("status")).toHaveTextContent("idle");
    await waitFor(() => expect(getCurrentDevice).not.toHaveBeenCalled());
  });

  it("runs setup for a verified session and exposes the final status", async () => {
    const getCurrentDevice = jest.fn().mockResolvedValue({
      ok: true,
      data: { deviceId: "device-1", device: null },
    });
    const deps = dependencies(getCurrentDevice);
    deps.actions.register = jest.fn().mockResolvedValue({ ok: true, data: device });

    render(
      <E2eeBootstrapProvider session={session} dependencies={deps}>
        <Probe />
      </E2eeBootstrapProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("ready"));
  });

  it("retries after an error", async () => {
    const getCurrentDevice = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { code: "HTTP_ERROR", message: "offline" } })
      .mockResolvedValueOnce({ ok: true, data: { deviceId: "device-1", device } });
    const deps = dependencies(getCurrentDevice);
    deps.keyStore.createIfAbsent = jest.fn();
    deps.keyStore.get = jest.fn().mockResolvedValue({
      id: "user-1:device-1",
      version: 1,
      userId: "user-1",
      deviceId: "device-1",
      createdAt: "2026-12-03T00:00:00.000Z",
      registeredAt: "2026-12-03T00:00:00.000Z",
      active: { ...material, createdAt: "2026-12-03T00:00:00.000Z" },
      pendingRotation: null,
    });

    render(
      <E2eeBootstrapProvider session={session} dependencies={deps}>
        <Probe />
      </E2eeBootstrapProvider>,
    );

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("error"));
    await userEvent.click(screen.getByRole("button", { name: "Retry setup" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("ready"));
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/bootstrap-provider.test.tsx
```

Expected: FAIL with `Cannot find module '../client/use-e2ee-bootstrap'`.

- [ ] **Step 3: Implement the default dependencies**

Create `Frontend/features/e2ee/client/e2ee-dependencies.ts`:

```ts
import { createKeyMaterial, isE2eeCryptoSupported } from "./crypto";
import { createIndexedDbKeyStore } from "./key-store";
import type { E2eeBootstrapDeps } from "./bootstrap";
import {
  getCurrentDeviceAction,
  registerDeviceAction,
  rotateDeviceAction,
} from "../actions/devices";

export function createDefaultE2eeDependencies(): E2eeBootstrapDeps {
  return {
    crypto: {
      isSupported: () => isE2eeCryptoSupported(),
      createKeyMaterial: () => createKeyMaterial(),
    },
    keyStore: createIndexedDbKeyStore(),
    actions: {
      getCurrentDevice: () => getCurrentDeviceAction(),
      register: (input) => registerDeviceAction(input),
      rotate: (input) => rotateDeviceAction(input),
    },
  };
}
```

- [ ] **Step 4: Implement the provider**

Create `Frontend/features/e2ee/client/use-e2ee-bootstrap.tsx`:

```tsx
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { createDefaultE2eeDependencies } from "./e2ee-dependencies";
import {
  createE2eeBootstrap,
  type E2eeBootstrapDeps,
} from "./bootstrap";
import type { E2eeBootstrapState } from "../domain/e2ee";
import type { SessionUser } from "@/shared/lib/session";

export type E2eeBootstrapContextValue = E2eeBootstrapState & {
  retry: () => void;
  reset: () => Promise<void>;
};

const E2eeBootstrapContext = createContext<E2eeBootstrapContextValue | null>(null);

export function useE2eeBootstrap(): E2eeBootstrapContextValue | null {
  return useContext(E2eeBootstrapContext);
}

export function E2eeBootstrapProvider({
  session,
  children,
  dependencies,
}: {
  session: SessionUser | null;
  children: ReactNode;
  dependencies?: E2eeBootstrapDeps;
}) {
  const dependenciesRef = useRef<E2eeBootstrapDeps | null>(null);
  const runnerRef = useRef<ReturnType<typeof createE2eeBootstrap> | null>(null);

  if (!dependenciesRef.current) {
    dependenciesRef.current = dependencies ?? createDefaultE2eeDependencies();
  }
  if (!runnerRef.current) {
    runnerRef.current = createE2eeBootstrap(dependenciesRef.current);
  }

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [state, setState] = useState<E2eeBootstrapState>({
    status: "idle",
    message: null,
    registeredAt: null,
    deviceId: null,
  });

  const run = useCallback(async () => {
    const next = await runnerRef.current!.run(sessionRef.current, setState);
    setState(next);
  }, []);

  const reset = useCallback(async () => {
    const next = await runnerRef.current!.reset(sessionRef.current, setState);
    setState(next);
  }, []);

  const retry = useCallback(() => {
    void run();
  }, [run]);

  useEffect(() => {
    void run();
  }, [run, session?.id, session?.emailVerifiedAt]);

  const value = useMemo(
    () => ({ ...state, retry, reset }),
    [state, retry, reset],
  );

  return <E2eeBootstrapContext.Provider value={value}>{children}</E2eeBootstrapContext.Provider>;
}
```

- [ ] **Step 5: Export the provider from the feature barrel**

In `Frontend/features/e2ee/index.ts`, add:

```ts
export { E2eeBootstrapProvider, useE2eeBootstrap } from "./client/use-e2ee-bootstrap";
export type { E2eeBootstrapState, E2eeBootstrapStatus } from "./domain/e2ee";
```

- [ ] **Step 6: Mount the provider in the root layout**

In `Frontend/app/layout.tsx`, import the provider:

```ts
import { E2eeBootstrapProvider } from "@/features/e2ee";
```

Replace the session provider block with:

```tsx
        <SessionProvider session={session}>
          <E2eeBootstrapProvider session={session}>
            <SettingsProvider initial={initial} initialError={initialError}>
              {children}
            </SettingsProvider>
          </E2eeBootstrapProvider>
        </SessionProvider>
```

- [ ] **Step 7: Run the focused provider test**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/bootstrap-provider.test.tsx
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add Frontend/features/e2ee/client/e2ee-dependencies.ts Frontend/features/e2ee/client/use-e2ee-bootstrap.tsx Frontend/features/e2ee/index.ts Frontend/app/layout.tsx Frontend/features/e2ee/__tests__/bootstrap-provider.test.tsx
git commit -m "feat(e2ee): bootstrap device setup from the app shell"
```

---

### Task 9: Read-only E2EE Settings status panel

**Files:**
- Create: `Frontend/features/e2ee/ui/components/e2ee-status-panel.tsx`
- Create: `Frontend/features/e2ee/ui/containers/e2ee-status.tsx`
- Modify: `Frontend/features/e2ee/index.ts`
- Modify: `Frontend/features/settings/ui/containers/settings-container.tsx`
- Modify: `Frontend/tests/settings/settings-container.test.tsx`
- Modify: `Frontend/tests/settings/blocks.test.tsx`
- Create: `Frontend/features/e2ee/__tests__/status-panel.test.tsx`

**Interfaces:**
- Consumes: `useE2eeBootstrap` context; `E2eeBootstrapStatus`.
- Produces: `E2eeStatusPanel` (presentational), `E2eeStatus` (Settings-connected); `E2eeStatus` returns `null` when the provider context is absent.

- [ ] **Step 1: Write the failing panel tests**

Create `Frontend/features/e2ee/__tests__/status-panel.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { E2eeStatusPanel, type E2eeStatusPanelProps } from "../ui/components/e2ee-status-panel";
import { E2eeStatus } from "../ui/containers/e2ee-status";

jest.mock("../client/e2ee-dependencies", () => ({
  createDefaultE2eeDependencies: jest.fn(),
}));

type PanelExtras = Partial<Omit<E2eeStatusPanelProps, "status" | "onReset" | "onRetry">>;

function renderPanel(status: E2eeStatusPanelProps["status"], extra: PanelExtras = {}) {
  const onReset = jest.fn();
  const onRetry = jest.fn();
  render(
    <E2eeStatusPanel
      status={status}
      message={null}
      registeredAt={null}
      onReset={onReset}
      onRetry={onRetry}
      {...extra}
    />,
  );

  return { onReset, onRetry };
}

describe("E2eeStatusPanel", () => {
  it("shows setup progress and ready copy without any registration form", () => {
    renderPanel("checking");
    expect(screen.getByText("Checking encryption setup…")).toBeInTheDocument();

    renderPanel("generating");
    expect(screen.getByText("Setting up end-to-end encryption…")).toBeInTheDocument();

    renderPanel("ready", { registeredAt: "2026-12-03T00:00:00.000Z" });
    expect(
      screen.getByText("This browser is ready for end-to-end encrypted chats."),
    ).toBeInTheDocument();
    expect(screen.getByText("Registered 2026-12-03")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("explains unsupported browsers without offering registration", () => {
    renderPanel("unsupported");

    expect(
      screen.getByText("This browser does not support the encryption required for secret chats."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers retry for storage and setup failures", async () => {
    const storage = renderPanel("storage_unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(storage.onRetry).toHaveBeenCalledTimes(1);
  });

  it("requires confirmation before resetting keys and never auto-rotates", async () => {
    const { onReset } = renderPanel("keys_missing");

    expect(onReset).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Reset encryption keys" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Reset keys" }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("renders the sanitized error message with retry", async () => {
    const { onRetry } = renderPanel("error", { message: "Backend unavailable" });

    expect(screen.getByRole("alert")).toHaveTextContent("Backend unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when the bootstrap provider is absent", () => {
    const { container } = render(<E2eeStatus />);
    expect(container).toBeEmptyDOMElement();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/status-panel.test.tsx
```

Expected: FAIL with missing modules.

- [ ] **Step 3: Implement the presentational panel**

Create `Frontend/features/e2ee/ui/components/e2ee-status-panel.tsx`:

```tsx
"use client";

import type { E2eeBootstrapStatus } from "../../domain/e2ee";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";

export type E2eeStatusPanelProps = {
  status: E2eeBootstrapStatus;
  message: string | null;
  registeredAt: string | null;
  resetPending?: boolean;
  onReset: () => void | Promise<void>;
  onRetry: () => void;
};

function registrationDate(value: string): string {
  return new Date(value).toISOString().slice(0, 10);
}

export function E2eeStatusPanel({
  status,
  message,
  registeredAt,
  resetPending = false,
  onReset,
  onRetry,
}: E2eeStatusPanelProps) {
  return (
    <section aria-label="End-to-end encryption" className="flex flex-col gap-3">
      <h2 className="font-medium">End-to-end encryption</h2>

      {status === "idle" || status === "checking" ? (
        <p className="text-sm">Checking encryption setup…</p>
      ) : null}

      {status === "generating" || status === "registering" ? (
        <p className="text-sm">Setting up end-to-end encryption…</p>
      ) : null}

      {status === "ready" ? (
        <>
          <p className="text-sm">This browser is ready for end-to-end encrypted chats.</p>
          {registeredAt ? (
            <p className="text-xs text-gray-600 dark:text-gray-400">
              Registered {registrationDate(registeredAt)}
            </p>
          ) : null}
        </>
      ) : null}

      {status === "keys_missing" ? (
        <>
          <p className="text-sm">Encryption keys are unavailable on this browser.</p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="destructive" disabled={resetPending}>
                Reset encryption keys
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset encryption keys?</AlertDialogTitle>
                <AlertDialogDescription>
                  This replaces the keys for this browser. Existing secret-chat history on this
                  device cannot be decrypted after a reset.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void onReset()}>Reset keys</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}

      {status === "unsupported" ? (
        <p className="text-sm">
          This browser does not support the encryption required for secret chats.
        </p>
      ) : null}

      {status === "storage_unavailable" ? (
        <>
          <p className="text-sm">Encryption keys could not be stored on this browser.</p>
          <Button type="button" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </>
      ) : null}

      {status === "error" ? (
        <>
          <p role="alert" className="text-sm">
            {message ?? "Encryption setup failed."}
          </p>
          <Button type="button" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </>
      ) : null}
    </section>
  );
}
```

- [ ] **Step 4: Implement the connected container**

Create `Frontend/features/e2ee/ui/containers/e2ee-status.tsx`:

```tsx
"use client";

import { useState } from "react";

import { useE2eeBootstrap } from "../../client/use-e2ee-bootstrap";
import { E2eeStatusPanel } from "../components/e2ee-status-panel";

export function E2eeStatus() {
  const bootstrap = useE2eeBootstrap();
  const [resetPending, setResetPending] = useState(false);

  if (!bootstrap) {
    return null;
  }

  async function reset() {
    if (!bootstrap) {
      return;
    }

    setResetPending(true);

    try {
      await bootstrap.reset();
    } finally {
      setResetPending(false);
    }
  }

  return (
    <E2eeStatusPanel
      status={bootstrap.status}
      message={bootstrap.message}
      registeredAt={bootstrap.registeredAt}
      resetPending={resetPending}
      onReset={reset}
      onRetry={bootstrap.retry}
    />
  );
}
```

- [ ] **Step 5: Export the container and mount it in Settings**

In `Frontend/features/e2ee/index.ts`, add:

```ts
export { E2eeStatus } from "./ui/containers/e2ee-status";
```

In `Frontend/features/settings/ui/containers/settings-container.tsx`, add the cross-feature public import:

```ts
import { E2eeStatus } from "@/features/e2ee";
```

Then render it immediately after `DevicesList`:

```tsx
      <DevicesList sessions={sessions} onRevoke={revoke} pendingId={pendingSessionId} />
      <E2eeStatus />
      <MfaPanel />
```

The settings tests already mock the other cross-feature barrels. Add this mock next to them in both `Frontend/tests/settings/settings-container.test.tsx` and `Frontend/tests/settings/blocks.test.tsx` so the settings suite never loads the E2EE server-action modules:

```ts
jest.mock("@/features/e2ee", () => ({ E2eeStatus: () => null }));
```

- [ ] **Step 6: Run the focused panel and existing Settings tests**

Run:

```bash
cd Frontend
pnpm test --runInBand --silent features/e2ee/__tests__/status-panel.test.tsx tests/settings/settings-container.test.tsx tests/settings/blocks.test.tsx features/settings
```

Expected: PASS. `E2eeStatus` must render nothing in the existing Settings tests because they do not mount the E2EE provider.

- [ ] **Step 7: Commit**

```bash
git add Frontend/features/e2ee/ui/components/e2ee-status-panel.tsx Frontend/features/e2ee/ui/containers/e2ee-status.tsx Frontend/features/e2ee/index.ts Frontend/features/settings/ui/containers/settings-container.tsx Frontend/features/e2ee/__tests__/status-panel.test.tsx Frontend/tests/settings/settings-container.test.tsx Frontend/tests/settings/blocks.test.tsx
git commit -m "feat(e2ee): show read-only encryption status in settings"
```

---

### Task 10: Documentation and full verification

**Files:**
- Modify: `docs/frontend-refactor-and-backend-integration-audit.md`

**Interfaces:**
- Consumes: all previous tasks.
- Produces: decision/verification record and full gate evidence.

- [ ] **Step 1: Append the decision record**

Append a new section at the end of the `# Decision log` section in `docs/frontend-refactor-and-backend-integration-audit.md`:

```md
## 2026-12-03 — Automatic E2EE device setup

- **Decision:** E2EE devices are created automatically from the browser after a verified session loads. No manual registration prompt exists. The browser generates Ed25519 signing and X25519 identity/prekey material with native WebCrypto, stores private keys as non-extractable `CryptoKey` objects in IndexedDB (`mazrof-e2ee`), and registers only public keys and signatures.
- **Backend:** Added `GET /api/e2ee/devices/current` (`e2ee.currentDevice`) returning `{ deviceId, device: E2eeDevice | null }`. It uses the token-derived device id, the existing verified-email gate, and the E2EE rate limiter. No schema change or migration.
- **Frontend:** Added `features/e2ee/client/{crypto,key-store,bootstrap,e2ee-dependencies,use-e2ee-bootstrap}` and a read-only Settings panel. The global provider mounts under `SessionProvider` in `app/layout.tsx`; setup is asynchronous and never blocks chat.
- **Key lifecycle:** Missing or mismatched local keys produce `keys_missing` and never auto-rotate. Reset requires explicit confirmation, writes a `pendingRotation` record before calling rotate, and reconciles against the current server device so a lost response is recovered on the next load.
- **Scope:** Device setup only. Secret-chat message crypto, send/receive, prekey replenishment, and media remain out of scope.
- **Verification:** Record the exact commands and outcomes from Task 10 below when complete.
```

- [ ] **Step 2: Run the full frontend gates**

Ensure no Next dev server is running, then run from `Frontend/`:

```bash
pnpm test --runInBand --silent
pnpm run lint:full
pnpm run typecheck:full
pnpm run format:check
```

Expected: all exit 0. If `pnpm run format:check` fails, run `pnpm exec prettier --write` on the files added or changed by this plan, then re-run the full sequence. (The `pnpm` wrapper may print a `husky install` prepare error because this app lives in a subdirectory; that message is unrelated to the gates as long as the commands themselves run.)

Then, and only with no dev server running:

```bash
pnpm run build
```

Expected: exit 0.

- [ ] **Step 3: Run the full backend gates**

Run from `backend/`:

```bash
pnpm test
pnpm run typecheck
pnpm run lint
pnpm run build
```

Expected: all exit 0. If `pnpm run lint` reports formatting, run `pnpm run check` and re-run the gates.

- [ ] **Step 4: Smoke-test the new endpoint**

The new `e2ee-api.test.ts` integration cases exercise `GET /api/e2ee/devices/current` through the real app harness for registered, unregistered, anonymous, and unverified callers. If a local API with a verified user is already running, also exercise it directly:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:4000/api/e2ee/devices/current
# Expected: 401

curl -s -H "Authorization: Bearer <verified-user-access-token>" \
  http://localhost:4000/api/e2ee/devices/current
# Expected: 200 with { "deviceId": "...", "device": null | { ... } }
```

Do not create or leave temporary users behind. If the local stack is unavailable, record the integration-test coverage as the smoke evidence and state that direct curl was not run.

- [ ] **Step 5: Verify no private material leaks**

Run:

```bash
cd Frontend
grep -R "privateKey" features/e2ee/server features/e2ee/actions || true
```

Expected: no matches. Private key fields may only appear in `client/crypto.ts`, `client/key-store.ts`, `client/bootstrap.ts`, tests, and the plan/spec.

- [ ] **Step 6: Commit the documentation**

```bash
git add docs/frontend-refactor-and-backend-integration-audit.md
git commit -m "docs(e2ee): record automatic device setup"
```

- [ ] **Step 7: Report completion**

Report exactly what changed, the gate commands and outcomes, the smoke-test evidence, and remaining risk: secret-chat message crypto and prekey replenishment are still out of scope, and clearing site data still requires the explicit reset flow.

---

## Self-Review Checklist (run before handoff)

- [ ] **Spec coverage:** current-device endpoint; per-device local keying; Ed25519/X25519 generation; 50 prekeys; IndexedDB non-extractable keys; automatic registration; no prompt; read-only Settings panel; explicit reset; no schema/migration.
- [ ] **Placeholder scan:** no `TBD`, `TODO`, `fill-in-later`, or "similar to Task N".
- [ ] **Type consistency:** `E2eeCurrentDevice`, `E2eeBootstrapStatus`, `E2eeBootstrapState`, `E2eeKeyMaterial`, `StoredE2eeKeyBundle`, `E2eeBootstrapDeps`, `getCurrentDeviceAction`, and `e2ee.currentDevice` match across backend, frontend, tests, and docs.
- [ ] **Review Focus:** each item is pinned to a concrete test named in the task.
- [ ] **Commands:** all use `pnpm`; no push/PR/merge; exact staged paths only.
- [ ] **Layer boundaries:** `client/` imports only domain/contract/actions/shared; `ui/components` imports only domain/shared-ui; `index.ts` has no `server/` or `ui/screens` exports.
- [ ] **Settings isolation:** both settings tests that render `SettingsContainer` mock `@/features/e2ee`, so no E2EE server-action module loads in jsdom.
- [ ] **Deterministic bootstrap tests:** conflict and reset promotion cases pin `createKeyMaterial` to the same material returned by the mocked current-device response.
