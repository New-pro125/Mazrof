# k6 Load Testing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an isolated, capped Docker stack and a k6 harness that finds the highest 5-minute-stable VU count for the Telegram-clone API with ≤0.1% errors.

**Architecture:** Pure helper modules are shared by Node orchestration scripts and k6 scripts. A host-network Compose stack caps API + backing services to 2 vCPU / 4 GB total and builds the API from the host's `node_modules` and `dist`. k6 runs on the host with one virtual client IP per VU, runs weighted self-service workflows, and the orchestrator performs ramp discovery plus repeated 5-minute confirmations with explicit gates.

**Tech Stack:** Node 24 (`node:test`, built-in `fetch`), k6 (host binary), Docker 29 / Compose 2.40 with BuildKit named contexts, PostgreSQL 18, Redis 8, MinIO, Mailpit, Prometheus-style k6 metrics.

**Spec:** `backend/docs/superpowers/specs/2026-11-26-k6-load-testing-design.md`

## Global Constraints

- Work only under `backend/`; do not change application source, production `Dockerfile`, production `.dockerignore`, or `package.json`.
- Host Node is v24.21.0; Docker is 29.0.2; Compose is v2.40.3; BuildKit is v0.30.0.
- The Docker base image is `node:24-bookworm-slim`, pulled **manually once** and reused from cache. The orchestrator must never pull it.
- k6 is a **host binary**, installed manually. The orchestrator must never install it.
- Combined container budget: **2.00 vCPU / 3584 MB** (API 1.00/1536, Postgres 0.50/1024, Redis 0.15/256, MinIO 0.20/512, Mailpit 0.10/128, storage-init 0.05/128).
- Host-network ports: API 4100, PostgreSQL 5435, Redis 6382, MinIO 9100/9101, Mailpit 1026/8026.
- Test config: `TRUST_PROXY=1`, `CAPTCHA_ENABLED=false`, `MFA_ENABLED=false`, `NOTIFICATION_PROVIDER=logging`, `MEDIA_SCAN_REQUIRED=false`, `NODE_ENV=development`.
- Error gate: `http_req_failed < 0.001`; checks rate exactly 1.0; p95 < 1000 ms; p99 < 2000 ms; no 30-second window > 0.001 failures.
- Default `MAX_VUS=500`; confirmation uses exactly 5-minute measured windows after a separate 30-second warm-up.
- `RUN_ID` salts are reserved: seed `90`, smoke `91`, discovery `0…10`, warm-ups/confirmations `20…35`. Every stage therefore has fresh Redis rate-limit buckets; `virtualIp()` rejects salts above 99.
- Preflight checks **every** Compose image, not only the Node base, so capped internet never triggers an implicit pull. Manual commands are printed for each missing image.
- Markdown files under `backend/` are gitignored (`*.md` with README/AGENTS exceptions); use `git add -f` for new spec/plan files.

## Review Focus

- **Missing k6 binary or uncached image:** preflight must fail fast with manual instructions and make zero network calls. Test: `scripts/orchestrate.test.mjs` `preflight()` with missing command/image stubs, including a non-Node Compose image.
- **Rate-limit budget per virtual IP across warm-up and trial:** unique IPs must include a trial salt so Redis counters from earlier stages do not cause artificial 429s. Test: `lib/helpers.test.mjs` `virtualIp()` distinctness across VUs and trials, and reserved-salt boundaries.
- **Refresh-token reuse across runs:** k6 must log in at the start of each k6 process instead of reusing seed refresh tokens, because refresh rotates single-use tokens. Both the VU and its peer are logged in so expired seed tokens never break chat/member workflows. Test: smoke run plus `common.js` `ensureAuthenticated()` code path.
- **`204 No Content` has no body:** the API wrapper must not fail the envelope check on 204 and must return `null`. Test: smoke run check plus `k6/common.js` code path reviewed in Task 4.
- **Mailpit delivery latency and code shape:** verification codes may arrive after registration and appear in message text. Test: `setup/seed.test.mjs` with stubbed fetch that delays and returns Mailpit-shaped messages.
- **Boundary of the 0.1% gate:** global rate equal to 0.001 fails while a 30-second window at exactly 0.001 passes; points at window boundaries must not be double-counted. Test: `lib/helpers.test.mjs` `evaluateGates()` and `windowFailureRates()`.

---

### Task 1: Shared pure helpers and unit tests

**Files:**
- Create: `backend/load-tests/lib/helpers.js`
- Create: `backend/load-tests/lib/helpers.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: `virtualIp(vuId, trial = 0): string`, `profileUsername(vuId): string`, `parseVerificationCode(text): string | null`, `windowFailureRates(points, windowMs = 30000): Array<{ start: number, failures: number, total: number, rate: number }>`, `evaluateGates({ summary, windows }): { pass: boolean, reasons: string[] }`.
- `summary` shape: `{ vus: number, duration: string, requestCount: number, errorRate: number, checkRate: number, p95: number, p99: number }`; gate helpers only read the last five fields.
- `points` shape: `{ time: number, value: number }[]` where `value` is 0 or 1 for `http_req_failed`.

- [ ] **Step 1: Write the failing helper tests**

```js
// backend/load-tests/lib/helpers.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  evaluateGates,
  parseVerificationCode,
  profileUsername,
  virtualIp,
  windowFailureRates,
} from './helpers.js';

test('virtualIp is deterministic, unique per VU and trial, and bounded', () => {
  assert.equal(virtualIp(0), '10.1.0.0');
  assert.equal(virtualIp(65535), '10.1.255.255');
  assert.equal(virtualIp(1, 2), '10.3.0.1');
  assert.equal(virtualIp(1, 99), '10.100.0.1');
  assert.notEqual(virtualIp(1, 0), virtualIp(1, 1));
  assert.notEqual(virtualIp(1, 90), virtualIp(1, 91));
  assert.throws(() => virtualIp(65536), RangeError);
  assert.throws(() => virtualIp(1, 100), RangeError);
});

test('profileUsername satisfies the API username pattern', () => {
  assert.equal(profileUsername(7), 'vu00007');
  assert.match(profileUsername(7), /^[a-z][a-z0-9_]{4,31}$/);
});

test('parseVerificationCode finds the emailed six-digit code', () => {
  const body = 'Your verification code is: 123456\n\nIt expires at 2026-11-26T00:00:00.000Z.';
  assert.equal(parseVerificationCode(body), '123456');
  assert.equal(parseVerificationCode('nothing here'), null);
});

test('windowFailureRates buckets points without double-counting boundaries', () => {
  const windows = windowFailureRates([
    { time: 0, value: 0 },
    { time: 1000, value: 1 },
    { time: 30000, value: 1 },
  ]);
  assert.deepEqual(windows, [
    { start: 0, failures: 1, total: 2, rate: 0.5 },
    { start: 30000, failures: 1, total: 1, rate: 1 },
  ]);
});

test('evaluateGates enforces strict global error and latency bounds', () => {
  const summary = { requestCount: 1000, errorRate: 0.001, checkRate: 1, p95: 999, p99: 1999 };
  const reasons = evaluateGates({ summary, windows: [] }).reasons;
  assert.ok(reasons.includes('errorRate'));
  assert.equal(
    evaluateGates({ summary: { ...summary, errorRate: 0 }, windows: [] }).pass,
    true,
  );
  assert.equal(
    evaluateGates({ summary: { ...summary, errorRate: 0, p95: 1000 }, windows: [] }).pass,
    false,
  );
  assert.equal(
    evaluateGates({ summary: { ...summary, errorRate: 0, checkRate: 0.999 }, windows: [] }).pass,
    false,
  );
  const exactWindow = [{ start: 0, failures: 1, total: 1000, rate: 0.001 }];
  assert.equal(
    evaluateGates({ summary: { ...summary, errorRate: 0 }, windows: exactWindow }).pass,
    true,
  );
  const badWindow = [{ start: 0, failures: 2, total: 1000, rate: 0.002 }];
  assert.equal(
    evaluateGates({ summary: { ...summary, errorRate: 0 }, windows: badWindow }).pass,
    false,
  );
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend/load-tests && node --test lib/helpers.test.mjs`
Expected: FAIL with `Cannot find module './helpers.js'`.

- [ ] **Step 3: Write the helpers**

```js
// backend/load-tests/lib/helpers.js
export function virtualIp(vuId, trial = 0) {
  const id = Number(vuId);
  const salt = Number(trial);
  if (!Number.isInteger(id) || id < 0 || id > 65535) {
    throw new RangeError('vuId must be an integer from 0 to 65535');
  }
  if (!Number.isInteger(salt) || salt < 0 || salt > 99) {
    throw new RangeError('trial must be an integer from 0 to 99');
  }
  return `10.${salt + 1}.${(id >> 8) & 255}.${id & 255}`;
}

export function profileUsername(vuId) {
  return `vu${String(vuId).padStart(5, '0')}`;
}

export function parseVerificationCode(text) {
  const preferred = /Your verification code is:\s*(\d{6})/.exec(String(text ?? ''));
  if (preferred) return preferred[1];
  const fallback = /\b\d{6}\b/.exec(String(text ?? ''));
  return fallback ? fallback[0] : null;
}

export function windowFailureRates(points, windowMs = 30000) {
  const buckets = new Map();
  for (const point of points) {
    const start = Math.floor(Number(point.time) / windowMs) * windowMs;
    const bucket = buckets.get(start) ?? { start, failures: 0, total: 0 };
    bucket.total += 1;
    bucket.failures += Number(point.value) === 1 ? 1 : 0;
    buckets.set(start, bucket);
  }
  return [...buckets.values()]
    .sort((a, b) => a.start - b.start)
    .map((bucket) => ({ ...bucket, rate: bucket.failures / bucket.total }));
}

export function evaluateGates({ summary, windows }) {
  const reasons = [];
  if (!(summary.errorRate < 0.001)) reasons.push('errorRate');
  if (!(summary.checkRate === 1)) reasons.push('checks');
  if (!(summary.p95 < 1000)) reasons.push('p95');
  if (!(summary.p99 < 2000)) reasons.push('p99');
  if (windows.some((window) => window.rate > 0.001)) reasons.push('windowErrorRate');
  return { pass: reasons.length === 0, reasons };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd backend/load-tests && node --test lib/helpers.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add backend/load-tests/lib/helpers.js backend/load-tests/lib/helpers.test.mjs
git commit -m "test(load): add shared helper gates and virtual IP logic"
```

---

### Task 2: Isolated Docker stack, build image, config, and runbook

**Files:**
- Create: `backend/load-tests/Dockerfile.loadtest`
- Create: `backend/load-tests/docker-compose.yml`
- Create: `backend/load-tests/.env.loadtest`
- Create: `backend/load-tests/.gitignore`
- Create: `backend/load-tests/README.md`

**Interfaces:**
- Consumes: host `backend/dist` and `backend/node_modules` after `npm run build`.
- Produces: Compose service names `api`, `postgres`, `redis`, `minio`, `storage-init`, `mailpit`; API at `http://localhost:4100`; Mailpit API at `http://localhost:8026/api/v1`.

- [ ] **Step 1: Write the load-test Dockerfile**

```dockerfile
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=development
COPY package.json ./
COPY --from=node_modules . ./node_modules
COPY --from=dist . ./dist
USER node
EXPOSE 4000
CMD ["node", "dist/src/index.js"]
```

Do not add a `# syntax=` directive: the Docker 29 built-in BuildKit frontend already
supports named contexts, and the directive would pull `docker/dockerfile:1` on a
cold cache. The named-context build was verified with a cached base image.

- [ ] **Step 2: Write the Compose stack**

```yaml
name: telegram-loadtest

services:
  api:
    build:
      context: ..
      dockerfile: load-tests/Dockerfile.loadtest
      additional_contexts:
        node_modules: ../node_modules
        dist: ../dist
    env_file: .env.loadtest
    network_mode: host
    cpus: 1.0
    mem_limit: 1536m
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
      minio:
        condition: service_healthy
      storage-init:
        condition: service_completed_successfully
      mailpit:
        condition: service_healthy
    healthcheck:
      test:
        - CMD-SHELL
        - "node -e \"fetch('http://127.0.0.1:4100/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))\""
      interval: 5s
      timeout: 3s
      retries: 20

  postgres:
    image: postgres:18-alpine
    network_mode: host
    cpus: 0.5
    mem_limit: 1024m
    environment:
      POSTGRES_DB: ${POSTGRES_DB:-inversify}
      POSTGRES_USER: ${POSTGRES_USER:-app}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:-app}
    command:
      - postgres
      - -c
      - listen_port=5435
      - -c
      - shared_buffers=256MB
    healthcheck:
      test:
        - CMD-SHELL
        - "pg_isready -h 127.0.0.1 -p 5435 -U ${POSTGRES_USER:-app} -d ${POSTGRES_DB:-inversify}"
      interval: 5s
      timeout: 3s
      retries: 20

  redis:
    image: redis:8-alpine
    network_mode: host
    cpus: 0.15
    mem_limit: 256m
    command:
      - redis-server
      - --port
      - "6382"
      - --appendonly
      - "no"
    healthcheck:
      test:
        - CMD-SHELL
        - "redis-cli -p 6382 ping | grep -q PONG"
      interval: 5s
      timeout: 3s
      retries: 20

  minio:
    image: bitnamilegacy/minio:2025.7.23-debian-12-r5
    network_mode: host
    cpus: 0.2
    mem_limit: 512m
    environment:
      MINIO_ROOT_USER: ${MINIO_ROOT_USER:-minioadmin}
      MINIO_ROOT_PASSWORD: ${MINIO_ROOT_PASSWORD:-minioadmin}
      MINIO_DEFAULT_BUCKETS: ${MINIO_BUCKET:-messenger-media}
      MINIO_API_PORT_NUMBER: "9100"
      MINIO_CONSOLE_PORT_NUMBER: "9101"
    healthcheck:
      test:
        - CMD-SHELL
        - "curl -fsS http://127.0.0.1:9100/minio/health/live"
      interval: 5s
      timeout: 5s
      retries: 20

  storage-init:
    image: amazon/aws-cli:2.32.0
    network_mode: host
    cpus: 0.05
    mem_limit: 128m
    restart: "no"
    depends_on:
      minio:
        condition: service_healthy
    environment:
      AWS_ACCESS_KEY_ID: ${MINIO_ROOT_USER:-minioadmin}
      AWS_SECRET_ACCESS_KEY: ${MINIO_ROOT_PASSWORD:-minioadmin}
      AWS_DEFAULT_REGION: ${MINIO_REGION:-us-east-1}
    entrypoint:
      - /bin/sh
      - -c
      - >
        aws --endpoint-url http://127.0.0.1:9100 s3api head-bucket --bucket "${MINIO_BUCKET:-messenger-media}" 2>/dev/null ||
        aws --endpoint-url http://127.0.0.1:9100 s3api create-bucket --bucket "${MINIO_BUCKET:-messenger-media}" &&
        aws --endpoint-url http://127.0.0.1:9100 s3api put-bucket-versioning --bucket "${MINIO_BUCKET:-messenger-media}" --versioning-configuration Status=Enabled

  mailpit:
    image: axllent/mailpit:latest
    network_mode: host
    cpus: 0.1
    mem_limit: 128m
    command:
      - --listen
      - 0.0.0.0:1026
      - --ui-listen
      - 0.0.0.0:8026
    healthcheck:
      test:
        - CMD-SHELL
        - "wget -q --spider http://127.0.0.1:8026/ || exit 1"
      interval: 5s
      timeout: 3s
      retries: 20
```

- [ ] **Step 3: Write the test environment file**

```dotenv
NODE_ENV=development
PORT=4100
APP_ORIGIN=http://localhost:5173
DOCS_ENABLED=false
LOG_LEVEL=warn
METRICS_ENABLED=true
TRUST_PROXY=1

DATABASE_URL=postgres://app:app@localhost:5435/inversify
DB_POOL_MAX=10
REDIS_URL=redis://localhost:6382

CAPTCHA_ENABLED=false
MFA_ENABLED=false
ACCESS_TOKEN_TTL_SECONDS=900

SMTP_HOST=localhost
SMTP_PORT=1026
SMTP_SECURE=false
SMTP_FROM=no-reply@example.com

NOTIFICATIONS_ENABLED=true
NOTIFICATION_TARGET_ENCRYPTION_KEY=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
NOTIFICATION_PROVIDER=logging
NOTIFICATION_MAX_TARGETS_PER_USER=20

MEDIA_BUCKET=messenger-media
MEDIA_REGION=us-east-1
MEDIA_ENDPOINT=http://localhost:9100
MEDIA_ACCESS_KEY_ID=minioadmin
MEDIA_SECRET_ACCESS_KEY=minioadmin
MEDIA_FORCE_PATH_STYLE=true
MEDIA_SCAN_REQUIRED=false
MEDIA_MAX_BYTES=52428800
```

The notification encryption key is 43 `A` characters: a base64url-encoded
32-byte all-zero test key. It is not a secret.

- [ ] **Step 4: Ignore run artifacts**

```gitignore
# backend/load-tests/.gitignore
results/
```

- [ ] **Step 5: Validate Compose without pulling anything**

Run: `cd backend/load-tests && docker compose -f docker-compose.yml config --quiet`
Expected: exit 0, no image pull output.

- [ ] **Step 6: Write the runbook**

````markdown
# k6 load test runbook

## Stop-rule

Neither the orchestrator nor this runbook may be executed with automatic
downloads. Before running anything, manually provide:

```bash
docker pull node:24-bookworm-slim
# Install k6 from the official release for this host, then verify:
k6 version
```

All other Compose images are expected to be cached already. The preflight also
checks `postgres:18-alpine`, `redis:8-alpine`,
`bitnamilegacy/minio:2025.7.23-debian-12-r5`, `amazon/aws-cli:2.32.0`, and
`axllent/mailpit:latest`; if any is missing, pull that exact tag manually.
Do not run any pull or install while the internet connection is capped.

## Layout

See `docs/superpowers/specs/2026-11-26-k6-load-testing-design.md`.

## Ports and caps

API 4100, PostgreSQL 5435, Redis 6382, MinIO 9100/9101, Mailpit 1026/8026.
All containers share 2.00 vCPU / 3584 MB: API 1.00/1536, Postgres 0.50/1024,
Redis 0.15/256, MinIO 0.20/512, Mailpit 0.10/128, storage-init 0.05/128.

## Full run

From `backend/`:

```bash
npm run verify
npm run build
node load-tests/scripts/orchestrate.mjs
```

The orchestrator preflights k6, every Compose image, and the ports, starts a
fresh stack, migrates the database, seeds users through the API, runs a smoke
test, performs ramp discovery, confirms the ceiling with repeated 5-minute
runs, writes `load-tests/results/report.md`, and tears the stack down with
`docker compose down -v`.

## Interpretation

The reported number is the highest VU level that passed two consecutive
5-minute trials with errors below 0.1%, all checks passing, p95 below 1000 ms,
p99 below 2000 ms, and no 30-second window above 0.1% errors. It is a ceiling
for the whole capped stack, not for the API process alone. OAuth, MFA, password
reset, virus scanning, and registration under load are excluded; the report
restates these exclusions.
````

- [ ] **Step 7: Commit**

```bash
git add backend/load-tests/Dockerfile.loadtest backend/load-tests/docker-compose.yml backend/load-tests/.env.loadtest backend/load-tests/.gitignore
git add -f backend/load-tests/README.md
git commit -m "test(load): add capped isolated Docker stack and runbook"
```

---

### Task 3: Seed users through the API with Mailpit codes

**Files:**
- Create: `backend/load-tests/setup/mailpit.mjs`
- Create: `backend/load-tests/setup/seed.mjs`
- Create: `backend/load-tests/setup/seed.test.mjs`

**Interfaces:**
- Consumes: `parseVerificationCode`, `virtualIp`, `profileUsername` from `lib/helpers.js`.
- Produces: `MailpitClient.waitForCode(email, timeoutMs, intervalMs): Promise<string>`; `seedUsers(options): Promise<SeedUser[]>`; `results/users.json`.
- `SeedUser` (persisted in `results/users.json`): `{ vuId, id, email, peerEmail, password, peerId, chatId, deviceId, peerDeviceId }`. Access and refresh tokens are never persisted: every k6 process logs in as both the VU and its peer because seed tokens expire before later trials and refresh tokens are single-use.

- [ ] **Step 1: Write the failing seed tests**

```js
// backend/load-tests/setup/seed.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MailpitClient } from './mailpit.mjs';
import { seedUsers } from './seed.mjs';

function jsonResponse(body, status = 200) {
  return Promise.resolve({ status, json: async () => body, text: async () => JSON.stringify(body) });
}

test('MailpitClient waits for and parses a verification code', async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    if (calls === 1) return jsonResponse({ messages: [] });
    if (String(url).includes('/messages?')) {
      return jsonResponse({ messages: [{ ID: 'm1' }] });
    }
    return jsonResponse({ Text: 'Your verification code is: 482913' });
  };
  const code = await new MailpitClient('http://mailpit.test/api/v1', fetchImpl).waitForCode(
    'vu00000@example.test',
    1000,
    1,
  );
  assert.equal(code, '482913');
  assert.ok(calls >= 3);
});

test('seedUsers registers, verifies, opens chats and registers devices', async () => {
  const seen = [];
  const virtualIps = [];
  const fetchImpl = async (url, init = {}) => {
    seen.push(String(url));
    if (String(url).startsWith('http://api.test')) {
      virtualIps.push(new Headers(init.headers).get('x-forwarded-for'));
    }
    if (String(url).endsWith('/api/auth/register')) {
      const body = JSON.parse(init.body);
      return jsonResponse(
        {
          success: true,
          data: { user: { id: `user-${body.email.split('@')[0]}` }, tokens: { accessToken: 'a', refreshToken: 'r' } },
        },
        201,
      );
    }
    if (String(url).includes('/messages?')) return jsonResponse({ messages: [{ ID: 'm1' }] });
    if (String(url).includes('/message/m1')) {
      return jsonResponse({ Text: 'Your verification code is: 123456' });
    }
    if (String(url).endsWith('/api/auth/email/verify')) return jsonResponse({}, 204);
    if (String(url).endsWith('/api/chats')) {
      return jsonResponse({ success: true, data: { id: 'chat-1' } }, 201);
    }
    if (String(url).endsWith('/api/e2ee/devices')) {
      return jsonResponse({ success: true, data: { deviceId: 'device-1' } }, 201);
    }
    return jsonResponse({ success: true, data: {} });
  };
  const users = await seedUsers({
    apiBase: 'http://api.test',
    mailpitBase: 'http://mailpit.test/api/v1',
    count: 2,
    password: 'LoadTestPassword123!',
    fetchImpl,
  });
  assert.equal(users.length, 2);
  assert.equal(users[0].id, 'user-vu00000');
  assert.equal(users[0].chatId, 'chat-1');
  assert.equal(users[0].deviceId, 'device-1');
  assert.equal(users[0].peerId, 'user-vu00001');
  assert.equal(users[0].peerEmail, 'vu00001@example.test');
  assert.equal(users[0].peerDeviceId, 'device-1');
  assert.equal(users[0].tokens, undefined);
  assert.equal(users[0].peerAccessToken, undefined);
  assert.ok(virtualIps.every((ip) => ip?.startsWith('10.91.')));
  assert.ok(seen.some((url) => url.endsWith('/api/auth/email/verify')));
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend/load-tests && node --test setup/seed.test.mjs`
Expected: FAIL with `Cannot find module './mailpit.mjs'`.

- [ ] **Step 3: Write the Mailpit client**

```js
// backend/load-tests/setup/mailpit.mjs
import { parseVerificationCode } from '../lib/helpers.js';

export class MailpitClient {
  constructor(baseUrl, fetchImpl = globalThis.fetch) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.fetchImpl = fetchImpl;
  }

  async waitForCode(email, timeoutMs = 10000, intervalMs = 250) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const list = await this.get(`/messages?search=${encodeURIComponent(email)}&limit=10`);
      const messages = Array.isArray(list) ? list : (list.messages ?? []);
      for (const message of messages) {
        const id = message.ID ?? message.id;
        const detail = await this.get(`/message/${encodeURIComponent(id)}`);
        const code = parseVerificationCode(detail.Text ?? detail.text ?? '');
        if (code) return code;
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    throw new Error(`No verification code arrived for ${email}`);
  }

  async get(path) {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`);
    if (!response.ok && response.status !== undefined && response.status >= 400) {
      throw new Error(`Mailpit request failed: ${path}`);
    }
    return response.json();
  }
}
```

- [ ] **Step 4: Write the seed script**:

```js
// backend/load-tests/setup/seed.mjs
import { writeFileSync } from 'node:fs';
import { profileUsername, virtualIp } from '../lib/helpers.js';
import { MailpitClient } from './mailpit.mjs';

async function api(fetchImpl, base, path, body, vuId, token, runId) {
  const response = await fetchImpl(`${base}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': virtualIp(vuId, runId),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status >= 400) {
    throw new Error(`Seed request failed: ${path} (${response.status})`);
  }
  if (response.status === 204) return null;
  const payload = await response.json();
  return payload.data ?? payload;
}

export async function seedUsers(options) {
  const {
    apiBase,
    mailpitBase,
    count,
    password,
    runId = 90,
    fetchImpl = globalThis.fetch,
    outFile = null,
  } = options;
  const mailpit = new MailpitClient(mailpitBase, fetchImpl);
  const users = [];

  for (let vuId = 0; vuId < count; vuId += 1) {
    const email = `${profileUsername(vuId)}@example.test`;
    const displayName = `Load User ${vuId}`;
    const registered = await api(
      fetchImpl,
      apiBase,
      '/api/auth/register',
      { email, displayName, password, deviceName: 'k6-seed' },
      vuId,
      undefined,
      runId,
    );
    const tokens = registered.tokens;
    const code = await mailpit.waitForCode(email);
    await api(
      fetchImpl,
      apiBase,
      '/api/auth/email/verify',
      { code },
      vuId,
      tokens.accessToken,
      runId,
    );
    users.push({
      vuId,
      id: registered.user.id,
      email,
      peerEmail: null,
      password,
      tokens,
      peerId: null,
      chatId: null,
      deviceId: null,
      peerDeviceId: null,
    });
  }

  for (const user of users) {
    const device = await api(
      fetchImpl,
      apiBase,
      '/api/e2ee/devices',
      {
        signingPublicKey: 'A'.repeat(43),
        identityPublicKey: 'B'.repeat(43),
        identitySignature: 'C'.repeat(86),
        signedPrekey: { id: 1, publicKey: 'D'.repeat(43), signature: 'E'.repeat(86) },
        oneTimePrekeys: [{ id: 1, publicKey: 'F'.repeat(43) }],
      },
      user.vuId,
      user.tokens.accessToken,
      runId,
    );
    user.deviceId = device.deviceId;
  }

  for (const user of users) {
    const peer = users[(user.vuId + 1) % users.length];
    const chat = await api(
      fetchImpl,
      apiBase,
      '/api/chats',
      { participantId: peer.id },
      user.vuId,
      user.tokens.accessToken,
      runId,
    );
    user.peerId = peer.id;
    user.peerEmail = peer.email;
    user.peerDeviceId = peer.deviceId;
    user.chatId = chat.id;
  }

  const persisted = users.map(({ tokens, ...user }) => user);
  if (outFile) writeFileSync(outFile, `${JSON.stringify(persisted, null, 2)}\n`);
  return persisted;
}

const isMain = process.argv[1]?.endsWith('seed.mjs');
if (isMain) {
  const value = (name, fallback) => {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? fallback : process.argv[index + 1];
  };
  seedUsers({
    apiBase: value('api', 'http://localhost:4100'),
    mailpitBase: value('mailpit', 'http://localhost:8026/api/v1'),
    count: Number(value('count', process.env.MAX_VUS ?? '500')),
    password: value('password', 'LoadTestPassword123!'),
    runId: Number(value('run-id', '90')),
    outFile: value('out', 'results/users.json'),
  }).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd backend/load-tests && node --test setup/seed.test.mjs`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add backend/load-tests/setup/mailpit.mjs backend/load-tests/setup/seed.mjs backend/load-tests/setup/seed.test.mjs
git commit -m "test(load): seed verified users through API and Mailpit"
```

---

### Task 4: k6 workflows, virtual IPs, and normalized summaries

**Files:**
- Create: `backend/load-tests/k6/common.js`
- Create: `backend/load-tests/k6/workflows/auth.js`
- Create: `backend/load-tests/k6/workflows/profile.js`
- Create: `backend/load-tests/k6/workflows/messages.js`
- Create: `backend/load-tests/k6/workflows/chats.js`
- Create: `backend/load-tests/k6/workflows/stories.js`
- Create: `backend/load-tests/k6/workflows/media.js`
- Create: `backend/load-tests/k6/workflows/e2ee.js`
- Create: `backend/load-tests/k6/workflows/notifications.js`
- Create: `backend/load-tests/k6/steady.js`
- Create: `backend/load-tests/k6/discovery.js`

**Interfaces:**
- Consumes: `results/users.json` from Task 3; `virtualIp` and `profileUsername` from `lib/helpers.js`.
- Produces: `api(ctx, method, path, options): unknown | null`, `createVuContext()`, `ensureAuthenticated(ctx)`, `createSummaryHandler(prefix)`, `handleSummary` in each entry script; workflow modules export `run(ctx): void`.
- `ctx`: `{ vuId, user, nextRefreshAt }`; `user` is the mutable `SeedUser` plus `tokens` and `peerAccessToken` obtained by `ensureAuthenticated()` at the start of each k6 process.
- `RUN_ID` env selects the virtual-IP salt; `DURATION` env defaults to `5m`; `SMOKE=1` runs all workflows once.

- [ ] **Step 1: Write the k6 common module**

```js
// backend/load-tests/k6/common.js
import http from 'k6/http';
import { check } from 'k6';
import { virtualIp } from '../lib/helpers.js';

const BASE_URL = __ENV.API_BASE_URL ?? 'http://localhost:4100';
const TRIAL = Number(__ENV.RUN_ID ?? '0');
const users = JSON.parse(open('../results/users.json'));

export function createVuContext() {
  const vuId = (__VU - 1) % users.length;
  // Seed tokens expire before later stages; a fresh k6 process logs in again.
  return {
    vuId,
    user: { ...users[vuId], tokens: null, peerAccessToken: null },
    nextRefreshAt: 0,
  };
}

export function ensureAuthenticated(ctx) {
  const login = (email, tag) =>
    api(ctx, 'POST', '/api/auth/login', {
      tag,
      auth: false,
      body: { email, password: ctx.user.password, deviceName: 'k6-load' },
      expected: [200],
    });

  if (!ctx.user.tokens?.accessToken) {
    const result = login(ctx.user.email, 'auth-login');
    if (result?.tokens) ctx.user.tokens = result.tokens;
  }
  if (!ctx.user.peerAccessToken) {
    const result = login(ctx.user.peerEmail, 'auth-peer-login');
    if (result?.tokens?.accessToken) ctx.user.peerAccessToken = result.tokens.accessToken;
  }
}

export function api(ctx, method, path, options = {}) {
  const { body, tag = 'misc', expected = [200, 201, 202], headers = {}, auth = true } = options;
  const url = path.startsWith('http') ? path : `${BASE_URL}${path}`;
  const params = {
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': virtualIp(ctx.vuId, TRIAL),
      ...(auth && ctx.user.tokens?.accessToken
        ? { Authorization: `Bearer ${ctx.user.tokens.accessToken}` }
        : {}),
      ...headers,
    },
    tags: { workflow: tag },
    timeout: '10s',
  };
  const response = http.request(
    method,
    url,
    body === undefined ? null : JSON.stringify(body),
    params,
  );
  check(response, {
    [`${tag} status`]: (r) => expected.includes(r.status),
    [`${tag} envelope`]: (r) => {
      if (r.status === 204) return true;
      try {
        return JSON.parse(r.body ?? '{}').success === true;
      } catch {
        return false;
      }
    },
  });
  if (response.status === 204 || response.status >= 400) return null;
  try {
    return JSON.parse(response.body).data ?? null;
  } catch {
    return null;
  }
}

export function createSummaryHandler(prefix) {
  return (data) => {
    const summary = {
      vus: Number(__ENV.TARGET_VUS ?? '0'),
      duration: __ENV.DURATION ?? '5m',
      requestCount: data.metrics.http_reqs?.values?.count ?? 0,
      errorRate: data.metrics.http_req_failed?.values?.rate ?? 0,
      checkRate: data.metrics.checks?.values?.rate ?? 1,
      p95: data.metrics.http_req_duration?.values?.['p(95)'] ?? 0,
      p99: data.metrics.http_req_duration?.values?.['p(99)'] ?? 0,
    };
    const file = `results/${prefix}.summary.json`;
    return {
      [file]: `${JSON.stringify(summary, null, 2)}\n`,
      stdout: `${JSON.stringify(summary)}\n`,
    };
  };
}

export function scenario(vus, duration) {
  return {
    executor: 'constant-vus',
    vus,
    duration,
    gracefulStop: '1s',
  };
}
```

- [ ] **Step 2: Write the workflow modules**

```js
// backend/load-tests/k6/workflows/auth.js
import { api } from '../common.js';

export function run(ctx) {
  const me = api(ctx, 'GET', '/api/auth/me', { tag: 'auth' });
  if (me?.id) ctx.user.id = me.id;
  api(ctx, 'GET', '/api/auth/sessions', { tag: 'auth' });
  if (ctx.user.tokens?.refreshToken && Date.now() >= ctx.nextRefreshAt) {
    const result = api(ctx, 'POST', '/api/auth/token/refresh', {
      tag: 'auth',
      body: { refreshToken: ctx.user.tokens.refreshToken },
    });
    if (result?.tokens) ctx.user.tokens = result.tokens;
    ctx.nextRefreshAt = Date.now() + 60_000;
  }
}
```

```js
// backend/load-tests/k6/workflows/profile.js
import { api } from '../common.js';

export function run(ctx) {
  api(ctx, 'PATCH', '/api/auth/me', {
    tag: 'profile',
    body: { displayName: `Load ${ctx.vuId}` },
  });
  api(ctx, 'GET', '/api/auth/me/privacy', { tag: 'profile' });
  api(ctx, 'PATCH', '/api/auth/me/privacy', {
    tag: 'profile',
    body: { readReceiptsEnabled: ctx.vuId % 2 === 0 },
    expected: [200],
  });
  api(ctx, 'GET', '/api/auth/me/blocks', { tag: 'profile' });
  api(ctx, 'POST', '/api/auth/me/blocks', {
    tag: 'profile',
    body: { userId: ctx.user.peerId },
    expected: [204],
  });
  api(ctx, 'DELETE', `/api/auth/me/blocks/${ctx.user.peerId}`, {
    tag: 'profile',
    expected: [204],
  });
}
```

```js
// backend/load-tests/k6/workflows/messages.js
import { api } from '../common.js';

const KINDS = [
  'send',
  'search',
  'edit',
  'draft',
  'read',
  'pin',
  'forward',
  'mentions',
  'mute',
  'selfDestruct',
];

export function run(ctx) {
  const base = `/api/chats/${ctx.user.chatId}`;
  api(ctx, 'GET', `${base}/messages?limit=20`, { tag: 'messages' });
  const kind = KINDS[Math.floor(Math.random() * KINDS.length)];

  if (kind === 'send') {
    const message = api(ctx, 'POST', `${base}/messages`, {
      tag: 'messages',
      body: { body: `hello from ${ctx.vuId} ${Date.now()}` },
      expected: [201],
    });
    if (message?.id) ctx.user.lastMessageId = message.id;
    return;
  }
  if (kind === 'search') {
    api(ctx, 'GET', `${base}/messages/search?q=hello&limit=10`, { tag: 'messages' });
    return;
  }
  if (kind === 'edit' && ctx.user.lastMessageId) {
    api(ctx, 'PATCH', `${base}/messages/${ctx.user.lastMessageId}`, {
      tag: 'messages',
      body: { body: `edited from ${ctx.vuId} ${Date.now()}` },
    });
    return;
  }
  if (kind === 'draft') {
    api(ctx, 'PUT', `${base}/draft`, { tag: 'messages', body: { body: `draft ${Date.now()}` } });
    api(ctx, 'GET', `${base}/draft`, { tag: 'messages' });
    api(ctx, 'DELETE', `${base}/draft`, { tag: 'messages', expected: [204] });
    return;
  }
  if (kind === 'read') {
    api(ctx, 'POST', `${base}/read`, { tag: 'messages', body: {} });
    return;
  }
  if (kind === 'pin' && ctx.user.lastMessageId) {
    const pin = api(ctx, 'POST', `${base}/messages/${ctx.user.lastMessageId}/pin`, {
      tag: 'messages',
      body: { durationSeconds: 60 },
      expected: [201, 200],
    });
    if (pin) {
      api(ctx, 'GET', `${base}/pins`, { tag: 'messages' });
      api(ctx, 'DELETE', `${base}/messages/${ctx.user.lastMessageId}/pin`, {
        tag: 'messages',
        expected: [204],
      });
    }
    return;
  }
  if (kind === 'forward' && ctx.user.lastMessageId) {
    api(ctx, 'POST', `${base}/messages/${ctx.user.lastMessageId}/forward`, {
      tag: 'messages',
      body: { targetChatId: ctx.user.chatId },
      expected: [201],
    });
    return;
  }
  if (kind === 'mentions') {
    api(ctx, 'GET', '/api/chats/mentions?limit=20', { tag: 'messages' });
    return;
  }
  if (kind === 'mute') {
    api(ctx, 'PATCH', `${base}/mute`, { tag: 'messages', body: { preset: '8h' } });
    api(ctx, 'PATCH', `${base}/mute`, { tag: 'messages', body: { preset: null } });
    return;
  }
  if (kind === 'selfDestruct') {
    api(ctx, 'PATCH', `${base}/self-destruct`, {
      tag: 'messages',
      body: { preset: '24h' },
    });
    api(ctx, 'PATCH', `${base}/self-destruct`, {
      tag: 'messages',
      body: { preset: null },
    });
  }
}
```

```js
// backend/load-tests/k6/workflows/chats.js
import { api } from '../common.js';

const asPeer = (ctx) => ({
  headers: { Authorization: `Bearer ${ctx.user.peerAccessToken}` },
});

function groupFlow(ctx) {
  const group = api(ctx, 'POST', '/api/chats/group', {
    tag: 'chats',
    body: { title: `Load group ${ctx.vuId} ${Date.now()}` },
    expected: [201],
  });
  if (!group?.id) return;
  const invite = api(ctx, 'POST', `/api/chats/${group.id}/invite`, {
    tag: 'chats',
    expected: [200, 201],
  });
  if (invite?.token) {
    api(ctx, 'POST', `/api/chats/invite/${invite.token}/join`, {
      ...asPeer(ctx),
      tag: 'chats',
      expected: [200],
    });
  }
  api(ctx, 'GET', `/api/chats/${group.id}/members`, { tag: 'chats' });
  api(ctx, 'GET', `/api/chats/${group.id}/members/search?q=load`, { tag: 'chats' });
  api(ctx, 'PATCH', `/api/chats/${group.id}/visibility`, {
    tag: 'chats',
    body: { visibility: 'private' },
  });
  api(ctx, 'POST', `/api/chats/${group.id}/members/${ctx.user.peerId}/admin`, {
    tag: 'chats',
    body: {},
  });
  api(ctx, 'DELETE', `/api/chats/${group.id}/members/${ctx.user.peerId}/admin`, {
    tag: 'chats',
    expected: [200],
  });
  api(ctx, 'DELETE', `/api/chats/${group.id}/members/${ctx.user.peerId}`, {
    tag: 'chats',
    expected: [204],
  });
  api(ctx, 'DELETE', `/api/chats/${group.id}`, { tag: 'chats', expected: [204] });
}

function channelFlow(ctx) {
  const channel = api(ctx, 'POST', '/api/chats/channel', {
    tag: 'chats',
    body: { title: `Load channel ${ctx.vuId} ${Date.now()}` },
    expected: [201],
  });
  if (!channel?.id) return;
  api(ctx, 'POST', `/api/chats/${channel.id}/subscribe`, {
    ...asPeer(ctx),
    tag: 'chats',
    expected: [200, 201],
  });
  const invite = api(ctx, 'POST', `/api/chats/${channel.id}/invite`, {
    tag: 'chats',
    expected: [200, 201],
  });
  if (invite?.token) {
    api(ctx, 'POST', `/api/chats/invite/${invite.token}/join`, {
      ...asPeer(ctx),
      tag: 'chats',
      expected: [200],
    });
  }
  api(ctx, 'GET', `/api/chats/${channel.id}/members`, { tag: 'chats' });
  api(ctx, 'POST', `/api/chats/${channel.id}/members/${ctx.user.peerId}/admin`, {
    tag: 'chats',
    body: {},
  });
  api(ctx, 'DELETE', `/api/chats/${channel.id}`, { tag: 'chats', expected: [204] });
}

export function run(ctx) {
  const chats = api(ctx, 'GET', '/api/chats', { tag: 'chats' });
  if (Array.isArray(chats) && chats.length > 0) ctx.user.chatId = chats[0].id;
  if (Math.random() > 0.05) return;
  if (ctx.vuId % 2 === 0) groupFlow(ctx);
  else channelFlow(ctx);
}
```

```js
// backend/load-tests/k6/workflows/stories.js
import { api } from '../common.js';

export function run(ctx) {
  const story = api(ctx, 'POST', '/api/stories', {
    tag: 'stories',
    body: { caption: `Story ${ctx.vuId} ${Date.now()}` },
    expected: [201],
  });
  api(ctx, 'GET', '/api/stories', { tag: 'stories' });
  api(ctx, 'GET', `/api/stories/users/${ctx.user.peerId}`, { tag: 'stories' });
  if (story?.id) {
    api(ctx, 'DELETE', `/api/stories/${story.id}`, { tag: 'stories', expected: [204] });
  }
}
```

```js
// backend/load-tests/k6/workflows/media.js
import { check } from 'k6';
import { http } from 'k6';

import { api } from '../common.js';

export function run(ctx) {
  const payload = 'loadtest-payload';
  const ticket = api(ctx, 'POST', '/api/media/uploads', {
    tag: 'media',
    body: { contentType: 'image/png', sizeBytes: payload.length },
    expected: [201],
  });
  if (!ticket?.mediaId) return;

  const uploaded = http.put(ticket.uploadUrl, payload, {
    headers: {
      'Content-Type': ticket.headers['Content-Type'],
      'Content-Length': ticket.headers['Content-Length'],
    },
    tags: { workflow: 'media-s3' },
    timeout: '10s',
  });
  check(uploaded, { 'media-s3 upload status': (r) => r.status < 400 });
  if (uploaded.status >= 400) return;

  const finalized = api(ctx, 'POST', `/api/media/${ticket.mediaId}/finalize`, {
    tag: 'media',
    body: {},
  });
  if (!finalized?.downloadUrl) return;
  api(ctx, 'GET', `/api/media/${ticket.mediaId}`, { tag: 'media' });
  api(ctx, 'DELETE', `/api/media/${ticket.mediaId}`, { tag: 'media', expected: [204] });
}
```

```js
// backend/load-tests/k6/workflows/e2ee.js
import { api } from '../common.js';

const KEY43 = 'A'.repeat(43);

export function run(ctx) {
  api(ctx, 'GET', '/api/e2ee/devices', { tag: 'e2ee' });
  api(ctx, 'GET', `/api/e2ee/users/${ctx.user.peerId}/devices`, { tag: 'e2ee' });
  api(ctx, 'GET', `/api/e2ee/users/${ctx.user.peerId}/devices/${ctx.user.peerDeviceId}/bundle`, {
    tag: 'e2ee',
    expected: [200],
  });
  api(ctx, 'POST', '/api/e2ee/devices/prekeys', {
    tag: 'e2ee',
    body: { oneTimePrekeys: [{ id: (Date.now() % 99_999) + 1, publicKey: KEY43 }] },
    expected: [204],
  });
}
```

```js
// backend/load-tests/k6/workflows/notifications.js
import { api } from '../common.js';

export function run(ctx) {
  api(ctx, 'GET', '/api/notifications/targets', { tag: 'notifications' });
  const target = api(ctx, 'POST', '/api/notifications/targets', {
    tag: 'notifications',
    body: {
      platform: 'custom',
      handle: `handle-${ctx.vuId}-${Date.now()}`,
      label: `k6 ${ctx.vuId}`,
    },
    expected: [201],
  });
  if (target?.id) {
    api(ctx, 'DELETE', `/api/notifications/targets/${target.id}`, {
      tag: 'notifications',
      expected: [204],
    });
  }
}
```

- [ ] **Step 3: Write the steady entry script with explicit weights**

```js
// backend/load-tests/k6/steady.js
import { sleep } from 'k6';

import { createSummaryHandler, createVuContext, ensureAuthenticated, scenario } from './common.js';
import { run as auth } from './workflows/auth.js';
import { run as chats } from './workflows/chats.js';
import { run as e2ee } from './workflows/e2ee.js';
import { run as media } from './workflows/media.js';
import { run as messages } from './workflows/messages.js';
import { run as notifications } from './workflows/notifications.js';
import { run as profile } from './workflows/profile.js';
import { run as stories } from './workflows/stories.js';

const ctx = createVuContext();
const duration = __ENV.DURATION ?? '5m';
const vus = Number(__ENV.TARGET_VUS ?? '10');
const prefix = __ENV.PREFIX ?? 'steady';

export const options = {
  scenarios: { main: scenario(vus, duration) },
  thresholds: {
    http_req_failed: ['rate<0.001'],
    checks: ['rate==1'],
    http_req_duration: ['p(95)<1000', 'p(99)<2000'],
  },
};

const weighted = [
  [0.35, messages],
  [0.15, chats],
  [0.08, profile],
  [0.08, stories],
  [0.08, e2ee],
  [0.06, notifications],
  [0.05, media],
  [0.15, auth],
];

export default function () {
  ensureAuthenticated(ctx);
  if (__ENV.SMOKE === '1') {
    for (const [, workflow] of weighted) workflow(ctx);
    sleep(0.2);
    return;
  }
  const pick = Math.random();
  let cumulative = 0;
  for (const [weight, workflow] of weighted) {
    cumulative += weight;
    if (pick < cumulative) {
      workflow(ctx);
      break;
    }
  }
  sleep(1);
}

export const handleSummary = createSummaryHandler(prefix);
```

- [ ] **Step 4: Write the discovery entry script**

```js
// backend/load-tests/k6/discovery.js
export { handleSummary, options, default } from './steady.js';
```

- [ ] **Step 5: Verify the scripts parse as JavaScript**

Run: `cd backend/load-tests && for f in lib/helpers.js setup/mailpit.mjs setup/seed.mjs scripts/report.mjs scripts/orchestrate.mjs; do node --check "$f"; done`
Expected: exit 0. k6-only files are checked by the smoke run in Task 7 because they import `k6` built-ins.

- [ ] **Step 6: Commit**

```bash
git add backend/load-tests/k6
git commit -m "test(load): add weighted k6 workflows and capacity scripts"
```

---

### Task 5: Report parser and gate evaluation

**Files:**
- Create: `backend/load-tests/scripts/report.mjs`
- Create: `backend/load-tests/scripts/report.test.mjs`

**Interfaces:**
- Consumes: `evaluateGates`, `windowFailureRates` from `lib/helpers.js`; normalized `results/<prefix>.summary.json`; stream files `results/<prefix>.stream.json`; sampled stats files `results/<prefix>.stats.jsonl`.
- Produces: `parseStream(filePath)`, `parseStats(filePath)`, `loadTrial(resultsDir, prefix, vus)`, `selectStableMaximum(trials)`, `writeReport({ trials, outFile }): string`.
- `trials` shape: `{ prefix, vus, summary, windows, stats, verdict }`; `stats` is `{ peakCpuPct, peakMemBytes, peakHostLoad }`.
- The verdict is the highest VU level whose two confirmation trials are consecutively passing; any single passing trial is not sufficient.

- [ ] **Step 1: Write the failing report tests**

```js
// backend/load-tests/scripts/report.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { parseStats, parseStream, writeReport } from './report.mjs';

function trial(prefix, vus, pass, reasons = []) {
  return {
    prefix,
    vus,
    summary: {
      vus,
      duration: '5m',
      requestCount: 10000,
      errorRate: 0,
      checkRate: 1,
      p95: 200,
      p99: 400,
    },
    windows: [{ start: 0, failures: 0, total: 100, rate: 0 }],
    stats: { peakCpuPct: 61.2, peakMemBytes: 1048576, peakHostLoad: 2.3 },
    verdict: { pass, reasons },
  };
}

test('parseStream extracts http_req_failed points from k6 JSON lines', () => {
  const dir = mkdtempSync(join(tmpdir(), 'k6-report-'));
  const file = join(dir, 'stream.json');
  writeFileSync(
    file,
    [
      `${JSON.stringify({ type: 'Metric', metric: 'http_req_failed' })}\n`,
      `${JSON.stringify({ type: 'Point', metric: 'http_req_failed', data: { time: 1000, value: 1 } })}\n`,
      `${JSON.stringify({ type: 'Point', metric: 'http_req_duration', data: { time: 1000, value: 12 } })}\n`,
    ].join(''),
  );
  assert.deepEqual(parseStream(file).points, [{ time: 1000, value: 1 }]);
});

test('parseStats returns peak CPU, memory and host load, tolerating missing files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'k6-report-'));
  const file = join(dir, 'stats.jsonl');
  writeFileSync(
    file,
    [
      `${JSON.stringify({ time: 1, cpu: 42.5, mem: 100, hostLoad: 1.1 })}\n`,
      `${JSON.stringify({ time: 2, cpu: 61.2, mem: 90, hostLoad: 2.3 })}\n`,
    ].join(''),
  );
  assert.deepEqual(parseStats(file), {
    peakCpuPct: 61.2,
    peakMemBytes: 100,
    peakHostLoad: 2.3,
  });
  assert.deepEqual(parseStats(join(dir, 'missing.jsonl')), {
    peakCpuPct: 0,
    peakMemBytes: 0,
    peakHostLoad: 0,
  });
});

test('writeReport renders gates, stable ceiling, lowest failure and exclusions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'k6-report-'));
  const outFile = join(dir, 'report.md');
  const markdown = writeReport({
    outFile,
    trials: [
      trial('confirm-20', 100, true),
      trial('confirm-21', 100, true),
      trial('confirm-22', 125, false, ['p99']),
    ],
  });
  assert.match(markdown, /Maximum stable concurrency: 100 VUs/);
  assert.match(markdown, /Lowest failing level: 125 VUs/);
  assert.match(markdown, /5m/);
  assert.match(markdown, /Checks/);
  assert.match(markdown, /100\.00%/);
  assert.match(markdown, /Peak API CPU/);
  assert.match(markdown, /host load/i);
  assert.match(markdown, /OAuth, MFA, password reset, virus scanning/);
  assert.equal(readFileSync(outFile, 'utf8'), markdown);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend/load-tests && node --test scripts/report.test.mjs`
Expected: FAIL with `Cannot find module './report.mjs'`.

- [ ] **Step 3: Write the report script**

```js
// backend/load-tests/scripts/report.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluateGates, windowFailureRates } from '../lib/helpers.js';

const EMPTY_STATS = { peakCpuPct: 0, peakMemBytes: 0, peakHostLoad: 0 };

export function parseStream(filePath) {
  const points = [];
  let text = '';
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    return { points };
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      if (entry.type === 'Point' && entry.metric === 'http_req_failed') {
        points.push({ time: Number(entry.data?.time), value: Number(entry.data?.value) });
      }
    } catch {
      // k6 stream files can contain partial lines when a run is interrupted.
    }
  }
  return { points };
}

export function parseStats(filePath) {
  const stats = { ...EMPTY_STATS };
  let text = '';
  try {
    text = readFileSync(filePath, 'utf8');
  } catch {
    return stats;
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      stats.peakCpuPct = Math.max(stats.peakCpuPct, Number(entry.cpu) || 0);
      stats.peakMemBytes = Math.max(stats.peakMemBytes, Number(entry.mem) || 0);
      stats.peakHostLoad = Math.max(stats.peakHostLoad, Number(entry.hostLoad) || 0);
    } catch {
      // Ignore partial samples; the next one will be complete.
    }
  }
  return stats;
}

export function loadTrial(resultsDir, prefix, vus) {
  const summary = JSON.parse(readFileSync(join(resultsDir, `${prefix}.summary.json`), 'utf8'));
  const { points } = parseStream(join(resultsDir, `${prefix}.stream.json`));
  const windows = windowFailureRates(points);
  const stats = parseStats(join(resultsDir, `${prefix}.stats.jsonl`));
  return {
    prefix,
    vus: Number(summary.vus ?? vus),
    summary,
    windows,
    stats,
    verdict: evaluateGates({ summary, windows }),
  };
}

export function selectStableMaximum(trials) {
  let stable = 0;
  for (let index = 1; index < trials.length; index += 1) {
    const previous = trials[index - 1];
    const current = trials[index];
    if (previous.vus === current.vus && previous.verdict.pass && current.verdict.pass) {
      stable = Math.max(stable, current.vus);
    }
  }
  return stable;
}

function worstWindowRate(trial) {
  return trial.windows.reduce((max, window) => Math.max(max, window.rate), 0);
}

function mib(bytes) {
  return `${(Number(bytes) / 1048576).toFixed(1)} MiB`;
}

export function writeReport({ trials, outFile }) {
  const lines = [
    '# k6 load test report',
    '',
    'Verdict gates: 5-minute measured window, error rate < 0.1%, checks = 1.0,',
    'p95 < 1000 ms, p99 < 2000 ms, and no 30-second window above 0.1% errors.',
    '',
    '| Trial | VUs | Duration | Checks | Requests | Error rate | p95 (ms) | p99 (ms) | Worst 30s | Peak API CPU | Peak API memory | Host load | Result |',
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const trial of trials) {
    const summary = trial.summary;
    const result = trial.verdict.pass
      ? 'PASS'
      : `FAIL (${trial.verdict.reasons.join(', ')})`;
    lines.push(
      `| ${trial.prefix} | ${trial.vus} | ${summary.duration ?? 'unknown'} | ` +
        `${((summary.checkRate ?? 1) * 100).toFixed(2)}% | ${summary.requestCount ?? 0} | ` +
        `${((summary.errorRate ?? 0) * 100).toFixed(4)}% | ${(summary.p95 ?? 0).toFixed(0)} | ` +
        `${(summary.p99 ?? 0).toFixed(0)} | ${(worstWindowRate(trial) * 100).toFixed(4)}% | ` +
        `${trial.stats.peakCpuPct.toFixed(1)}% | ${mib(trial.stats.peakMemBytes)} | ` +
        `${trial.stats.peakHostLoad.toFixed(2)} | ${result} |`,
    );
  }

  const stable = selectStableMaximum(trials);
  const failures = trials.filter((trial) => !trial.verdict.pass);
  const lowestFailing = failures.length > 0 ? Math.min(...failures.map((trial) => trial.vus)) : null;
  const blockers = failures.length > 0
    ? failures.map((trial) => `${trial.vus} VUs (${trial.verdict.reasons.join(', ')})`).join('; ')
    : 'none observed';
  const peakCpu = trials.reduce((max, trial) => Math.max(max, trial.stats.peakCpuPct), 0);
  const peakMem = trials.reduce((max, trial) => Math.max(max, trial.stats.peakMemBytes), 0);
  const peakLoad = trials.reduce((max, trial) => Math.max(max, trial.stats.peakHostLoad), 0);

  lines.push(
    '',
    `**Maximum stable concurrency: ${stable} VUs.** This is the highest level with two ` +
      'consecutive passing 5-minute trials.',
    '',
    `Lowest failing level: ${lowestFailing === null ? 'none observed' : `${lowestFailing} VUs`}.`,
    '',
    `Blockers: ${blockers}.`,
    '',
    `Peak API CPU: ${peakCpu.toFixed(1)}% of the 1.00-vCPU container cap.`,
    `Peak API memory: ${mib(peakMem)} of the 1536 MB container cap.`,
    `Peak host load average: ${peakLoad.toFixed(2)}. Host contention can suppress the ceiling;`,
    'k6 and the Docker daemon share the host with the capped containers.',
    '',
    'Excluded from the measured workload: OAuth, MFA, password reset, virus scanning,',
    'and registration under load. The reported ceiling covers the whole capped stack.',
  );

  const markdown = `${lines.join('\n')}\n`;
  writeFileSync(outFile, markdown);
  return markdown;
}

const isMain = process.argv[1]?.endsWith('report.mjs');
if (isMain) {
  const { readdirSync } = await import('node:fs');
  const index = process.argv.indexOf('--out');
  const outFile = index === -1 ? 'results/report.md' : process.argv[index + 1];
  const resultsIndex = process.argv.indexOf('--results');
  const resultsDir = resultsIndex === -1 ? 'results' : process.argv[resultsIndex + 1];
  const prefixes = readdirSync(resultsDir)
    .filter((file) => file.endsWith('.summary.json'))
    .map((file) => file.replace(/\.summary\.json$/, ''))
    .filter((prefix) => prefix.startsWith('confirm-'));
  const trials = prefixes.map((prefix) => loadTrial(resultsDir, prefix, 0));
  writeReport({ trials, outFile });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd backend/load-tests && node --test scripts/report.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add backend/load-tests/scripts/report.mjs backend/load-tests/scripts/report.test.mjs
git commit -m "test(load): add k6 gate evaluation and report writer"
```

---

### Task 6: Orchestrator with hard download preflight

**Files:**
- Create: `backend/load-tests/scripts/orchestrate.mjs`
- Create: `backend/load-tests/scripts/orchestrate.test.mjs`

**Interfaces:**
- Consumes: `loadTrial` from `scripts/report.mjs`; `writeReport` from Task 5; Compose services from Task 2.
- Produces: `preflight(...): Promise<string[]>`, `parseDockerStats(stdout, hostLoad)`, CLI `node scripts/orchestrate.mjs`.
- `preflight` checks k6, all six cached images, and all host ports; it returns human-readable problems and performs no downloads or installs.
- Every measured confirmation is preceded by its own 30-second warm-up with a distinct salt. At most 8 five-minute trials consume all 16 reserved salts in `20…35`.
- k6 exit code 99 (failed threshold) is accepted as a measured failing trial; other nonzero exits abort.

- [ ] **Step 1: Write the failing preflight tests**

```js
// backend/load-tests/scripts/orchestrate.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDockerStats, preflight } from './orchestrate.mjs';

test('preflight reports missing k6 and every uncached image without downloading', async () => {
  const problems = await preflight({
    commandExists: (command) => command !== 'k6',
    imageExists: (image) => image === 'node:24-bookworm-slim',
    portAvailable: () => true,
  });
  assert.ok(problems.some((line) => line.includes('k6 is not installed')));
  assert.ok(problems.some((line) => line.includes('docker pull axllent/mailpit:latest')));
  assert.ok(problems.some((line) => line.includes('docker pull amazon/aws-cli:2.32.0')));
});

test('preflight reports occupied ports', async () => {
  const problems = await preflight({
    commandExists: () => true,
    imageExists: () => true,
    portAvailable: (port) => port !== 4100,
  });
  assert.ok(problems.some((line) => line.includes('4100')));
});

test('preflight resolves async port checks and passes when everything is available', async () => {
  assert.deepEqual(
    await preflight({
      commandExists: () => true,
      imageExists: () => true,
      portAvailable: async () => true,
    }),
    [],
  );
});

test('parseDockerStats reads API CPU, memory and host load', () => {
  const stdout = [
    'telegram-loadtest-api-1\t12.50%\t100MiB / 1536MiB',
    'telegram-loadtest-postgres-1\t5.00%\t200MiB / 1024MiB',
  ].join('\n');
  assert.deepEqual(parseDockerStats(stdout, 2.3), {
    cpu: 12.5,
    mem: 104857600,
    hostLoad: 2.3,
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd backend/load-tests && node --test scripts/orchestrate.test.mjs`
Expected: FAIL with `Cannot find module './orchestrate.mjs'`.

- [ ] **Step 3: Write the orchestrator**

```js
// backend/load-tests/scripts/orchestrate.mjs
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTrial, writeReport } from './report.mjs';

const HERE = resolve(fileURLToPath(new URL('.', import.meta.url)));
const ROOT = resolve(HERE, '..', '..');
const LOAD = resolve(HERE, '..');
const RESULTS = join(LOAD, 'results');
const COMPOSE = ['compose', '-f', join(LOAD, 'docker-compose.yml')];
const PORTS = [4100, 5435, 6382, 9100, 9101, 1026, 8026];
const IMAGES = [
  'node:24-bookworm-slim',
  'postgres:18-alpine',
  'redis:8-alpine',
  'bitnamilegacy/minio:2025.7.23-debian-12-r5',
  'amazon/aws-cli:2.32.0',
  'axllent/mailpit:latest',
];
const STATS_INTERVAL_MS = 5000;

export async function preflight({ commandExists, imageExists, portAvailable }) {
  const problems = [];
  if (!commandExists('k6')) {
    problems.push('k6 is not installed; install it manually when the connection is uncapped.');
  }
  for (const image of IMAGES) {
    if (!imageExists(image)) {
      problems.push(`${image} is not cached; run: docker pull ${image} (manually, when uncapped).`);
    }
  }
  for (const port of PORTS) {
    if (!(await portAvailable(port))) problems.push(`host port ${port} is already in use.`);
  }
  return problems;
}

function parseBytes(text) {
  const match = /^([\d.]+)\s*(B|KiB|MiB|GiB)$/i.exec(String(text).trim());
  if (!match) return 0;
  const multipliers = { B: 1, KIB: 1024, MIB: 1024 ** 2, GIB: 1024 ** 3 };
  return Number(match[1]) * multipliers[match[2].toUpperCase()];
}

export function parseDockerStats(stdout, hostLoad) {
  const line = String(stdout)
    .split(/\r?\n/)
    .find((entry) => /(^|[-_])api([-_]|$)/.test(entry));
  if (!line) return null;
  const fields = line
    .split(/\t|\s{2,}/)
    .map((field) => field.trim())
    .filter(Boolean);
  const cpu = Number.parseFloat(fields[1] ?? '');
  const mem = parseBytes((fields[2] ?? '').split('/')[0]);
  if (!Number.isFinite(cpu)) return null;
  return { cpu, mem, hostLoad: Number(hostLoad) || 0 };
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? LOAD,
    env: options.env ?? process.env,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed`);
}

function docker(args) {
  run('docker', [...COMPOSE, ...args]);
}

function runAsync(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: LOAD, env: process.env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
}

function portAvailable(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

async function realPreflight() {
  return preflight({
    commandExists: (command) => spawnSync('which', [command]).status === 0,
    imageExists: (image) =>
      spawnSync('docker', ['image', 'inspect', image], { stdio: 'ignore' }).status === 0,
    portAvailable,
  });
}

async function sampleStats(file) {
  const result = spawnSync(
    'docker',
    ['stats', '--no-stream', '--format', '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}'],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) return;
  const sample = parseDockerStats(result.stdout, loadavg()[0]);
  if (sample) appendFileSync(file, `${JSON.stringify({ time: Date.now(), ...sample })}\n`);
}

function startStatsSampler(file) {
  writeFileSync(file, '');
  void sampleStats(file);
  const timer = setInterval(() => {
    void sampleStats(file);
  }, STATS_INTERVAL_MS);
  timer.unref();
  return timer;
}

async function k6Run(prefix, vus, duration, extra = {}) {
  const args = [
    'run',
    '--out',
    `json=${join(RESULTS, `${prefix}.stream.json`)}`,
    '--summary-export',
    join(RESULTS, `${prefix}.raw.json`),
    '--env',
    `PREFIX=${prefix}`,
    '--env',
    `TARGET_VUS=${vus}`,
    '--env',
    `DURATION=${duration}`,
    '--env',
    `RUN_ID=${extra.runId ?? 0}`,
  ];
  if (extra.smoke) args.push('--env', 'SMOKE=1');
  args.push('k6/discovery.js');

  const timer = startStatsSampler(join(RESULTS, `${prefix}.stats.jsonl`));
  try {
    const { code, signal } = await runAsync('k6', args);
    // k6 uses exit code 99 for failed thresholds; that is a measured failing trial.
    if (code !== 0 && code !== 99) {
      throw new Error(`k6 ${prefix} exited with ${code ?? signal}`);
    }
  } finally {
    clearInterval(timer);
  }
  return loadTrial(RESULTS, prefix, vus);
}

async function discover(maxVus) {
  const stages = [10, 50, 100];
  for (let next = 150; next <= maxVus; next += 50) stages.push(next);
  if (stages.length > 11) throw new Error('Discovery supports at most 11 reserved RUN_ID salts.');
  let lastPass = stages[0];
  for (const [index, vus] of stages.entries()) {
    const trial = await k6Run(`discovery-${index}`, vus, '2m', { runId: index });
    if (!trial.verdict.pass) return lastPass;
    lastPass = vus;
  }
  return lastPass;
}

async function confirm(estimate, maxTrials = 8) {
  let low = Math.max(1, Math.floor(estimate * 0.9));
  let high = Math.min(Number(process.env.MAX_VUS ?? 500), Math.ceil(estimate * 1.1));
  if (high <= low) high = low + 10;
  const trials = [];
  let runId = 20;
  const nextRunId = () => {
    if (runId > 35) throw new Error('Confirmation exhausted reserved RUN_ID salts 20..35.');
    const id = runId;
    runId += 1;
    return id;
  };
  const measuredRun = async (target) => {
    const warmupId = nextRunId();
    await k6Run(`warmup-${warmupId}`, target, '30s', { runId: warmupId });
    const confirmId = nextRunId();
    return k6Run(`confirm-${confirmId}`, target, '5m', { runId: confirmId });
  };

  while (trials.length < maxTrials) {
    const tolerance = Math.max(10, Math.floor(low * 0.05));
    if (trials.length > 0 && high - low <= tolerance) break;
    const target = Math.floor((low + high) / 2);
    const first = await measuredRun(target);
    trials.push(first);

    if (first.verdict.pass) {
      const second = await measuredRun(target);
      trials.push(second);
      if (second.verdict.pass) low = target;
      else high = target;
    } else {
      high = target;
    }
  }
  return trials;
}

const isMain = process.argv[1]?.endsWith('orchestrate.mjs');
if (isMain) {
  const main = async () => {
    mkdirSync(RESULTS, { recursive: true });
    const problems = await realPreflight();
    if (problems.length > 0) {
      for (const problem of problems) console.error(problem);
      process.exitCode = 1;
      return;
    }
    const maxVus = Number(process.env.MAX_VUS ?? '500');
    let stackStarted = false;
    const teardown = () => {
      if (stackStarted) docker(['down', '-v']);
    };
    process.once('SIGINT', () => {
      teardown();
      process.exit(1);
    });
    try {
      run('npm', ['run', 'build'], { cwd: ROOT });
      docker(['up', '-d', '--build', '--pull', 'never']);
      stackStarted = true;
      docker([
        'exec',
        '-T',
        'api',
        'node',
        '-e',
        "fetch('http://127.0.0.1:4100/health/live').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))",
      ]);
      run('npm', ['run', 'db:migrate'], {
        cwd: ROOT,
        env: {
          ...process.env,
          DATABASE_URL: 'postgres://app:app@localhost:5435/inversify',
        },
      });
      run('node', ['setup/seed.mjs', '--count', String(maxVus), '--out', join(RESULTS, 'users.json')]);
      const smoke = await k6Run('smoke', 5, '30s', { runId: 91, smoke: true });
      if (!smoke.verdict.pass) {
        throw new Error(`smoke failed: ${smoke.verdict.reasons.join(', ')}`);
      }
      const estimate = await discover(maxVus);
      const trials = await confirm(estimate);
      writeReport({ trials, outFile: join(RESULTS, 'report.md') });
    } finally {
      teardown();
    }
  };
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd backend/load-tests && node --test scripts/orchestrate.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Verify the module parses**

Run: `cd backend/load-tests && node --check scripts/orchestrate.mjs`
Expected: exit 0.

- [ ] **Step 6: Commit**

```bash
git add backend/load-tests/scripts/orchestrate.mjs backend/load-tests/scripts/orchestrate.test.mjs
git commit -m "test(load): add orchestrator with download-free preflight"
```

---

### Task 7: Full verification when prerequisites are available

**Files:**
- No new files. This task produces `backend/load-tests/results/smoke.summary.json`, `results/report.md`, and command output as evidence.

**Interfaces:**
- Consumes: all prior tasks.
- Produces: a verified capacity verdict or a blocked-status note.

- [ ] **Step 1: Confirm prerequisites manually**

Run: `cd backend/load-tests && k6 version && for image in node:24-bookworm-slim postgres:18-alpine redis:8-alpine bitnamilegacy/minio:2025.7.23-debian-12-r5 amazon/aws-cli:2.32.0 axllent/mailpit:latest; do docker image inspect "$image" --format '{{.Id}}'; done`
Expected: a k6 version string and one image ID per line. If any command fails, stop; do not download.

- [ ] **Step 2: Run the repository verification suite**

Run: `cd backend && npm run verify`
Expected: exit 0. No application files changed, so existing typecheck/lint/test gates must stay green.

- [ ] **Step 3: Run the full harness**

Run: `cd backend && node load-tests/scripts/orchestrate.mjs`
Expected: stack starts, smoke trial passes, discovery completes, confirmation trials write `load-tests/results/report.md`, and `docker compose -f load-tests/docker-compose.yml ps` shows no running services after teardown.

- [ ] **Step 4: Inspect evidence**

Run: `cd backend/load-tests && sed -n '1,40p' results/report.md`
Expected: a table with duration/check/latency/resource columns, a `Maximum stable concurrency: N VUs` line where N has two consecutive passing 5-minute trials, a lowest failing level, blockers, and the exclusion list.

- [ ] **Step 5: Record blocked status if prerequisites are unavailable**

If Step 1 fails, do not proceed to Step 3. Write the exact failing command and the manual install/pull instructions into the final report to the user; leave results empty.

- [ ] **Step 6: Commit any verification fixes**

```bash
git add -A backend/load-tests
git commit -m "test(load): record capacity run evidence"
```

---

## Self-Review Notes

- Spec coverage: layout (Tasks 2–6), image/build (Task 2), capped budget (Task 2), host network/ports (Task 2), test config (Task 2), workload and unique IPs (Tasks 1, 3, 4), Mailpit verification (Task 3), discovery/confirmation/gates (Tasks 1, 4, 5, 6), reporting (Task 5), stop-rule (Tasks 2, 6, 7), teardown (Task 6), exclusions (Tasks 2, 5).
- Type consistency: `SeedUser` fields are produced in Task 3 and consumed as `ctx.user` in Task 4; `summary` shape from `createSummaryHandler` matches `evaluateGates` and `writeReport`; `loadTrial` returns the trial shape used by `writeReport`.
- API shape checks: block create/remove return `204` and block list is exercised; media upload/download tickets use `uploadUrl`/`downloadUrl`; E2EE bundle uses the seeded peer device ID; prekeys use positive IDs; mention/mute/self-destruct schemas match the Zod enums.
- Download safety: no `# syntax=` BuildKit directive, `--pull never` on `compose up`, all six images checked by preflight, and `axllent/mailpit:latest` is the cached tag.
- Token lifetime: seed tokens are never persisted; each k6 process logs in as both VU and peer, and `ACCESS_TOKEN_TTL_SECONDS=900` covers a single 5-minute confirmation.
- Gate semantics: each confirmation has its own 30-second warm-up; k6 threshold failures exit 99 and are recorded as failing trials; the ceiling requires two consecutive passing confirmations; report shows duration, check rate, worst 30-second window, lowest failing level, blockers, and peak resource use.
- Review Focus coverage: preflight tests in Task 6, virtual-IP trial tests in Task 1, refresh/peer-login path in Task 4 plus smoke in Task 7, 204 handling in `api()` in Task 4, Mailpit latency test in Task 3, gate boundary tests in Task 1.
