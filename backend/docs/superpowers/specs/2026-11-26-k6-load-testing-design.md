# k6 load-testing harness design

Date: 2026-11-26

## Goal and success criteria

Build a repeatable k6 harness for `backend/` that exercises every normal-user
self-service workflow the API exposes and determines the **maximum sustainable
number of concurrent virtual users (VUs) for a 5-minute run**.

A concurrency level passes only when all of the following hold for the full
5-minute measurement window:

- HTTP error rate (`http_req_failed`) is strictly below 0.1% (`< 0.001`).
- Every k6 `check()` passes (rate of 1.0).
- `http_req_duration` p95 is below 1000 ms and p99 is below 2000 ms.
- No 30-second sub-window has an error rate above 0.1% ("no flickering").

The result is the highest VU level that passes two consecutive 5-minute
trials, reported together with the next level that fails.

## Decisions

| Topic | Decision |
| --- | --- |
| Harness location | `backend/load-tests/`; no application source changes |
| k6 runner | Host binary, driving the API over localhost |
| API image | `node:24-bookworm-slim`, pulled once manually and reused from cache; `COPY` host `node_modules` and `dist`, never `npm ci` in the image |
| Docker build | BuildKit named contexts so the production `.dockerignore` and Dockerfile stay untouched |
| Networking | Isolated Compose stack with `network_mode: host` and dedicated ports; presigned MinIO URLs are host-reachable and API-internal S3 calls use the same localhost endpoint |
| Dependencies | Postgres, Redis, MinIO, `storage-init`, and Mailpit only; no PgBouncer, coturn, ClamAV, or admin tools |
| Rate limits | `TRUST_PROXY=1` plus a deterministic unique `X-Forwarded-For` per VU; no app-config changes and no artificial 429s |
| Verification emails | SMTP to Mailpit; orchestrator reads codes from the Mailpit HTTP API |
| Workflows | All self-service module families, weighted toward reads and message sends; one-time/external flows excluded from the measured window |
| Capacity search | Short stepped-ramp discovery followed by repeated fixed-VU 5-minute confirmations |
| Resource cap | All containers in the stack share 2.0 vCPU / 4 GB; k6 is on the host and monitored separately |
| Downloads | Never automatic; the orchestrator fails fast with manual instructions |

## Out of scope

- OAuth/OIDC login (requires external identity providers).
- MFA enrollment/challenge, password reset, and email-resend cooldown flows
  (one-time setup flows, not steady-state user traffic).
- ClamAV scanning branch; `MEDIA_SCAN_REQUIRED=false` for the load stack.
- WebRTC/coturn (no HTTP workload).
- Per-user registration under measured load; registration and email
  verification run during seeding, still through the public API.
- Production topology (PgBouncer, production signing key, real SMTP provider).
  The report states every exclusion explicitly.

## Layout

```text
backend/load-tests/
  README.md                 runbook, prerequisites, interpretation of results
  Dockerfile.loadtest       node:24-bookworm-slim + host node_modules and dist
  docker-compose.yml        isolated host-network stack with CPU/memory caps
  .env.loadtest             non-secret test configuration
  setup/
    seed.mjs                register + verify users, create peer/chat baseline
    mailpit.mjs             Mailpit HTTP API client for verification codes
  k6/
    common.js               base URL, per-VU XFF, auth, checks, tags, think time
    workflows/*.js          auth/session, profile/privacy, stories, chats/messages,
                            media, E2EE, notifications
    discovery.js            stepped-ramp volume probe
    steady.js               fixed-VU 5-minute confirmation
  scripts/
    orchestrate.mjs         preflight -> build -> up -> migrate -> seed -> smoke
                            -> discovery -> confirm -> report -> down
    report.mjs              k6 summary/stream parsing, gates, markdown report
  results/                  gitignored run artifacts
```

## Docker image and build

`Dockerfile.loadtest`:

```dockerfile
# syntax=docker/dockerfile:1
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

The orchestrator runs `npm run build` on the host first so `dist/` is current.
`docker-compose.yml` declares the build with `context: ..`,
`dockerfile: load-tests/Dockerfile.loadtest`, and `additional_contexts`:

- `node_modules: ../node_modules`
- `dist: ../dist`

The image therefore contains the already-installed host modules (including
native addons such as `argon2`) and the freshly built application. The
production `Dockerfile`, `.dockerignore`, and `package.json` are unchanged.

## Isolated stack and resource budget

All services use `network_mode: host`, so Compose `ports:` is not used. The
orchestrator preflights these ports and fails if any are occupied:

| Service | Host port(s) |
| --- | --- |
| API | 4100 |
| PostgreSQL | 5435 |
| Redis | 6382 |
| MinIO API / console | 9100 / 9101 |
| Mailpit SMTP / UI | 1026 / 8026 |

Container limits use Compose `cpus:` and `mem_limit:`:

| Container | CPUs | Memory |
| --- | ---: | ---: |
| API | 1.00 | 1536 MB |
| Postgres | 0.50 | 1024 MB |
| Redis | 0.15 | 256 MB |
| MinIO | 0.20 | 512 MB |
| Mailpit | 0.10 | 128 MB |
| storage-init (one-shot, `restart: "no"`) | 0.05 | 128 MB |
| **Total** | **2.00** | **3584 MB** |

The remaining ~512 MB of the 4 GB budget is host headroom. The load-test
`README.md` explains that the reported ceiling is for the whole capped stack,
not for the API process in isolation.

## Test configuration

`.env.loadtest` contains development-only credentials and no real secrets:

- `DATABASE_URL=postgres://app:app@localhost:5435/inversify`
- `REDIS_URL=redis://localhost:6382`
- `MEDIA_ENDPOINT=http://localhost:9100`, `MEDIA_BUCKET=messenger-media`,
  matching MinIO credentials, `MEDIA_FORCE_PATH_STYLE=true`,
  `MEDIA_SCAN_REQUIRED=false`
- `SMTP_HOST=localhost`, `SMTP_PORT=1026`, `SMTP_FROM=no-reply@example.com`
- `NOTIFICATIONS_ENABLED=true`, `NOTIFICATION_PROVIDER=logging`
- `TRUST_PROXY=1`, `CAPTCHA_ENABLED=false`, `MFA_ENABLED=false`
- `DOCS_ENABLED=false`, `LOG_LEVEL=warn`, `METRICS_ENABLED=true`
- `NODE_ENV=development` so no production signing key is required

## Workload model

- **Seeding:** the orchestrator creates `MAX_VUS` users (default 500) through
  `POST /api/auth/register`, fetches each verification code from Mailpit, and
  calls `POST /api/auth/email/verify`. It writes a per-VU credential file and a
  small peer/chat baseline. VU *n* always uses user *n*.
- **Client identity:** each VU sends a deterministic `X-Forwarded-For` address
  such as `10.a.b.c`. With `TRUST_PROXY=1`, every VU has its own Redis
  rate-limit bucket.
- **Iteration:** a weighted scenario with about 1 second of think time and
  jitter. Reads and message sends carry the most weight. Lower weights cover
  profile updates, privacy, blocks, stories, drafts, pins, search, mentions,
  mark-read, mute, self-destruct, E2EE device/bundle operations, notification
  target create/list/revoke, token refresh, a media
  upload/finalize/download/delete cycle, and low-frequency group/channel/
  invite/admin operations.
- **Checks:** expected status plus the success envelope for bodies; `204`
  responses are checked for status only because they intentionally have no
  body. Requests are tagged by workflow family for bottleneck attribution.
- **Clean state:** each full run starts with `docker compose down -v`, so
  Postgres, Redis, MinIO, and Mailpit state is fresh for every run.

## Capacity search and gates

1. **Discovery:** `k6/discovery.js` ramps 10 → 50 → 100 VUs, then +50 per
   2-minute stage, capped at `MAX_VUS`. It stops early if a stage breaches the
   gates. Its result is only an estimate.
2. **Confirmation:** `k6/steady.js` runs a fixed `TARGET_VUS` for exactly
   5 minutes after a separate 30-second warm-up that is not measured. Start at
   90% of the discovery estimate. Bisect between the highest level that passes
   twice and the lowest level that fails, stopping when the interval is at most
   `max(10 VUs, 5% of the passing level)` or after 8 five-minute trials.
3. **Gates (per trial, computed by `scripts/report.mjs`):**
   - `http_req_failed < 0.001` across the whole window.
   - `checks` rate equal to 1.0.
   - `http_req_duration` p95 < 1000 ms and p99 < 2000 ms.
   - No 30-second window above 0.1% failures, computed from k6's streaming
     `--out json` metric points.
4. **Verdict:** highest level with two passing trials; also record the lowest
   failing level. If no level passes, report the best failing level and the
   metric that blocked it.

Each trial exports both `--summary-export` JSON and streaming `--out json`.
`docker stats` is sampled every 5 seconds during trials to record peak API CPU
and memory against the caps, plus host CPU as a contention caveat.

## Reporting

`results/report.md` contains a trial table (VUs, duration, requests, error
rate, p95, p99, worst 30-second window, check rate, peak API CPU/memory), the
final capacity verdict, host-contention notes, and the explicit list of
excluded workflows. Raw summaries remain in `results/` for audit; `results/`
is gitignored.

## Verification and prerequisites

Verified before implementation: host Node v24.21.0, Docker 29.0.2, Compose
v2.40.3, BuildKit v0.30.0. Missing at design time: the `k6` binary and any
`node:*` Docker image.

**Download stop-rule:** neither the orchestrator nor the implementation steps
may pull an image or install k6 automatically. Both prerequisites are manual
steps in `README.md`, to be run only after the user confirms an uncapped
connection. The orchestrator checks `command -v k6` and
`docker image inspect node:24-bookworm-slim`, prints the manual commands if
either is missing, and exits before changing any state.

A smoke run (5 VUs, 30 seconds, all workflow families) must pass before any
capacity trial. It verifies Mailpit code retrieval, presigned PUT/finalize/
GET/DELETE against `localhost:9100`, distinct rate-limit buckets per virtual
IP, 204 body handling, applied Docker caps (`docker stats`), and that the image
copies `node_modules` (`docker history`). `npm run verify` is run from
`backend/` as a regression check.

## Risks and mitigations

- **Native addon ABI:** host `node_modules` may be built against a different
  glibc than `node:24-bookworm-slim`. The smoke run catches it; the fallback is
  the manually cached `node:24-bookworm` variant of the same Node major.
- **Port collisions:** host-network ports are preflighted and configurable.
- **Runner contention:** k6 shares host CPUs with the containers. Host CPU is
  sampled and noted in the report; a saturated host invalidates the ceiling.
- **Shared budget:** Postgres/Redis/MinIO may bottleneck before the API. Peak
  per-container stats are recorded so the report attributes the ceiling
  correctly.
- **Seed time:** Argon2 registration of 500 users takes time; `MAX_VUS` is
  configurable and seeding is reported separately from measured windows.
- **Token expiry:** the 15-minute access-token TTL comfortably covers each
  5-minute trial, and token refresh is part of the workload.
- **Excluded branches:** OAuth, MFA, password reset, and virus scanning are
  documented in the report so the number is not mistaken for total API
  coverage.

## Definition of done

1. `backend/load-tests/` contains the harness described above and its runbook.
2. No application source, production Dockerfile, or production `.dockerignore`
   was changed.
3. The smoke run passes and `npm run verify` passes in `backend/`.
4. At least one full discovery-plus-confirmation run produces
   `results/report.md` with a pass/fail verdict.
5. All processes and containers started by the orchestrator are stopped and
   volumes removed; no temporary users remain.
6. No image pull or k6 installation was performed without explicit user
   approval.
