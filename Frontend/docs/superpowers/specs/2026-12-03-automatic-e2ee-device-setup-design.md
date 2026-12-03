# Automatic E2EE device setup design

Date: 2026-12-03
Status: approved design; implementation plan pending
Scope: full-stack, limited to automatic device key setup and its read-only Settings status

## 1. Intent and success criteria

Telegram does not ask users to register an end-to-end-encryption device. Secret
chats are device-specific, and the participating devices exchange keys
automatically when a secret chat is created. This app should match that model:
once a verified user opens the app, the browser creates its own E2EE key
material, stores the private keys locally, and registers the public device
bundle with the backend without a setup prompt.

This slice implements automatic device setup only. It does not implement
secret-chat message encryption, secret-chat send/receive, or prekey
replenishment.

Success looks like:

1. A signed-in, verified user with no registered E2EE device is registered
   automatically after the app shell loads, with no registration form or
   prompt.
2. The browser generates an Ed25519 signing key pair, an X25519 identity key
   pair, a signed X25519 prekey, and 50 one-time X25519 prekeys.
3. Private key material stays in IndexedDB as non-extractable `CryptoKey`
   objects. Only public keys and signatures are sent to the backend.
4. Reloading the app or opening a second tab reuses the same local bundle and
   does not re-register the device.
5. A changed auth device lineage is detected through a new current-device
   endpoint, so keys are stored per real backend device id rather than per user
   id alone.
6. Settings shows a read-only "End-to-end encryption" status. It never asks the
   user to register a device.
7. Missing local keys, unsupported browsers, unavailable local storage,
   registration conflicts, and network failures are surfaced without blocking
   chat or the rest of the app.
8. Existing auth-session "Devices" remains separate from E2EE device setup.
9. All new behavior is covered by failing tests written first, and the focused
   and full frontend gates plus the backend verification gates pass.

## 2. Current state and evidence

- `backend/src/modules/e2ee/web/routes/e2ee.router.ts` already exposes device
  registration, rotation, prekey replenishment, own-device listing, peer-device
  listing, and public bundle retrieval under `/api/e2ee`.
- `backend/src/modules/e2ee/logic/e2ee-device.service.ts` already validates key
  shapes and signatures, creates device registrations, lists devices, rotates
  keys, adds prekeys, and consumes bundles.
- `backend/src/modules/e2ee/logic/e2ee-key.service.ts` defines the exact signed
  payloads: `e2ee-identity:` plus the raw 32-byte X25519 identity public key,
  and `e2ee-signed-prekey:${id}:` plus the raw 32-byte X25519 prekey.
- The backend device id is derived from the access token `did` claim, which is
  the refresh-token family id. Clients cannot choose it.
- `Frontend/features/e2ee/actions/devices.ts`,
  `Frontend/features/e2ee/server/gateway.ts`, and
  `Frontend/features/e2ee/client/use-e2ee.ts` already provide registration,
  listing, rotation, prekey replenishment, and bundle-fetch plumbing.
- Those hooks and actions have no UI consumer and no key-generation runtime.
  They require fully formed public keys and signatures.
- `Frontend/shared/client/keys.ts` contains legacy RSA-OAEP helpers used by
  registration. That key material is unrelated to the E2EE registry and must
  not be reused.
- `Frontend/features/settings/ui/containers/settings-container.tsx` already
  renders the auth-session `DevicesList`, which matches Telegram's user-facing
  "Devices" screen. It is not an E2EE registry view.
- `Frontend/app/layout.tsx` already fetches the server session and wraps the app
  in `SessionProvider`, which gives the bootstrap provider an authenticated
  session before rendering the shell.
- The backend requires a verified email for `/api/e2ee` routes.
- The frontend currently has no Ed25519/X25519 crypto dependency and no
  IndexedDB helper. Native WebCrypto supports both algorithms in current
  Chrome, Edge, Firefox, and Safari, covering roughly 90% of global usage at
  the time of this design.

## 3. Decisions

1. Use native WebCrypto Ed25519 and X25519, not a JavaScript curve library.
2. Store private keys in IndexedDB as non-extractable `CryptoKey` objects.
3. Do not register keys unless the private bundle was persisted successfully.
4. Add one supporting backend endpoint,
   `GET /api/e2ee/devices/current`, which returns the current token device id
   and the registered device when one exists.
5. Bootstrap from a global client provider mounted under `SessionProvider` in
   `Frontend/app/layout.tsx`. Do not add a setup page, modal, or registration
   form.
6. Generate 50 one-time prekeys during initial setup. Replenishment is a later
   slice.
7. Never rotate keys silently. A missing local bundle produces `keys_missing`
   and an explicit, confirmed recovery action.
8. Recovery uses the existing rotate endpoint with a pending-rotation record so
   a crash between server rotation and local promotion can be resolved on the
   next load.
9. Keep the existing auth-session `DevicesList` unchanged. Add a separate
   "End-to-end encryption" Settings panel.
10. Do not change the backend database schema or add a migration.
11. Add `fake-indexeddb` as a frontend dev dependency for store tests.
12. Use pnpm only. Stage exact paths for local commits. Do not push, open a PR,
    merge, or rewrite history.

## 4. Backend design

### 4.1 Current-device endpoint

Add `GET /api/e2ee/devices/current` to the E2EE router. It is bearer
authenticated, requires a verified email, and uses the existing E2EE rate
limiter.

Success is always `200` for an authenticated caller:

```json
{
  "deviceId": "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
  "device": {
    "deviceId": "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c",
    "userId": "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
    "identityPublicKey": "...",
    "signingPublicKey": "...",
    "identitySignature": "...",
    "signedPrekeyId": 1,
    "hasOneTimePreKeys": true,
    "rotatedAt": null,
    "createdAt": "2026-12-03T00:00:00.000Z"
  }
}
```

`device` is `null` when the current token device has not registered. The
endpoint never returns private keys, prekey contents, or another user's
devices.

### 4.2 Service method

Add `E2eeDeviceService.findForDevice(userId, deviceId)` returning the same
listing shape used by `listForUser`, or `null` when no registration exists. It
uses `E2eeRegistryRepository.findByUserAndDevice` and
`countOneTimePrekeysByDevices` rather than reading all devices.

The controller derives both ids from `req.auth`; no path parameter or body is
accepted. The router registers the route through `DocumentedRouter` with a new
`e2ee.currentDevice` operation, the existing device schema, and the existing
success envelope.

### 4.3 Backend tests

- Unit: `findForDevice` returns a listing with prekey availability and `null`
  for an unregistered device.
- Integration: unregistered current device returns its id and `device: null`.
- Integration: registered current device returns its public fields.
- Integration: anonymous and unverified callers are rejected with the existing
  auth and verified-email behavior.
- OpenAPI/parity checks include the new route and response.

No new error code, schema change, or migration is needed.

## 5. Frontend architecture

### 5.1 Units and responsibilities

```text
Frontend/features/e2ee/contract/dto.ts          current-device DTO
Frontend/features/e2ee/domain/e2ee.ts           current-device domain type
Frontend/features/e2ee/server/gateway.ts        current-device backend call
Frontend/features/e2ee/server/commands.ts       current-device command
Frontend/features/e2ee/actions/devices.ts       current-device server action
Frontend/features/e2ee/client/crypto.ts         WebCrypto generation/signing/encoding
Frontend/features/e2ee/client/key-store.ts      IndexedDB persistence interface + adapter
Frontend/features/e2ee/client/bootstrap.ts      orchestration state machine
Frontend/features/e2ee/client/use-e2ee-bootstrap.tsx  React provider/context
Frontend/features/e2ee/ui/components/e2ee-status-panel.tsx  presentational status
Frontend/features/e2ee/ui/containers/e2ee-status.tsx       Settings-connected status
```

`crypto.ts`, `key-store.ts`, and `bootstrap.ts` contain no React imports.
`use-e2ee-bootstrap.tsx` owns React lifecycle and context only. Public exports
stay in `Frontend/features/e2ee/index.ts`; no `export *`.

### 5.2 Domain and contract additions

Add `E2eeCurrentDevice`:

```ts
type E2eeCurrentDevice = {
  deviceId: string;
  device: E2eeDevice | null;
};
```

Add a Zod DTO with a UUID `deviceId` and a nullable existing device schema. The
gateway parses the standard response envelope and maps it through the existing
device mapper. The action validates no input and returns
`ActionResult<E2eeCurrentDevice>`.

### 5.3 WebCrypto key material

`crypto.ts` exports a single generation entry point and small pure helpers:

- `isE2eeCryptoSupported(): Promise<boolean>` attempts an Ed25519 support check
  and an X25519 support check without storing anything.
- `createKeyMaterial(): Promise<GeneratedE2eeKeyMaterial>` generates all
  private/public material.
- `base64UrlEncode(bytes)` and `base64UrlDecode(value)` use unpadded base64url.
- Signing helpers accept the raw identity or prekey bytes and use the exact
  backend payload prefixes.

Generation details:

- Ed25519 signing pair: private key is non-extractable with `sign` usage only;
  public key is exported as raw 32 bytes.
- X25519 identity pair: private key is non-extractable with `deriveBits` usage
  only; public key is exported as raw 32 bytes.
- `identitySignature` signs `e2ee-identity:` plus raw identity public key bytes
  and is 64 bytes.
- Signed prekey: X25519 pair with a random positive 31-bit id; signature signs
  `e2ee-signed-prekey:${id}:` plus raw prekey bytes and is 64 bytes.
- 50 one-time prekeys: X25519 pairs with unique positive 31-bit ids.
- All public values are unpadded base64url strings. Private keys never leave
  the key-store record as `CryptoKey` objects and are never serialized.

### 5.4 IndexedDB key store

Use database `mazrof-e2ee`, version 1, object store `key-bundles`, key path
`id`, where `id` is `${userId}:${deviceId}`.

A stored record contains:

```ts
type E2eeKeyMaterial = {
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
  createdAt: string;
};

type StoredE2eeKeyBundle = {
  id: string;
  version: 1;
  userId: string;
  deviceId: string;
  createdAt: string;
  registeredAt: string | null;
  active: E2eeKeyMaterial | null;
  pendingRotation: E2eeKeyMaterial | null;
};
```

The store exposes an interface so bootstrap tests can use an in-memory adapter:

- `get(userId, deviceId)`
- `createIfAbsent(record)` using an atomic IndexedDB `add`, returning the
  existing record if another tab won the race
- `put(record)` for registration timestamps, pending rotation, and promotion
- `delete(userId, deviceId)` for test and recovery cleanup

If IndexedDB cannot be opened or a write fails, bootstrap stops before calling
the registration endpoint and reports `storage_unavailable`.

### 5.5 Bootstrap flow

The provider receives the server session as a prop, not from a new fetch. It
runs only when `session !== null` and `session.emailVerifiedAt !== null`.

1. If cryptography is unsupported, stop at `unsupported`.
2. `checking`: call `getCurrentDeviceAction`.
3. Load the local record for `userId + deviceId`.
4. If `pendingRotation` exists and the server device matches its public keys,
   promote `pendingRotation` to `active`, clear the pending value, and continue.
5. If `device === null`:
   - If `active` is absent, generate 50 prekeys and write the record with
     `active` populated and `registeredAt: null`; if the write fails, stop at
     `storage_unavailable`.
   - `registering`: call `registerDeviceAction` with public material only.
   - On success, mark the local record registered and report `ready`.
6. If `device` exists:
   - If `active` is absent, report `keys_missing`.
   - Compare `identityPublicKey` and `signingPublicKey`; mismatch reports
     `keys_missing`; match reports `ready`.
7. If registration returns `E2EE_DEVICE_CONFLICT`, re-fetch the current device.
   If it is registered and the local public keys match, report `ready`;
   otherwise report `keys_missing`.
8. Any other registration failure reports `error` with the action message.

The effect must be safe under React StrictMode and multiple tabs. It uses an
in-flight promise keyed by `userId + deviceId`; IndexedDB `add` remains the
cross-tab source of truth for key creation.

### 5.6 Reset flow

`keys_missing` exposes a confirmed **Reset encryption keys** action. It is a
recovery action, not initial registration.

1. Load the local record, creating an empty one with `active: null` if the
   record does not exist.
2. Generate fresh key material.
3. Write it as `pendingRotation`. If this write fails, stop with
   `storage_unavailable` and leave the previous record unchanged.
4. Call `rotateDeviceAction` with the pending public material.
5. Re-fetch the current device after the rotation attempt. If the server device
   matches the pending public keys, promote `pendingRotation` to `active`, clear
   the pending value, and report `ready`.
6. If the server does not match, clear `pendingRotation`, keep the prior active
   material, and report `error`. Re-fetching handles a response lost after the
   server committed the rotation.
7. On the next load, a leftover pending rotation is promoted only if the
   server device's public keys match it; otherwise it is cleared.

An explicit confirmation dialog is required because reset invalidates the
ability to decrypt existing secret-chat history on this device. Secret-chat
history is not implemented yet, but the action is written with that invariant.

### 5.7 UI

Add `E2eeStatus` to `SettingsContainer` immediately after `DevicesList`.

- `idle` and `checking`: "Checking encryption setup…"
- `generating` and `registering`: "Setting up end-to-end encryption…"
- `ready`: "This browser is ready for end-to-end encrypted chats."
- `keys_missing`: "Encryption keys are unavailable on this browser." plus a
  confirmed reset button.
- `unsupported`: "This browser does not support the encryption required for
  secret chats."
- `storage_unavailable`: "Encryption keys could not be stored on this browser."
  plus a retry button.
- `error`: the sanitized failure message plus a retry button.

The panel never renders a registration form. It does not show the auth-session
list and does not reuse `DevicesList`. A ready state may show the registration
date but not key material or prekey contents.

### 5.8 Provider mounting

`Frontend/app/layout.tsx` renders:

```tsx
<SessionProvider session={session}>
  <E2eeBootstrapProvider session={session}>
    <SettingsProvider initial={initial} initialError={initialError}>
      {children}
    </SettingsProvider>
  </E2eeBootstrapProvider>
</SessionProvider>
```

The provider is a client component and renders children immediately; setup is
asynchronous and non-blocking. `SettingsContainer` reads the status from the
provider context.

## 6. Data flow

```text
Root layout server session
  -> E2eeBootstrapProvider
  -> getCurrentDeviceAction
  -> getCurrentDeviceCommand
  -> gateway GET /api/e2ee/devices/current
  -> current device or null

unregistered:
  -> WebCrypto createKeyMaterial
  -> IndexedDB createIfAbsent
  -> registerDeviceAction
  -> POST /api/e2ee/devices
  -> mark local record registered
  -> ready

registered:
  -> IndexedDB get
  -> compare public keys
  -> ready or keys_missing
```

No private key or prekey private value crosses a server action, network
request, toast, log, or error message.

## 7. Error handling

- Unsupported WebCrypto: `unsupported`; no registration attempt.
- IndexedDB open/write failure: `storage_unavailable`; no registration attempt.
- Network, rate-limit, contract, or backend failure during setup: `error` with
  the action message and a retry action; chat remains usable.
- Registration conflict: resolve through the current-device endpoint and local
  public-key comparison as described above.
- Missing or mismatched local keys for a registered device: `keys_missing`;
  never auto-rotate.
- Reset failure: re-fetch the current device. Promote a pending rotation only
  when the server matches it; otherwise clear the pending rotation, keep the
  prior active material, and show the action error.
- `EMAIL_NOT_VERIFIED` is not expected because the provider gates on the server
  session; if it still occurs it is treated as a normal `error`.
- Do not log session cookies, private keys, prekey private values, or full
  registration payloads.

## 8. Security invariants

- Private keys are generated in the browser and stored as non-extractable
  `CryptoKey` objects.
- Only public keys and Ed25519 signatures are sent to the backend.
- The backend remains authoritative for key-shape validation, signature
  verification, device ownership, and rate limiting.
- The current-device endpoint returns only the caller's own device.
- No new database table, column, or migration is introduced.
- The existing auth-session device list and the E2EE registry stay separate.
- Secret-chat message crypto remains out of scope, so this slice cannot claim
  that secret messages are usable end to end.

## 9. Testing strategy

Write failing tests before each behavior.

Backend:

- Unit test for `E2eeDeviceService.findForDevice` with and without a device.
- Integration tests for the current-device route: unregistered, registered,
  anonymous, unverified, and no private material.
- Update OpenAPI contract/parity tests for the new operation.

Frontend:

- Contract/gateway/action tests for `E2eeCurrentDevice`, including the nullable
  device and envelope parsing.
- `crypto.test.ts`: support detection, exact public/signature lengths,
  signature verification with WebCrypto, unique prekey ids, and base64url
  round-trips.
- `key-store.test.ts` with `fake-indexeddb`: per-device keying, atomic
  `createIfAbsent`, existing-record return on race, CryptoKey round-trip,
  pending rotation, and storage failure handling.
- `bootstrap.test.tsx`: no session, unverified session, unsupported crypto,
  storage unavailable, first setup, already ready, missing local keys, public
  key mismatch, registration conflict with matching keys, registration
  conflict with mismatching keys, network error, retry, and reset.
- `status-panel.test.tsx`: every status, reset confirmation, retry, and absence
  of any registration prompt.
- Existing E2EE, auth, settings, and chat tests must remain green.

## 10. Verification gates

From `Frontend/` after implementation:

- Focused E2EE tests first, then `pnpm test --runInBand --silent`.
- `pnpm run lint:full`
- `pnpm run typecheck:full`
- `pnpm run format:check`
- `pnpm run build` only when no Next dev server is running.

From `backend/`:

- Focused E2EE integration/unit tests, then `pnpm test`.
- `pnpm run typecheck`
- `pnpm run lint`
- `pnpm run build`
- Smoke-test `GET /api/e2ee/devices/current` for an authenticated registered
  device and for an unregistered current device, plus one unauthenticated
  error path, if the local API and dependencies are available.

Also update `docs/frontend-refactor-and-backend-integration-audit.md` with the
decision, new endpoint, UI behavior, and verification results.

## 11. Out of scope

- Secret-chat message encryption, decryption, send, receive, and UI.
- Secret-chat prekey bundle consumption in the frontend.
- Automatic prekey replenishment.
- Media in secret chats.
- Backend schema, migration, or secret-chat API changes.
- Replacing the legacy RSA helpers or the auth registration key flow.
- Admin, calls, global search, or other unrelated gaps.

## 12. Risks and follow-ups

- Native Ed25519/X25519 is available in roughly 90% of browsers. Unsupported
  browsers show a clear status; a future slice may add a tested fallback if
  product requirements demand older browsers.
- Clearing site data removes private keys. The explicit reset flow restores a
  usable device, but previous secret-chat history would be unrecoverable. That
  is consistent with device-specific secret chats.
- Prekey replenishment is deferred, so the registry may eventually exhaust the
  initial 50 one-time prekeys once secret-chat messaging is implemented.
- The current-device endpoint is an additional public API surface and must be
  documented and kept aligned with the device presentation schema.
