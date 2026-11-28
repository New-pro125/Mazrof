# Frontend API Integration Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seed the `shared/` foundation and migrate the auth feature of the Next 14 frontend from mock/cookie/OAuth plumbing to the real Bearer-token backend, with unchanged rendered UI and enforced architectural boundaries.

**Architecture:** Incremental strangler: seed framework-free `shared/` infrastructure, build `features/auth/` in strict layers (`domain` → `contract` → `server`/`actions` → `client` → `ui`), then move the existing auth components into containers that keep their JSX byte-for-byte while their logic moves behind hooks and actions. Existing ESLint zones reject wrong-direction imports; characterization tests freeze the DOM before each move.

**Tech Stack:** Next.js 14.2 App Router, React 18, TypeScript 5, zod 3, react-hook-form 7, Zustand 5, Jest + Testing Library, ESLint 8 (`.eslintrc.cjs`), Prettier 3. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-26-frontend-api-refactor-design.md` (read it before starting).

## Global Constraints

- Work from `Frontend/`; backend code is not modified. Backend base URL is `http://localhost:4000`; API paths have no `/api/v1` prefix.
- Next 14 APIs are synchronous (`cookies()`, `params`); no React 19 APIs, no `useActionState`, no `'use cache'`. Use React `cache()` for per-request memoization.
- No new dependencies, no new top-level layer folders, kebab-case filenames, named exports only in `features/` and `shared/`.
- Every server file begins with `import "server-only"`; every action file with `"use server"`; context/store factories and containers with `"use client"`.
- Raw `fetch` exists only in `shared/server/http.ts` and `shared/client/http.ts`. Every `backendFetch` call passes an explicit cache policy.
- DTOs stop at `contract/` and gateways; domain, stores and UI receive domain objects only.
- Never suppress `import/no-restricted-paths`, `no-restricted-imports`, `no-restricted-globals`, `no-restricted-syntax`, or `import/no-cycle`. Fix by moving code.
- UI rule: do not change JSX markup, class names, data attributes or visible text — except the two signup validation messages required by backend constraints (§11 of spec). Keep the rendered DOM identical.
- Backend `CAPTCHA_ENABLED` must be `false` for this slice; backend `APP_ORIGIN`/`APP_ORIGINS` must include the Next origin. Backend `register` accepts only `email`/`displayName`/`password`; username and phone are persisted through `PATCH /api/auth/me`.
- After every task: `npm run lint`, `npx tsc --noEmit`, `npm test`. Commit each task separately.

## Review Focus

These five inputs/failure modes are not fully exercised by any single task's happy path; each has a pinned test in the owning task:

1. **Access token expires mid-session (401)** → exactly one refresh-and-retry with rotation, then a valid session; failing refresh clears cookies. Pinned in Task 3 Step 2.
2. **Backend returns 202 MFA challenge on login** → no cookies set, challenge token stored, the unchanged OTP screen verifies via `/api/auth/mfa/verify`. Pinned in Task 9 Step 1 and Task 10 Step 4.
3. **Backend rejects short password or invalid username** → validation details from `VALIDATION_ERROR` become `fieldErrors` under the same inputs with backend-compliant text. Pinned in Task 6 Step 1 and Task 8 Step 1.
4. **Malformed/error envelopes and 204 responses** → typed `HttpError`/`ContractError`/`UnauthorizedError`, `null` for 204, envelope `message` preserved, never a raw DTO in UI. Pinned in Task 3 Step 1 and Task 7 Step 1.
5. **Backend UUIDv7 user id reaching legacy numeric-id assumptions** → hydration writes the UUID string into the legacy store without a runtime `Number()` conversion on the home page. Pinned in Task 6 Step 1 (v7 parse) and Task 10 Step 6 (hydration test).

---

### Task 1: Freeze current behavior and repair stale tests

**Files:**

- Create: `tests/auth/characterization.test.tsx`
- Modify: `tests/utils/apihandler.test.ts:50-80`
- Modify: `tests/components/SideBar/ChatsList.test.tsx`, `tests/components/Contacts/ContactsList.test.tsx`, `tests/components/GlobalSearch/ContactsList.test.tsx` (stale store mocks)
- Modify: `package.json:5-17`

**Interfaces:**

- Consumes: current legacy components/services.
- Produces: a green baseline test suite and `npm run typecheck`, `npm run format`, `npm run format:check` scripts.

- [ ] **Step 1: Write the characterization test**

```tsx
// tests/auth/characterization.test.tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ForgetPasswordForm from "@/components/Auth/ForgetPasswordForm";
import LoginForm from "@/components/Auth/LoginForm";
import Oauth from "@/components/Auth/Oauth";
import ResetPasswordForm from "@/components/Auth/ResetPasswordForm";
import SignUpForm from "@/components/Auth/SignUpForm";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
  useSearchParams: jest.fn(() => new URLSearchParams("token=t&id=1")),
}));
jest.mock("@/services/User", () => ({
  LoginWithEmail: jest.fn(),
  SignupWithEmail: jest.fn(),
  SendEmailCode: jest.fn(),
  resetPassword: jest.fn(),
  changePassword: jest.fn(),
}));
jest.mock("@/lib/encryption", () => ({
  generateKeyPair: jest.fn(async () => ({ publicKey: "pub", privateKey: "priv" })),
}));
jest.mock("@/hooks/use-toast", () => ({ toast: jest.fn() }));

describe("auth UI characterization (DOM must not change)", () => {
  it("login exposes the same controls, labels and oauth children", () => {
    render(
      <LoginForm>
        <Oauth operation="Login" />
      </LoginForm>,
    );
    expect(screen.getByTestId("email")).toHaveAttribute("data-test", "login-email");
    expect(screen.getByTestId("password")).toHaveAttribute("data-test", "login-password");
    expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forget Password?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign Up" })).toBeInTheDocument();
    expect(screen.getByTestId("google-button")).toBeInTheDocument();
    expect(screen.getByTestId("github-button")).toBeInTheDocument();
  });

  it("signup exposes the same inputs and submit button", () => {
    render(
      <SignUpForm>
        <Oauth operation="Sign up" />
      </SignUpForm>,
    );
    for (const id of ["name", "username", "email", "password", "repeatPassword"]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });

  it("password forms expose the same buttons", () => {
    render(<ForgetPasswordForm />);
    expect(screen.getByRole("button", { name: "Reset password" })).toBeInTheDocument();
    render(<ResetPasswordForm />);
    expect(screen.getByRole("button", { name: "Update Password" })).toBeInTheDocument();
  });

  it("login validation still renders the same error text", async () => {
    render(
      <LoginForm>
        <Oauth operation="Login" />
      </LoginForm>,
    );
    await userEvent.type(screen.getByTestId("email"), "example@");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByTestId("email-error")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the characterization test**

Run: `npm test -- --runInBand tests/auth/characterization.test.tsx`
Expected: PASS (4 tests). This is the DOM baseline the rest of the plan must preserve.

- [ ] **Step 3: Correct the stale apiHandler expectation**

Replace the test at `tests/utils/apihandler.test.ts:50-80` with the behavior the runtime actually has (non-ok responses are parsed and returned, not thrown):

```ts
it("returns the parsed body even when response.ok is false (current behavior)", async () => {
  (fetch as jest.Mock).mockResolvedValueOnce({
    ok: false,
    json: jest.fn().mockResolvedValueOnce(mockErrorMessage),
  });

  const request: ApiRequest = {
    endpoint: mockEndpoint,
    method: mockMethod,
    headers: mockHeaders,
    body: mockBody,
    cache: "no-cache",
    revalidate: 20,
  };

  await expect(apiHandler(request)).resolves.toEqual(mockErrorMessage);
});
```

- [ ] **Step 4: Correct stale store mocks**

In `tests/components/SideBar/ChatsList.test.tsx`, `tests/components/Contacts/ContactsList.test.tsx` and `tests/components/GlobalSearch/ContactsList.test.tsx`, replace the nonexistent `useSelectedChatId` / `setChatId` mock names with the real exports from `store/user.ts`:

```bash
sed -i 's/useSelectedChatId/useSelectedChatRoom/g; s/setChatId/setChatRoom/g' \
  tests/components/SideBar/ChatsList.test.tsx \
  tests/components/Contacts/ContactsList.test.tsx \
  tests/components/GlobalSearch/ContactsList.test.tsx
```

Where those tests mock the store wholesale, use this shape:

```ts
jest.mock("@/store/user", () => ({
  useSelectedChatRoom: jest.fn(() => ({ selectedChatRoom: null, setChatRoom: jest.fn() })),
  useMessagesStore: jest.fn(() => ({ chatMessages: [], setMessages: jest.fn() })),
  useWhoAmI: jest.fn(() => ({ user: null, setWhoAmI: jest.fn() })),
}));
```

- [ ] **Step 5: Add the missing scripts**

In `package.json`, replace the scripts block with:

```json
"scripts": {
  "dev": "next dev",
  "build": "next build",
  "start": "next start",
  "lint": "next lint",
  "test": "jest",
  "dev:phone": "cross-env HOST=0.0.0.0 next dev",
  "json-server": "nodemon --watch ./services/mocks/db.json --exec 'node ./services/mocks/server.js'",
  "test:cov": "jest --coverage",
  "test:watch": "jest --watch",
  "typecheck": "tsc --noEmit",
  "format": "prettier --write .",
  "format:check": "prettier --check .",
  "prettier": "prettier --write .",
  "prepare": "husky install"
}
```

- [ ] **Step 6: Run the full baseline and commit**

Run: `npm test -- --runInBand && npm run lint && npm run typecheck`
Expected: PASS. If an unrelated stale test still fails, update its mock to match runtime behavior in this same task; do not delete the test.
Commit: `git add tests package.json && git commit -m "test: characterize auth UI and repair stale tests"`

---

### Task 2: Seed `shared/lib` and `shared/config`

**Files:**

- Create: `shared/lib/action-result.ts`, `shared/lib/errors.ts`, `shared/lib/session.ts`
- Move: `lib/utils.ts` → `shared/lib/utils.ts`
- Create: `shared/config/env.ts`
- Create: `tests/shared/env.test.ts`, `tests/shared/errors.test.ts`

**Interfaces:**

- Consumes: nothing (foundation).
- Produces: `ActionResult<T>`, `ActionError`, `AppError`/`ContractError`/`HttpError`/`UnauthorizedError`, `SessionUser`, `publicConfig.apiBaseUrl`, `cn`.

- [ ] **Step 1: Write failing tests**

```ts
// tests/shared/errors.test.ts
import { AppError, ContractError, HttpError, UnauthorizedError } from "@/shared/lib/errors";

describe("typed errors", () => {
  it("carries code and status", () => {
    expect(new HttpError("CONFLICT", "dup", 409)).toMatchObject({
      code: "CONFLICT",
      message: "dup",
      status: 409,
    });
    expect(new AppError("X", "x", 500)).toBeInstanceOf(Error);
    expect(new ContractError()).toMatchObject({ code: "CONTRACT_ERROR" });
    expect(new UnauthorizedError()).toMatchObject({ code: "UNAUTHORIZED", status: 401 });
    expect(
      new HttpError("VALIDATION_ERROR", "bad", 400, [{ path: "email", message: "invalid" }]),
    ).toMatchObject({
      details: [{ path: "email", message: "invalid" }],
    });
  });
});
```

```ts
// tests/shared/env.test.ts
describe("publicConfig", () => {
  const original = process.env.NEXT_PUBLIC_API_BASE_URL;
  afterEach(() => {
    process.env.NEXT_PUBLIC_API_BASE_URL = original;
    jest.resetModules();
  });

  it("reads and validates the public API base URL", () => {
    process.env.NEXT_PUBLIC_API_BASE_URL = "http://example.test:4000";
    jest.isolateModules(() => {
      const { publicConfig } = require("@/shared/config/env");
      expect(publicConfig.apiBaseUrl).toBe("http://example.test:4000");
    });
  });

  it("defaults to the local backend", () => {
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    jest.isolateModules(() => {
      const { publicConfig } = require("@/shared/config/env");
      expect(publicConfig.apiBaseUrl).toBe("http://localhost:4000");
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --runInBand tests/shared/errors.test.ts tests/shared/env.test.ts`
Expected: FAIL — cannot resolve `@/shared/lib/errors` / `@/shared/config/env`.

- [ ] **Step 3: Implement shared primitives**

```ts
// shared/lib/action-result.ts
import { AppError } from "./errors";

export type ActionErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "CONFLICT"
  | "NOT_FOUND"
  | "HTTP_ERROR"
  | "CONTRACT_ERROR"
  | "INTERNAL";

export type ActionError = {
  code: ActionErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

type ValidationDetail = { path?: string; message?: string };

function toFieldErrors(details: unknown): Record<string, string[]> | undefined {
  if (!Array.isArray(details)) return undefined;
  const fieldErrors: Record<string, string[]> = {};
  for (const item of details) {
    if (typeof item !== "object" || item === null) continue;
    const detail = item as ValidationDetail;
    if (typeof detail.path !== "string" || typeof detail.message !== "string") continue;
    fieldErrors[detail.path] = [...(fieldErrors[detail.path] ?? []), detail.message];
  }
  return Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined;
}

export function toActionError(error: unknown): ActionError {
  if (error instanceof AppError) {
    const known: Record<string, ActionErrorCode> = {
      VALIDATION_ERROR: "VALIDATION",
      UNAUTHORIZED: "UNAUTHORIZED",
      FORBIDDEN: "FORBIDDEN",
      CONFLICT: "CONFLICT",
      NOT_FOUND: "NOT_FOUND",
    };
    return {
      code: known[error.code] ?? "HTTP_ERROR",
      message: error.message,
      fieldErrors: toFieldErrors(error.details),
    };
  }
  return { code: "INTERNAL", message: "Something went wrong. Please try again." };
}
```

```ts
// shared/lib/errors.ts
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 500,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export class HttpError extends AppError {
  constructor(code: string, message: string, status: number, details?: unknown) {
    super(code, message, status, details);
    this.name = "HttpError";
  }
}

export class ContractError extends AppError {
  constructor(
    message = "Invalid API response",
    public readonly issues: unknown = null,
  ) {
    super("CONTRACT_ERROR", message, 500);
    this.name = "ContractError";
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication required") {
    super("UNAUTHORIZED", message, 401);
    this.name = "UnauthorizedError";
  }
}
```

```ts
// shared/lib/session.ts
export type SessionUser = {
  id: string;
  email: string;
  displayName: string;
  emailVerifiedAt: string | null;
  username: string | null;
  bio: string | null;
  phone: string | null;
  avatarKey: string | null;
};
```

```ts
// shared/config/env.ts
import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_API_BASE_URL: z.string().url().default("http://localhost:4000"),
});

const parsed = schema.parse({
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
});

export const publicConfig = { apiBaseUrl: parsed.NEXT_PUBLIC_API_BASE_URL } as const;
```

- [ ] **Step 4: Move `cn` and update imports**

```bash
mkdir -p shared/lib shared/config
git mv lib/utils.ts shared/lib/utils.ts
grep -rl '@/lib/utils' --include='*.ts' --include='*.tsx' . --exclude-dir=node_modules --exclude-dir=.next | xargs -r sed -i 's|@/lib/utils|@/shared/lib/utils|g'
```

Verify no remaining references:

```bash
grep -r '@/lib/utils' --include='*.ts' --include='*.tsx' . --exclude-dir=node_modules --exclude-dir=.next
```

Expected: no output.

- [ ] **Step 5: Run tests and commit**

Run: `npm test -- --runInBand tests/shared/errors.test.ts tests/shared/env.test.ts && npm run lint && npm run typecheck`
Expected: PASS.
Commit: `git add shared tests package.json && git commit -m "refactor: seed shared lib and config"`

---

### Task 3: Seed server HTTP and the cookie-backed session bridge

**Files:**

- Create: `shared/server/env.ts`, `shared/server/http.ts`, `shared/server/auth.ts`
- Create: `tests/shared/server-http.test.ts`, `tests/shared/server-auth.test.ts`

**Interfaces:**

- Consumes: `publicConfig`, typed errors, `SessionUser` from Task 2.
- Produces: `backendFetch<T>(path, { cache, token?, ...init })`, `getSession()`, `requireSession()`, `setSessionCookies(tokens)`, `clearSessionCookies()`, `SESSION_COOKIES`, `IssuedTokens`.

- [ ] **Step 1: Write failing HTTP tests (including Review Focus #1 and #4)**

```ts
// tests/shared/server-http.test.ts
jest.mock("server-only", () => ({}), { virtual: true });

import { HttpError, UnauthorizedError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

describe("backendFetch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
    process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:4000";
  });

  it("requires and applies a no-store policy with a bearer token", async () => {
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { id: "u1" } }),
    });

    const result = await backendFetch("/api/auth/me", { cache: "no-store", token: "access" });

    expect(result).toEqual({ id: "u1" });
    const [url, init] = (fetch as jest.Mock).mock.calls[0];
    expect(url).toBe("http://localhost:4000/api/auth/me");
    expect(init.cache).toBe("no-store");
    expect(init.headers.get("Authorization")).toBe("Bearer access");
  });

  it("applies tags and revalidate instead of cache for tagged policies", async () => {
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: 1 }),
    });

    await backendFetch("/api/chats", { cache: { revalidate: 60, tags: ["auth:me:u1"] } });
    const init = (fetch as jest.Mock).mock.calls[0][1];
    expect(init.next).toEqual({ revalidate: 60, tags: ["auth:me:u1"] });
    expect(init.cache).toBeUndefined();
  });

  it("exposes the envelope message for message-only responses", async () => {
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ success: true, data: null, message: "If the email is registered..." }),
    });
    await expect(
      backendFetchEnvelope("/api/auth/password/forgot", {
        cache: "no-store",
        method: "POST",
        body: JSON.stringify({ email: "a@b.test" }),
      }),
    ).resolves.toEqual({ data: null, message: "If the email is registered..." });
  });

  it("returns null for 204 responses", async () => {
    (fetch as jest.Mock).mockResolvedValue({ ok: true, status: 204, json: jest.fn() });
    await expect(backendFetchEnvelope("/api/auth/logout", { cache: "no-store" })).resolves.toEqual({
      data: null,
    });
    await expect(backendFetch("/api/auth/logout", { cache: "no-store" })).resolves.toBeNull();
  });

  it("throws UnauthorizedError on 401 and HttpError on success:false", async () => {
    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "no" } }),
    });
    await expect(backendFetch("/api/auth/me", { cache: "no-store" })).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: false, error: { code: "VALIDATION_ERROR", message: "bad" } }),
    });
    await expect(backendFetch("/api/auth/me", { cache: "no-store" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 200,
    });
    expect(HttpError).toBeDefined();
  });
});
```

- [ ] **Step 2: Write failing session tests**

```ts
// tests/shared/server-auth.test.ts
jest.mock("server-only", () => ({}), { virtual: true });

const mockCookies = jest.fn();
jest.mock("next/headers", () => ({ cookies: (...args: unknown[]) => mockCookies(...args) }));

const meResponse = {
  success: true,
  data: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "a@b.test",
    displayName: "A",
    createdAt: "2026-01-01T00:00:00.000Z",
    sessionVersion: 1,
    mfaEnabled: false,
    mfaEnrolledAt: null,
    emailVerifiedAt: "2026-01-02T00:00:00.000Z",
    username: "alice",
    bio: null,
    phone: null,
    avatarKey: null,
  },
};

function cookieJar() {
  const jar = new Map<string, string>();
  mockCookies.mockImplementation(() => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }));
  return jar;
}

describe("shared/server/auth", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  it("exposes access and refresh tokens for authenticated actions", async () => {
    const jar = cookieJar();
    jar.set("access_token", "access");
    jar.set("refresh_token", "refresh-token-1234567890");
    const auth = require("@/shared/server/auth");
    expect(auth.getAccessToken()).toBe("access");
    expect(auth.getRefreshToken()).toBe("refresh-token-1234567890");
  });

  it("reads the user from /api/auth/me with the access token", async () => {
    const jar = cookieJar();
    jar.set("access_token", "access");
    (fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => meResponse });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toMatchObject({ id: meResponse.data.id });
    const init = (fetch as jest.Mock).mock.calls[0][1];
    expect(init.headers.get("Authorization")).toBe("Bearer access");
  });

  it("refreshes once on 401 and retries /me (Review Focus #1)", async () => {
    const jar = cookieJar();
    jar.set("access_token", "old");
    jar.set("refresh_token", "refresh-token-1234567890");
    (fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "expired" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            user: meResponse.data,
            tokens: {
              accessToken: "new",
              refreshToken: "refresh-token-new-123",
              tokenType: "Bearer",
              expiresIn: 900,
              refreshExpiresAt: "2026-12-01T00:00:00.000Z",
            },
          },
        }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => meResponse });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toMatchObject({ id: meResponse.data.id });

    const urls = (fetch as jest.Mock).mock.calls.map((call) => call[0]);
    expect(urls).toEqual([
      "http://localhost:4000/api/auth/me",
      "http://localhost:4000/api/auth/token/refresh",
      "http://localhost:4000/api/auth/me",
    ]);
    expect(jar.get("access_token")).toBe("new");
  });

  it("clears cookies when refresh fails (Review Focus #1)", async () => {
    const jar = cookieJar();
    jar.set("access_token", "expired");
    jar.set("refresh_token", "refresh-token-1234567890");
    (fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "expired" } }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "revoked" } }),
      });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toBeNull();
    expect(jar.has("access_token")).toBe(false);
    expect(jar.has("refresh_token")).toBe(false);
  });

  it("returns null and clears cookies when no session exists", async () => {
    cookieJar();
    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test -- --runInBand tests/shared/server-http.test.ts tests/shared/server-auth.test.ts`
Expected: FAIL — modules do not exist.

- [ ] **Step 4: Implement the server foundation**

```ts
// shared/server/env.ts
import "server-only";

import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsed = schema.parse({ NODE_ENV: process.env.NODE_ENV });

export const serverEnv = { nodeEnv: parsed.NODE_ENV } as const;
```

```ts
// shared/server/http.ts
import "server-only";

import { publicConfig } from "@/shared/config/env";
import { HttpError, UnauthorizedError } from "@/shared/lib/errors";

export type CachePolicy = "no-store" | { revalidate: number | false; tags: string[] };

type BackendFetchOptions = Omit<RequestInit, "cache" | "next"> & {
  cache: CachePolicy;
  token?: string;
};

type Envelope<T> = {
  success: boolean;
  data?: T;
  message?: string;
  error?: { code: string; message: string; details?: unknown };
};

export type BackendResponse<T> = { data: T | null; message?: string };

export async function backendFetchEnvelope<T>(
  path: string,
  { cache, token, ...init }: BackendFetchOptions,
): Promise<BackendResponse<T>> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const cacheOptions =
    cache === "no-store"
      ? { cache: "no-store" as const }
      : { next: { revalidate: cache.revalidate, tags: cache.tags } };

  const response = await fetch(`${publicConfig.apiBaseUrl}${path}`, {
    ...init,
    headers,
    ...cacheOptions,
  } as RequestInit & { next?: { revalidate: number | false; tags: string[] } });

  if (response.status === 204) return { data: null as T };

  const payload = (await response.json().catch(() => null)) as Envelope<T> | null;
  if (!response.ok || !payload?.success) {
    const message = payload?.error?.message ?? response.statusText ?? "Backend request failed";
    if (response.status === 401) throw new UnauthorizedError(message);
    throw new HttpError(
      payload?.error?.code ?? "HTTP_ERROR",
      message,
      response.status,
      payload?.error?.details,
    );
  }

  return { data: (payload.data ?? null) as T | null, message: payload.message };
}

export async function backendFetch<T>(path: string, options: BackendFetchOptions): Promise<T> {
  const { data } = await backendFetchEnvelope<T>(path, options);
  return data as T;
}
```

```ts
// shared/server/auth.ts
import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { UnauthorizedError } from "@/shared/lib/errors";
import type { SessionUser } from "@/shared/lib/session";

import { serverEnv } from "./env";
import { backendFetch } from "./http";

export const SESSION_COOKIES = { access: "access_token", refresh: "refresh_token" } as const;

export type IssuedTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  refreshExpiresAt: string;
};

type AuthResult = { user: SessionUser; tokens: IssuedTokens };

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: serverEnv.nodeEnv === "production",
  path: "/",
};

export function setSessionCookies(tokens: IssuedTokens): void {
  cookies().set(SESSION_COOKIES.access, tokens.accessToken, cookieOptions);
  cookies().set(SESSION_COOKIES.refresh, tokens.refreshToken, cookieOptions);
}

export function clearSessionCookies(): void {
  cookies().delete(SESSION_COOKIES.access);
  cookies().delete(SESSION_COOKIES.refresh);
}

export function getAccessToken(): string | null {
  return cookies().get(SESSION_COOKIES.access)?.value ?? null;
}

export function requireAccessToken(): string {
  const token = getAccessToken();
  if (!token) throw new UnauthorizedError();
  return token;
}

export function getRefreshToken(): string | null {
  return cookies().get(SESSION_COOKIES.refresh)?.value ?? null;
}

async function refreshSession(): Promise<IssuedTokens | null> {
  const refreshToken = cookies().get(SESSION_COOKIES.refresh)?.value;
  if (!refreshToken) return null;

  try {
    const result = await backendFetch<AuthResult>("/api/auth/token/refresh", {
      cache: "no-store",
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
    setSessionCookies(result.tokens);
    return result.tokens;
  } catch {
    clearSessionCookies();
    return null;
  }
}

export const getSession = cache(async (): Promise<SessionUser | null> => {
  const accessToken = cookies().get(SESSION_COOKIES.access)?.value;
  if (!accessToken) return null;

  try {
    return await backendFetch<SessionUser>("/api/auth/me", {
      cache: "no-store",
      token: accessToken,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || (error as { status?: number }).status === 401) {
      const tokens = await refreshSession();
      if (tokens) {
        try {
          return await backendFetch<SessionUser>("/api/auth/me", {
            cache: "no-store",
            token: tokens.accessToken,
          });
        } catch {
          clearSessionCookies();
          return null;
        }
      }
    }
    clearSessionCookies();
    return null;
  }
});

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new UnauthorizedError();
  return session;
}
```

- [ ] **Step 5: Run tests and commit**

Run: `npm test -- --runInBand tests/shared/server-http.test.ts tests/shared/server-auth.test.ts && npm run lint && npm run typecheck`
Expected: PASS, including exact three-call refresh sequence.
Commit: `git add shared tests && git commit -m "refactor: add backendFetch and cookie session bridge"`

---

### Task 4: Seed `shared/client` (http, session, socket adapter, keys)

**Files:**

- Create: `shared/client/http.ts`, `shared/client/session.tsx`, `shared/client/socket.ts`
- Move: `lib/encryption.ts` → `shared/client/keys.ts`; `hooks/use-toast.ts` → `shared/ui/use-toast.ts`; `components/ui/toast.tsx` → `shared/ui/toast.tsx`
- Create: `tests/shared/client-socket.test.ts`
- Modify: all imports of `@/hooks/use-toast`, `@/components/ui/toast` and `@/lib/encryption`

**Interfaces:**

- Consumes: `publicConfig`, `SessionUser`.
- Produces: `clientFetch<T>(path, init)`, `useSession()`, `getSocket()`, `setSocketTransport()`, `createDisconnectedTransport()`, `ChatSocketEvents`, `SocketTransport`, `generateKeyPair()`, `toast()` and `useToast()` from `@/shared/ui/use-toast`. The toast hook lives in `shared/ui` because it owns Radix toast types; `shared/client` must not import `shared/ui`.

- [ ] **Step 1: Write the failing socket test**

```ts
// tests/shared/client-socket.test.ts
import { createDisconnectedTransport, getSocket, setSocketTransport } from "@/shared/client/socket";

describe("typed socket adapter", () => {
  afterEach(() => setSocketTransport(createDisconnectedTransport()));

  it("disconnected transport keeps listeners but emits nothing", () => {
    const transport = createDisconnectedTransport();
    const handler = jest.fn();
    const off = transport.on("message:receive", handler);
    transport.emit("message:receive", {
      id: "m1",
      chatId: "c1",
      body: "hi",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(handler).not.toHaveBeenCalled();
    off();
  });

  it("setSocketTransport swaps in a transport while keeping the same API", () => {
    const fake = {
      connect: jest.fn(),
      disconnect: jest.fn(),
      emit: jest.fn(),
      on: jest.fn(() => jest.fn()),
    };
    setSocketTransport(fake);
    getSocket().emit("message:sent", {
      chatId: "c1",
      body: "hi",
      senderId: "u1",
      clientId: "tmp-1",
    });
    expect(fake.emit).toHaveBeenCalledWith("message:sent", {
      chatId: "c1",
      body: "hi",
      senderId: "u1",
      clientId: "tmp-1",
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- --runInBand tests/shared/client-socket.test.ts`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement the socket adapter**

```ts
// shared/client/socket.ts
export type ChatSocketEvents = {
  "message:sent": {
    chatId: string;
    body: string;
    senderId: string;
    clientId: string;
  };
  "message:receive": {
    id: string;
    chatId: string;
    body: string;
    createdAt: string;
  };
};

export type SocketTransport = {
  connect: () => void;
  disconnect: () => void;
  emit: <K extends keyof ChatSocketEvents>(event: K, payload: ChatSocketEvents[K]) => void;
  on: <K extends keyof ChatSocketEvents>(
    event: K,
    handler: (payload: ChatSocketEvents[K]) => void,
  ) => () => void;
};

export function createDisconnectedTransport(): SocketTransport {
  const listeners = new Map<keyof ChatSocketEvents, Set<(payload: never) => void>>();

  return {
    connect: () => undefined,
    disconnect: () => undefined,
    emit: () => undefined,
    on: (event, handler) => {
      const set = listeners.get(event) ?? new Set();
      set.add(handler as (payload: never) => void);
      listeners.set(event, set);
      return () => set.delete(handler as (payload: never) => void);
    },
  };
}

let transport: SocketTransport = createDisconnectedTransport();

export function setSocketTransport(next: SocketTransport): void {
  transport = next;
}

export function getSocket(): SocketTransport {
  return transport;
}
```

- [ ] **Step 4: Implement http/session/keys/toast and update imports**

```ts
// shared/client/http.ts
import { publicConfig } from "@/shared/config/env";
import { HttpError, UnauthorizedError } from "@/shared/lib/errors";

type Envelope<T> = {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
};

export async function clientFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${publicConfig.apiBaseUrl}${path}`, {
    ...init,
    cache: "no-store",
  });
  if (response.status === 204) return null as T;
  const payload = (await response.json().catch(() => null)) as Envelope<T> | null;
  if (!response.ok || !payload?.success) {
    const message = payload?.error?.message ?? response.statusText ?? "Request failed";
    if (response.status === 401) throw new UnauthorizedError(message);
    throw new HttpError(payload?.error?.code ?? "HTTP_ERROR", message, response.status);
  }
  return payload.data as T;
}
```

```tsx
// shared/client/session.tsx
"use client";

import { createContext, useContext } from "react";

import type { SessionUser } from "@/shared/lib/session";

export const SessionContext = createContext<SessionUser | null>(null);

export function useSession(): SessionUser | null {
  return useContext(SessionContext);
}
```

```bash
mkdir -p shared/ui
git mv components/ui/toast.tsx shared/ui/toast.tsx
git mv hooks/use-toast.ts shared/ui/use-toast.ts
git mv lib/encryption.ts shared/client/keys.ts
grep -rl '@/components/ui/toast' --include='*.ts' --include='*.tsx' . --exclude-dir=node_modules --exclude-dir=.next | xargs -r sed -i 's|@/components/ui/toast|@/shared/ui/toast|g'
grep -rl '@/hooks/use-toast' --include='*.ts' --include='*.tsx' . --exclude-dir=node_modules --exclude-dir=.next | xargs -r sed -i 's|@/hooks/use-toast|@/shared/ui/use-toast|g'
grep -rl '@/lib/encryption' --include='*.ts' --include='*.tsx' . --exclude-dir=node_modules --exclude-dir=.next | xargs -r sed -i 's|@/lib/encryption|@/shared/client/keys|g'
```

Verify no stale imports remain:

```bash
grep -r -e '@/hooks/use-toast' -e '@/components/ui/toast' -e '@/lib/encryption' --include='*.ts' --include='*.tsx' . --exclude-dir=node_modules --exclude-dir=.next
```

Expected: no output.

- [ ] **Step 5: Run tests and commit**

Run: `npm test -- --runInBand tests/shared/client-socket.test.ts tests/lib/encryption.test.ts && npm run lint && npm run typecheck`
Expected: PASS.
In `shared/client/keys.ts` replace `import { Keys } from "@/types/user";` with a local named type:

```ts
export type KeyPair = { publicKey: string; privateKey: string };
```

and use `Promise<KeyPair>` as the return type. Do not import a legacy type into `shared/`.

Commit: `git add shared tests components hooks lib && git commit -m "refactor: seed shared client infrastructure"`

---

### Task 5: Move design-system primitives into `shared/ui`

**Files:**

- Move: `components/ui/*` → `shared/ui/*`
- Create: `shared/ui/auth-icons.tsx`
- Modify: `features/auth` components do not exist yet; update legacy imports of `@/components/ui/`

**Interfaces:**

- Consumes: Radix/cva wrappers in `components/ui`.
- Produces: `@/shared/ui/*` wrappers and `@/shared/ui/auth-icons` exporting `EyeIcon`, `EyeOffIcon`, `CheckIcon`, `ChevronUpDownIcon`, `GitHubIcon` and `GoogleIcon`.

- [ ] **Step 1: Move primitives with no markup changes**

```bash
mkdir -p shared/ui
for file in components/ui/*; do git mv "$file" shared/ui/; done
rmdir components/ui
grep -rl '@/components/ui/' --include='*.ts' --include='*.tsx' . --exclude-dir=node_modules --exclude-dir=.next | xargs -r sed -i 's|@/components/ui/|@/shared/ui/|g'
```

- [ ] **Step 2: Add icon wrappers so feature components never import icon vendors**

```tsx
// shared/ui/auth-icons.tsx
import { FaEye, FaEyeSlash } from "react-icons/fa";
import { Check, ChevronsUpDown } from "lucide-react";

export function EyeIcon() {
  return <FaEye />;
}

export function EyeOffIcon() {
  return <FaEyeSlash />;
}

export function CheckIcon() {
  return <Check />;
}

export function ChevronUpDownIcon() {
  return <ChevronsUpDown />;
}
```

Append the existing OAuth SVGs verbatim so the buttons keep the same markup:

```bash
awk '/^export function GitHubIcon/,0' utils/icons.tsx >> shared/ui/auth-icons.tsx
```

`GitHubIcon` and `GoogleIcon` are the last two exports in `utils/icons.tsx`, so this copies both unchanged. Apply these exact import replacements in `components/Auth/InputField.tsx` and `components/Auth/PhoneNumber.tsx`:

```bash
sed -i 's|import { FaEye, FaEyeSlash } from "react-icons/fa";|import { EyeIcon, EyeOffIcon } from "@/shared/ui/auth-icons";|; s|<FaEyeSlash />|<EyeOffIcon />|g; s|<FaEye />|<EyeIcon />|g' components/Auth/InputField.tsx
sed -i 's|import { CheckIcon, ChevronsUpDown } from "lucide-react";|import { CheckIcon, ChevronUpDownIcon } from "@/shared/ui/auth-icons";|; s|<ChevronsUpDown />|<ChevronUpDownIcon />|g' components/Auth/PhoneNumber.tsx
```

- [ ] **Step 3: Verify and commit**

Run: `npm run lint && npm run typecheck && npm test -- --runInBand tests/auth/characterization.test.tsx`
Expected: PASS; rendered DOM unchanged.
Commit: `git add shared components && git commit -m "refactor: move UI primitives to shared/ui"`

---

### Task 6: Build `features/auth/domain` and `contract`

**Files:**

- Create: `features/auth/domain/session.ts`
- Create: `features/auth/contract/session.dto.ts`, `features/auth/contract/session.mapper.ts`, `features/auth/contract/register.inputs.ts`, `features/auth/contract/login.inputs.ts`, `features/auth/contract/otp.inputs.ts`, `features/auth/contract/password.inputs.ts`
- Create: `tests/auth/contract.test.ts`
- Modify: `.eslintrc.cjs` (filename ignore for contract suffixes)

**Interfaces:**

- Consumes: zod 3, `SessionUser` from `shared/lib/session`.
- Produces: `AuthResult`, `MfaChallenge`, `SessionUser`, `toDomainUser`, `toDomainUserFromShared`, `toRegisterBody`, `toProfilePatchBody`, `registerInputSchema` + `RegisterInput`, `registerActionInputSchema`, `loginInputSchema` + `LoginInput`, `otpInputSchema`, `verifyMfaInputSchema`, `forgotPasswordInputSchema`, `resetPasswordInputSchema`.

- [ ] **Step 1: Write failing contract tests**

```ts
// tests/auth/contract.test.ts
import { toDomainUser } from "@/features/auth/contract/session.mapper";
import { registerInputSchema, toRegisterBody } from "@/features/auth/contract/register.inputs";
import { otpInputSchema } from "@/features/auth/contract/otp.inputs";
import { authenticatedUserDtoSchema } from "@/features/auth/contract/session.dto";

const dto = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "a@b.test",
  displayName: "A",
  createdAt: "2026-01-01T00:00:00.000Z",
  sessionVersion: 1,
  mfaEnabled: false,
  mfaEnrolledAt: null,
  emailVerifiedAt: "2026-01-02T00:00:00.000Z",
  username: "alice",
  bio: null,
  phone: null,
  avatarKey: null,
};

describe("auth contract", () => {
  it("maps a backend DTO to a domain user", () => {
    const result = toDomainUser(authenticatedUserDtoSchema.parse(dto));
    expect(result).toEqual({
      id: dto.id,
      email: dto.email,
      displayName: "A",
      emailVerifiedAt: dto.emailVerifiedAt,
      username: "alice",
      bio: null,
      phone: null,
      avatarKey: null,
    });
  });

  it("rejects invalid wire payloads with zod issues", () => {
    expect(() => authenticatedUserDtoSchema.parse({ ...dto, id: 1 })).toThrow();
  });

  it("accepts UUIDv7 user ids (Review Focus #5)", () => {
    const uuidv7 = "01954c80-7c3a-7f42-9c2e-3f1c9d4a7b60";
    expect(authenticatedUserDtoSchema.parse({ ...dto, id: uuidv7 }).id).toBe(uuidv7);
  });

  it("maps register form values to the register and profile-patch bodies without sending private keys", () => {
    const input = registerInputSchema.parse({
      name: "Alice",
      username: "alice01",
      email: "A@B.test",
      phoneNumber: "+201090423433",
      password: "Valid@1234",
      repeatPassword: "Valid@1234",
    });
    expect(toRegisterBody(input)).toEqual({
      email: "a@b.test",
      displayName: "Alice",
      password: "Valid@1234",
      deviceType: "web",
    });
    expect(toProfilePatchBody(input)).toEqual({
      username: "alice01",
      phone: "+201090423433",
    });
  });

  it("enforces backend register rules and 6-digit OTPs", () => {
    expect(
      registerInputSchema.safeParse({
        name: "Alice",
        username: "a",
        email: "a@b.test",
        phoneNumber: "+201090423433",
        password: "Valid@1234",
        repeatPassword: "Valid@1234",
      }).success,
    ).toBe(false);
    expect(
      registerInputSchema.safeParse({
        name: "Alice",
        username: "alice01",
        email: "a@b.test",
        phoneNumber: "+201090423433",
        password: "short",
        repeatPassword: "short",
      }).success,
    ).toBe(false);
    expect(otpInputSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(otpInputSchema.safeParse({ code: "123456" }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --runInBand tests/auth/contract.test.ts`
Expected: FAIL — feature modules do not exist.

- [ ] **Step 3: Implement domain and contracts**

```ts
// features/auth/domain/session.ts
import type { SessionUser } from "@/shared/lib/session";

export type { SessionUser } from "@/shared/lib/session";

export type IssuedTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  refreshExpiresAt: string;
};

export type AuthResult = { user: SessionUser; tokens: IssuedTokens };

export type MfaChallenge = {
  mfaRequired: true;
  challengeToken: string;
  expiresAt: string;
};

export function isEmailVerified(user: { emailVerifiedAt: string | null }): boolean {
  return user.emailVerifiedAt !== null;
}
```

```ts
// features/auth/contract/session.dto.ts
import { z } from "zod";

export const authenticatedUserDtoSchema = z
  .object({
    id: z
      .string()
      .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i),
    email: z.string().email(),
    displayName: z.string().min(1),
    createdAt: z.string(),
    sessionVersion: z.number().int(),
    mfaEnabled: z.boolean(),
    mfaEnrolledAt: z.string().nullable(),
    emailVerifiedAt: z.string().nullable(),
    username: z.string().nullable(),
    bio: z.string().nullable(),
    phone: z.string().nullable(),
    avatarKey: z.string().nullable(),
  })
  .passthrough();

export const issuedTokensDtoSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(20),
  tokenType: z.literal("Bearer"),
  expiresIn: z.number().int(),
  refreshExpiresAt: z.string(),
});

export const authenticationResultDtoSchema = z.object({
  user: authenticatedUserDtoSchema,
  tokens: issuedTokensDtoSchema,
});

export const mfaChallengeDtoSchema = z.object({
  mfaRequired: z.literal(true),
  challengeToken: z.string().min(20),
  expiresAt: z.string(),
});

export type AuthenticatedUserDto = z.infer<typeof authenticatedUserDtoSchema>;
```

```ts
// features/auth/contract/session.mapper.ts
import type { SessionUser as SharedSessionUser } from "@/shared/lib/session";

import type { AuthenticatedUserDto } from "./session.dto";

export type SessionUser = SharedSessionUser;

export function toDomainUser(dto: AuthenticatedUserDto): SessionUser {
  return {
    id: dto.id,
    email: dto.email,
    displayName: dto.displayName,
    emailVerifiedAt: dto.emailVerifiedAt,
    username: dto.username,
    bio: dto.bio,
    phone: dto.phone,
    avatarKey: dto.avatarKey,
  };
}

export function toDomainUserFromShared(user: SharedSessionUser): SessionUser {
  return { ...user };
}
```

```ts
// features/auth/contract/register.inputs.ts
import { z } from "zod";

const registerFields = z.object({
  name: z.string().min(3).max(100),
  username: z.string().regex(/^[a-z][a-z0-9_]{4,31}$/, {
    message:
      "Username must be 5-32 lowercase letters, numbers or underscores and start with a letter",
  }),
  email: z.string().email(),
  phoneNumber: z.string().regex(/^\+[1-9]\d{7,14}$/, { message: "Invalid phone number" }),
  password: z.string().min(12, { message: "Password must be at least 12 characters" }).max(128),
  repeatPassword: z.string(),
});

const matchesPasswords = <T extends { password: string; repeatPassword: string }>(data: T) =>
  data.password === data.repeatPassword;
const passwordMismatch = { message: "Passwords do not match", path: ["repeatPassword"] } as const;

export const registerInputSchema = registerFields.refine(matchesPasswords, passwordMismatch);

export const registerActionInputSchema = registerFields
  .extend({
    publicKey: z.string().min(1),
    privateKey: z.string().min(1),
  })
  .refine(matchesPasswords, passwordMismatch);

export type RegisterInput = z.infer<typeof registerInputSchema>;
export type RegisterActionInput = z.infer<typeof registerActionInputSchema>;

export function toRegisterBody(input: RegisterInput) {
  return {
    email: input.email.trim().toLowerCase(),
    displayName: input.name,
    password: input.password,
    deviceType: "web" as const,
  };
}

export function toProfilePatchBody(input: RegisterInput) {
  return {
    username: input.username,
    phone: input.phoneNumber,
  };
}
```

```ts
// features/auth/contract/login.inputs.ts
import { z } from "zod";

export const loginInputSchema = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(8, { message: "Password must be at least 8 characters" })
    .regex(/[A-Z]/, { message: "Password must contain at least one uppercase letter" })
    .regex(/[a-z]/, { message: "Password must contain at least one lowercase letter" })
    .regex(/\d/, { message: "Password must contain at least one number" }),
});

export type LoginInput = z.infer<typeof loginInputSchema>;
```

```ts
// features/auth/contract/otp.inputs.ts
import { z } from "zod";

export const otpInputSchema = z.object({
  code: z.string().regex(/^\d{6}$/, { message: "OTP must be 6 digits." }),
});

export const verifyMfaInputSchema = z.object({
  challengeToken: z.string().min(20),
  code: z.string().regex(/^\d{6}$/, { message: "OTP must be 6 digits." }),
});

export type OtpInput = z.infer<typeof otpInputSchema>;
export type VerifyMfaInput = z.infer<typeof verifyMfaInputSchema>;
```

```ts
// features/auth/contract/password.inputs.ts
import { z } from "zod";

export const forgotPasswordInputSchema = z.object({ email: z.string().email() });

export const resetPasswordInputSchema = z.object({
  resetToken: z.string().min(20),
  newPassword: z.string().min(12).max(128),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;
```

- [ ] **Step 4: Run tests and commit**

Run: `npm test -- --runInBand tests/auth/contract.test.ts && npm run lint && npm run typecheck`
Expected: PASS.
Commit: `git add .eslintrc.cjs features/auth tests/auth && git commit -m "feat(auth): add domain and wire contracts"`

---

### Task 7: Build `features/auth/server` (gateway, cache, queries, commands)

**Files:**

- Create: `features/auth/server/gateway.ts`, `features/auth/server/cache.ts`, `features/auth/server/queries.ts`, `features/auth/server/commands.ts`
- Create: `tests/auth/server.test.ts`

**Interfaces:**

- Consumes: `backendFetch`, `backendFetchEnvelope`, `ContractError`, DTO schemas/mappers, `RegisterActionInput`.
- Produces: `registerUser` (register + profile patch), `loginWithPassword`, `verifyEmailCode`, `resendVerificationEmail`, `forgotPassword`, `resetPassword`, `verifyMfaCode`, `logoutUser`, `exchangeOAuthCode`, `getViewer`, `invalidateAuth`.

- [ ] **Step 1: Write failing gateway tests (Review Focus #4)**

```ts
// tests/auth/server.test.ts
jest.mock("server-only", () => ({}), { virtual: true });

jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));
jest.mock("next/cache", () => ({ revalidateTag: jest.fn() }));
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn(async () => ({
    id: "11111111-1111-4111-8111-111111111111",
    email: "a@b.test",
    displayName: "A",
    emailVerifiedAt: null,
    username: "alice",
    bio: null,
    phone: null,
    avatarKey: null,
  })),
}));

import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";
import { ContractError } from "@/shared/lib/errors";
import {
  forgotPassword,
  loginWithPassword,
  logoutUser,
  registerUser,
} from "@/features/auth/server/gateway";
import { getViewer } from "@/features/auth/server/queries";
import { invalidateAuth } from "@/features/auth/server/cache";

const userDto = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "a@b.test",
  displayName: "A",
  createdAt: "2026-01-01T00:00:00.000Z",
  sessionVersion: 1,
  mfaEnabled: false,
  mfaEnrolledAt: null,
  emailVerifiedAt: null,
  username: "alice",
  bio: null,
  phone: null,
  avatarKey: null,
};

const tokens = {
  accessToken: "access",
  refreshToken: "refresh-token-1234567890",
  tokenType: "Bearer" as const,
  expiresIn: 900,
  refreshExpiresAt: "2026-12-01T00:00:00.000Z",
};

describe("auth gateway", () => {
  beforeEach(() => jest.clearAllMocks());

  it("parses and maps a login response with an explicit no-store policy", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ user: userDto, tokens });

    const result = await loginWithPassword({ email: "a@b.test", password: "Valid@1234" });

    expect("tokens" in result && result.tokens.accessToken).toBe("access");
    expect("user" in result && result.user.id).toBe(userDto.id);
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/login", {
      cache: "no-store",
      method: "POST",
      body: JSON.stringify({ email: "a@b.test", password: "Valid@1234" }),
    });
  });

  it("registers then patches username and phone with the returned token", async () => {
    (backendFetch as jest.Mock)
      .mockResolvedValueOnce({ user: userDto, tokens })
      .mockResolvedValueOnce(userDto);

    const result = await registerUser({
      name: "Alice",
      username: "alice01",
      email: "a@b.test",
      phoneNumber: "+201090423433",
      password: "Valid@1234",
      repeatPassword: "Valid@1234",
    });

    expect("tokens" in result && result.tokens.accessToken).toBe("access");
    const calls = (backendFetch as jest.Mock).mock.calls;
    expect(calls[0][0]).toBe("/api/auth/register");
    expect(calls[0][1].body).not.toContain("username");
    expect(calls[1][0]).toBe("/api/auth/me");
    expect(calls[1][1].method).toBe("PATCH");
    expect(calls[1][1].token).toBe("access");
  });

  it("maps an MFA challenge without tokens", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({
      mfaRequired: true,
      challengeToken: "challenge-token-1234567890",
      expiresAt: "2026-01-01T00:30:00.000Z",
    });

    const result = await loginWithPassword({ email: "a@b.test", password: "Valid@1234" });
    expect("mfaRequired" in result && result.mfaRequired).toBe(true);
  });

  it("throws ContractError for malformed responses", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ user: { id: 1 }, tokens });
    await expect(
      loginWithPassword({ email: "a@b.test", password: "Valid@1234" }),
    ).rejects.toBeInstanceOf(ContractError);
  });

  it("invalidates the current-user tag with the user id", async () => {
    const { revalidateTag } = require("next/cache");
    invalidateAuth(userDto.id);
    expect(revalidateTag).toHaveBeenCalledWith("auth:me:" + userDto.id);
  });

  it("maps the session user to a domain user", async () => {
    const { requireSession } = require("@/shared/server/auth");
    (requireSession as jest.Mock).mockResolvedValue({
      ...userDto,
      emailVerifiedAt: null,
      username: null,
      bio: null,
      phone: null,
      avatarKey: null,
    });
    await expect(getViewer()).resolves.toMatchObject({ id: userDto.id });
  });

  it("preserves the backend message for password reset requests", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({
      data: null,
      message: "If the email is registered, a reset code has been sent.",
    });
    await expect(forgotPassword("a@b.test")).resolves.toBe(
      "If the email is registered, a reset code has been sent.",
    );
  });

  it("sends the refresh token when logging out", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(null);
    await logoutUser("access", "refresh-token-1234567890");
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/logout", {
      cache: "no-store",
      method: "POST",
      token: "access",
      body: JSON.stringify({ refreshToken: "refresh-token-1234567890" }),
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --runInBand tests/auth/server.test.ts`
Expected: FAIL — feature server modules do not exist.

- [ ] **Step 3: Implement server layer**

```ts
// features/auth/server/gateway.ts
import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import type { LoginInput } from "../contract/login.inputs";
import type { VerifyMfaInput } from "../contract/otp.inputs";
import type { RegisterInput } from "../contract/register.inputs";
import { toProfilePatchBody, toRegisterBody } from "../contract/register.inputs";
import {
  authenticationResultDtoSchema,
  authenticatedUserDtoSchema,
  mfaChallengeDtoSchema,
} from "../contract/session.dto";
import { toDomainUser } from "../contract/session.mapper";
import type { AuthResult, MfaChallenge } from "../domain/session";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid auth response", error);
  }
}

export async function registerUser(input: RegisterInput): Promise<AuthResult> {
  const raw = await backendFetch<unknown>("/api/auth/register", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify(toRegisterBody(input)),
  });
  const parsed = parse(authenticationResultDtoSchema, raw);

  const profile = parse(
    authenticatedUserDtoSchema,
    await backendFetch<unknown>("/api/auth/me", {
      cache: "no-store",
      method: "PATCH",
      token: parsed.tokens.accessToken,
      body: JSON.stringify(toProfilePatchBody(input)),
    }),
  );
  return { user: toDomainUser(profile), tokens: parsed.tokens };
}

export async function loginWithPassword(input: LoginInput): Promise<AuthResult | MfaChallenge> {
  const raw = await backendFetch<unknown>("/api/auth/login", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify(input),
  });
  if (typeof raw === "object" && raw !== null && "mfaRequired" in raw && raw.mfaRequired === true) {
    return parse(mfaChallengeDtoSchema, raw);
  }
  const parsed = parse(authenticationResultDtoSchema, raw);
  return { user: toDomainUser(parsed.user), tokens: parsed.tokens };
}

export async function verifyEmailCode(code: string, token: string): Promise<void> {
  await backendFetch<void>("/api/auth/email/verify", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ code }),
    token,
  });
}

export async function resendVerificationEmail(token: string): Promise<void> {
  await backendFetch<null>("/api/auth/email/resend", { cache: "no-store", method: "POST", token });
}

export async function verifyMfaCode(input: VerifyMfaInput): Promise<AuthResult> {
  const raw = await backendFetch<unknown>("/api/auth/mfa/verify", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify(input),
  });
  const parsed = parse(authenticationResultDtoSchema, raw);
  return { user: toDomainUser(parsed.user), tokens: parsed.tokens };
}

export async function forgotPassword(email: string): Promise<string | undefined> {
  const { message } = await backendFetchEnvelope<null>("/api/auth/password/forgot", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ email }),
  });
  return message;
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await backendFetch<null>("/api/auth/password/reset", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ resetToken: token, newPassword }),
  });
}

export async function logoutUser(token: string, refreshToken: string): Promise<void> {
  await backendFetch<null>("/api/auth/logout", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ refreshToken }),
  });
}

export async function exchangeOAuthCode(code: string): Promise<AuthResult> {
  const raw = await backendFetch<unknown>("/api/auth/token/grant", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ code }),
  });
  const parsed = parse(authenticationResultDtoSchema, raw);
  return { user: toDomainUser(parsed.user), tokens: parsed.tokens };
}
```

The `VerifyMfaInput` type comes directly from `../contract/otp.inputs`; no extra re-export file is needed.

Also allow the contract filename suffixes in `.eslintrc.cjs` (these are stylistic names, not boundary suppressions):

```js
"unicorn/filename-case": [
  "error",
  {
    case: "kebabCase",
    ignore: [/^index\.server\.ts$/, /\.d\.ts$/, /\.(dto|inputs|types)\.ts$/],
  },
],
```

```ts
// features/auth/server/cache.ts
import "server-only";

import { revalidateTag } from "next/cache";

export const authCache = {
  tags: { me: (userId: string) => `auth:me:${userId}` },
  ttl: { me: 60 },
} as const;

export function invalidateAuth(userId: string): void {
  revalidateTag(authCache.tags.me(userId));
}
```

```ts
// features/auth/server/queries.ts
import "server-only";

import { cache } from "react";

import { requireSession } from "@/shared/server/auth";

import { toDomainUserFromShared } from "../contract/session.mapper";
import type { SessionUser } from "../domain/session";

export const getViewer = cache(async (): Promise<SessionUser> => {
  const session = await requireSession();
  return toDomainUserFromShared(session);
});
```

```ts
// features/auth/server/commands.ts
import "server-only";

import type { LoginInput } from "../contract/login.inputs";
import type { RegisterActionInput } from "../contract/register.inputs";
import type { ForgotPasswordInput, ResetPasswordInput } from "../contract/password.inputs";
import type { OtpInput, VerifyMfaInput } from "../contract/otp.inputs";
import type { AuthResult, MfaChallenge } from "../domain/session";

import {
  exchangeOAuthCode,
  forgotPassword,
  loginWithPassword,
  logoutUser,
  registerUser,
  resetPassword,
  resendVerificationEmail,
  verifyEmailCode,
  verifyMfaCode,
} from "./gateway";

export function register(input: RegisterActionInput): Promise<AuthResult> {
  const { publicKey: _publicKey, privateKey: _privateKey, ...values } = input;
  return registerUser(values);
}

export function login(input: LoginInput): Promise<AuthResult | MfaChallenge> {
  return loginWithPassword(input);
}

export function verifyEmail(input: OtpInput, token: string): Promise<void> {
  return verifyEmailCode(input.code, token);
}

export function verifyMfa(input: VerifyMfaInput): Promise<AuthResult> {
  return verifyMfaCode(input);
}

export function resendEmail(token: string): Promise<void> {
  return resendVerificationEmail(token);
}

export function requestPasswordReset(input: ForgotPasswordInput): Promise<string | undefined> {
  return forgotPassword(input.email);
}

export function confirmPasswordReset(input: ResetPasswordInput): Promise<void> {
  return resetPassword(input.resetToken, input.newPassword);
}

export function logout(token: string, refreshToken: string): Promise<void> {
  return logoutUser(token, refreshToken);
}

export function oauthExchange(code: string): Promise<AuthResult> {
  return exchangeOAuthCode(code);
}
```

- [ ] **Step 4: Run tests and commit**

Run: `npm test -- --runInBand tests/auth/server.test.ts && npm run lint && npm run typecheck`
Expected: PASS; malformed response throws `ContractError`.
Commit: `git add features/auth tests/auth && git commit -m "feat(auth): add server gateway, cache, queries and commands"`

---

### Task 8: Add `"use server"` actions

**Files:**

- Create: `features/auth/actions/login.ts`, `register.ts`, `verification.ts`, `password.ts`, `session.ts`, `oauth.ts`
- Create: `tests/auth/actions.test.ts`

**Interfaces:**

- Consumes: command functions from Task 7, `getAccessToken`/`getRefreshToken`/`setSessionCookies`/`clearSessionCookies`, `toActionError`, `invalidateAuth`.
- Produces: `loginAction`, `registerAction`, `verifyEmailAction`, `verifyMfaAction`, `resendVerificationAction`, `forgotPasswordAction`, `resetPasswordAction`, `logoutAction`, `getViewerAction`, `exchangeOAuthCodeAction`.

- [ ] **Step 1: Write failing action tests (Review Focus #3)**

```ts
// tests/auth/actions.test.ts
jest.mock("server-only", () => ({}), { virtual: true });

jest.mock("@/features/auth/server/commands", () => ({
  login: jest.fn(),
  register: jest.fn(),
  verifyEmail: jest.fn(),
  verifyMfa: jest.fn(),
  resendEmail: jest.fn(),
  requestPasswordReset: jest.fn(),
  confirmPasswordReset: jest.fn(),
  logout: jest.fn(),
  oauthExchange: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({
  setSessionCookies: jest.fn(),
  clearSessionCookies: jest.fn(),
  requireSession: jest.fn(async () => ({ id: "u1", email: "a@b.test" })),
  getAccessToken: jest.fn(() => "access"),
  getRefreshToken: jest.fn(() => "refresh-token-1234567890"),
}));
jest.mock("@/features/auth/server/cache", () => ({ invalidateAuth: jest.fn() }));

import { loginAction } from "@/features/auth/actions/login";
import { registerAction } from "@/features/auth/actions/register";
import { HttpError } from "@/shared/lib/errors";
import { setSessionCookies } from "@/shared/server/auth";
import { invalidateAuth } from "@/features/auth/server/cache";
import { register } from "@/features/auth/server/commands";

const tokens = {
  accessToken: "access",
  refreshToken: "refresh-token-1234567890",
  tokenType: "Bearer" as const,
  expiresIn: 900,
  refreshExpiresAt: "2026-12-01T00:00:00.000Z",
};
const user = {
  id: "u1",
  email: "a@b.test",
  displayName: "A",
  emailVerifiedAt: null,
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
};

describe("auth actions", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns fieldErrors for invalid login input", async () => {
    const result = await loginAction({ email: "bad", password: "x" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.fieldErrors?.email).toHaveLength(1);
    expect(setSessionCookies).not.toHaveBeenCalled();
  });

  it("sets cookies and invalidates the tag on successful login", async () => {
    (require("@/features/auth/server/commands").login as jest.Mock).mockResolvedValue({
      user,
      tokens,
    });
    const result = await loginAction({ email: "a@b.test", password: "Valid@1234" });
    expect(result.ok).toBe(true);
    expect(setSessionCookies).toHaveBeenCalledWith(tokens);
    expect(invalidateAuth).toHaveBeenCalledWith("u1");
  });

  it("surfaces backend field validation for register (Review Focus #3)", async () => {
    (register as jest.Mock).mockRejectedValue(
      new HttpError("VALIDATION_ERROR", "Invalid request", 400, [
        {
          path: "username",
          message:
            "Username must be 5-32 lowercase letters, numbers or underscores and start with a letter",
        },
      ]),
    );
    const result = await registerAction({
      name: "Alice",
      username: "alice01",
      email: "a@b.test",
      phoneNumber: "+201090423433",
      password: "Valid@1234",
      repeatPassword: "Valid@1234",
      publicKey: "pub",
      privateKey: "priv",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.message).toBe("Invalid request");
      expect(result.error.code).toBe("VALIDATION");
      expect(result.error.fieldErrors?.username).toHaveLength(1);
    }
  });

  it("returns a typed error result for failed login", async () => {
    (require("@/features/auth/server/commands").login as jest.Mock).mockRejectedValue(
      new HttpError("INVALID_CREDENTIALS", "Email or password is incorrect", 401),
    );
    const result = await loginAction({ email: "a@b.test", password: "Valid@1234" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toBe("Email or password is incorrect");
    expect(setSessionCookies).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --runInBand tests/auth/actions.test.ts`
Expected: FAIL — action modules do not exist.

- [ ] **Step 3: Implement actions**

```ts
// features/auth/actions/login.ts
"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { setSessionCookies } from "@/shared/server/auth";

import { loginInputSchema } from "../contract/login.inputs";
import type { AuthResult, MfaChallenge } from "../domain/session";
import { invalidateAuth } from "../server/cache";
import { login } from "../server/commands";

export async function loginAction(raw: unknown): Promise<ActionResult<AuthResult | MfaChallenge>> {
  const parsed = loginInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const result = await login(parsed.data);
    if ("mfaRequired" in result) return { ok: true, data: result };

    setSessionCookies(result.tokens);
    invalidateAuth(result.user.id);
    return { ok: true, data: result };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
```

```ts
// features/auth/actions/register.ts
"use server";

import { toActionError, type ActionResult } from "@/shared/lib/action-result";
import { setSessionCookies } from "@/shared/server/auth";

import { registerActionInputSchema } from "../contract/register.inputs";
import type { AuthResult } from "../domain/session";
import { invalidateAuth } from "../server/cache";
import { register } from "../server/commands";

export async function registerAction(raw: unknown): Promise<ActionResult<AuthResult>> {
  const parsed = registerActionInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const result = await register(parsed.data);
    setSessionCookies(result.tokens);
    invalidateAuth(result.user.id);
    return { ok: true, data: result };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
```

```ts
// features/auth/actions/verification.ts
"use server";

import type { ActionResult } from "@/shared/lib/action-result";
import { getAccessToken, setSessionCookies } from "@/shared/server/auth";

import { otpInputSchema, verifyMfaInputSchema } from "../contract/otp.inputs";
import type { AuthResult } from "../domain/session";
import { invalidateAuth } from "../server/cache";
import { resendEmail, verifyEmail, verifyMfa } from "../server/commands";

export async function verifyEmailAction(raw: unknown): Promise<ActionResult<null>> {
  const accessToken = getAccessToken();
  if (!accessToken) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
  const parsed = otpInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "OTP must be 6 digits." } };
  }
  await verifyEmail(parsed.data, accessToken);
  const { requireSession } = await import("@/shared/server/auth");
  const session = await requireSession();
  invalidateAuth(session.id);
  return { ok: true, data: null };
}

export async function verifyMfaAction(raw: unknown): Promise<ActionResult<AuthResult>> {
  const parsed = verifyMfaInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "OTP must be 6 digits." } };
  }
  const result = await verifyMfa(parsed.data);
  setSessionCookies(result.tokens);
  invalidateAuth(result.user.id);
  return { ok: true, data: result };
}

export async function resendVerificationAction(): Promise<ActionResult<null>> {
  const accessToken = getAccessToken();
  if (!accessToken) return { ok: false, error: { code: "UNAUTHORIZED", message: "Login again" } };
  await resendEmail(accessToken);
  return { ok: true, data: null };
}
```

```ts
// features/auth/actions/password.ts
"use server";

import type { ActionResult } from "@/shared/lib/action-result";

import { forgotPasswordInputSchema, resetPasswordInputSchema } from "../contract/password.inputs";
import { confirmPasswordReset, requestPasswordReset } from "../server/commands";

export async function forgotPasswordAction(raw: unknown): Promise<ActionResult<string>> {
  const parsed = forgotPasswordInputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid email" } };
  }
  const message = (await requestPasswordReset(parsed.data)) ?? "Check your email for a reset link";
  return { ok: true, data: message };
}

export async function resetPasswordAction(raw: unknown): Promise<ActionResult<string>> {
  const parsed = resetPasswordInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }
  const message = (await confirmPasswordReset(parsed.data)) ?? "Password updated";
  return { ok: true, data: message };
}
```

```ts
// features/auth/actions/session.ts
"use server";

import type { ActionResult } from "@/shared/lib/action-result";
import {
  clearSessionCookies,
  getAccessToken,
  getRefreshToken,
  requireSession,
} from "@/shared/server/auth";

import type { SessionUser } from "../domain/session";
import { logout } from "../server/commands";

export async function getViewerAction(): Promise<ActionResult<SessionUser>> {
  const session = await requireSession();
  return { ok: true, data: session };
}

export async function logoutAction(): Promise<ActionResult<null>> {
  const accessToken = getAccessToken();
  const refreshToken = getRefreshToken();
  if (accessToken && refreshToken) await logout(accessToken, refreshToken);
  clearSessionCookies();
  return { ok: true, data: null };
}
```

```ts
// features/auth/actions/oauth.ts
"use server";

import type { ActionResult } from "@/shared/lib/action-result";
import { setSessionCookies } from "@/shared/server/auth";

import type { AuthResult } from "../domain/session";
import { invalidateAuth } from "../server/cache";
import { oauthExchange } from "../server/commands";

export async function exchangeOAuthCodeAction(code: string): Promise<ActionResult<AuthResult>> {
  if (!code || code.length < 20) {
    return { ok: false, error: { code: "VALIDATION", message: "Invalid OAuth code" } };
  }
  const result = await oauthExchange(code);
  setSessionCookies(result.tokens);
  invalidateAuth(result.user.id);
  return { ok: true, data: result };
}
```

- [ ] **Step 4: Run tests and commit**

Run: `npm test -- --runInBand tests/auth/actions.test.ts && npm run lint && npm run typecheck`
Expected: PASS.
Commit: `git add features/auth tests/auth && git commit -m "feat(auth): add server actions for auth flows"`

---

### Task 9: Build `features/auth/client` hooks, store and form resolvers

**Files:**

- Create: `features/auth/client/otp-store.ts`, `features/auth/client/forms.ts`, `features/auth/client/use-login.ts`, `use-register.ts`, `use-verification.ts`, `use-password-reset.ts`
- Create: `tests/auth/client-hooks.test.ts`

**Interfaces:**

- Consumes: actions from Task 8, `generateKeyPair` from `shared/client/keys`, contract input types.
- Produces: `useOtpStore`, `loginResolver`, `registerResolver`, `forgetResolver`, `resetResolver`, `LoginFormValues`, `SignupFormValues`, `ForgetPasswordFormValues`, `ResetPasswordFormValues`, `useLogin()`, `useRegister()`, `useVerification()`, `usePasswordReset()`.

- [ ] **Step 1: Write failing hook tests (Review Focus #2)**

```ts
// tests/auth/client-hooks.test.ts
jest.mock("@/features/auth/actions/login", () => ({ loginAction: jest.fn() }));
jest.mock("@/features/auth/actions/verification", () => ({
  verifyEmailAction: jest.fn(),
  verifyMfaAction: jest.fn(),
}));
jest.mock("@/features/auth/actions/register", () => ({ registerAction: jest.fn() }));
jest.mock("@/shared/client/keys", () => ({
  generateKeyPair: jest.fn(async () => ({ publicKey: "pub", privateKey: "priv" })),
}));

import { loginAction } from "@/features/auth/actions/login";
import { registerAction } from "@/features/auth/actions/register";
import { verifyMfaAction } from "@/features/auth/actions/verification";
import { useLogin } from "@/features/auth/client/use-login";
import { useRegister } from "@/features/auth/client/use-register";
import { useVerification } from "@/features/auth/client/use-verification";
import { useOtpStore } from "@/features/auth/client/otp-store";
import { renderHook, act } from "@testing-library/react";

describe("auth client hooks", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useOtpStore.getState().cleanOTPContext();
  });

  it("stores an MFA challenge instead of setting a session (Review Focus #2)", async () => {
    (loginAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: {
        mfaRequired: true,
        challengeToken: "challenge-token-1234567890",
        expiresAt: "2026-01-01T00:30:00.000Z",
      },
    });
    const { result } = renderHook(() => useLogin());
    let response: Awaited<ReturnType<ReturnType<typeof useLogin>>> | undefined;
    await act(async () => {
      response = await result.current({ email: "a@b.test", password: "Valid@1234" });
    });
    expect("mfaRequired" in response!.data!).toBe(true);
    expect(useOtpStore.getState().OTPContext).toBe("mfa");
    expect(useOtpStore.getState().challengeToken).toBe("challenge-token-1234567890");
  });

  it("routes OTP submission to mfa verify for an MFA challenge", async () => {
    (verifyMfaAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    useOtpStore.getState().setOTPContext("mfa", "a@b.test", "challenge-token-1234567890");
    const { result } = renderHook(() => useVerification());
    await act(async () => {
      await result.current.submit("123456");
    });
    expect(verifyMfaAction).toHaveBeenCalledWith({
      challengeToken: "challenge-token-1234567890",
      code: "123456",
    });
  });

  it("generates keys in the browser and sends them with signup values", async () => {
    (registerAction as jest.Mock).mockResolvedValue({ ok: true, data: { id: "u1" } });
    const { result } = renderHook(() => useRegister());
    await act(async () => {
      await result.current({
        name: "Alice",
        username: "alice01",
        email: "a@b.test",
        phoneNumber: "+201090423433",
        password: "Valid@1234",
        repeatPassword: "Valid@1234",
      });
    });
    expect(registerAction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Alice",
        publicKey: "pub",
        privateKey: "priv",
      }),
    );
    expect(sessionStorage.getItem("key")).toBe("priv");
    expect(useOtpStore.getState().OTPContext).toBe("verifyAccount");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --runInBand tests/auth/client-hooks.test.ts`
Expected: FAIL — client modules do not exist.

- [ ] **Step 3: Implement client store and resolvers**

```ts
// features/auth/client/otp-store.ts
"use client";

import { create } from "zustand";

type OtpContextType = "verifyAccount" | "resetPassword" | "mfa" | "";
type OtpState = {
  email: string;
  OTPContext: OtpContextType;
  challengeToken: string | null;
  setOTPContext: (context: OtpContextType, email: string, challengeToken?: string) => void;
  cleanOTPContext: () => void;
};

export const useOtpStore = create<OtpState>((set) => ({
  email: "",
  OTPContext: "",
  challengeToken: null,
  setOTPContext: (context, email, challengeToken) =>
    set({ OTPContext: context, email, challengeToken: challengeToken ?? null }),
  cleanOTPContext: () => set({ email: "", OTPContext: "", challengeToken: null }),
}));
```

```ts
// features/auth/client/forms.ts
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { loginInputSchema } from "../contract/login.inputs";
import { registerInputSchema } from "../contract/register.inputs";

// UI-only schemas preserve the existing validation copy. The contract schemas still
// validate the values sent to actions after the reset container maps form fields.
const forgetFormSchema = z.object({
  email: z.string().email("Please enter a valid email address"),
});

const resetFormSchema = z
  .object({
    password: z.string().min(8, { message: "Password must be at least 8 characters long" }),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginResolver = zodResolver(loginInputSchema);
export const registerResolver = zodResolver(registerInputSchema);
export const forgetResolver = zodResolver(forgetFormSchema);
export const resetResolver = zodResolver(resetFormSchema);

export type LoginFormValues = z.infer<typeof loginInputSchema>;
export type SignupFormValues = z.infer<typeof registerInputSchema>;
export type ForgetPasswordFormValues = z.infer<typeof forgetFormSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetFormSchema>;
```

- [ ] **Step 4: Implement hooks**

```ts
// features/auth/client/use-login.ts
"use client";

import { loginAction } from "../actions/login";
import type { AuthResult, MfaChallenge } from "../domain/session";
import type { ActionResult } from "@/shared/lib/action-result";

import { useOtpStore } from "./otp-store";

type LoginSubmit = (values: {
  email: string;
  password: string;
}) => Promise<ActionResult<AuthResult | MfaChallenge>>;

export function useLogin(): LoginSubmit {
  const setOTPContext = useOtpStore((state) => state.setOTPContext);

  return async (values) => {
    const result = await loginAction(values);
    if (result.ok && "mfaRequired" in result.data) {
      setOTPContext("mfa", values.email, result.data.challengeToken);
    }
    return result;
  };
}
```

```ts
// features/auth/client/use-register.ts
"use client";

import { generateKeyPair } from "@/shared/client/keys";

import { registerAction } from "../actions/register";
import type { RegisterInput } from "../contract/register.inputs";
import type { AuthResult } from "../domain/session";
import type { ActionResult } from "@/shared/lib/action-result";

import { useOtpStore } from "./otp-store";

type RegisterSubmit = (values: RegisterInput) => Promise<ActionResult<AuthResult>>;

export function useRegister(): RegisterSubmit {
  const setOTPContext = useOtpStore((state) => state.setOTPContext);

  return async (values) => {
    const keys = await generateKeyPair();
    sessionStorage.setItem("key", keys.privateKey);
    const result = await registerAction({ ...values, ...keys });
    if (result.ok) setOTPContext("verifyAccount", values.email);
    return result;
  };
}
```

```ts
// features/auth/client/use-verification.ts
"use client";

import type { ActionResult } from "@/shared/lib/action-result";

import {
  resendVerificationAction,
  verifyEmailAction,
  verifyMfaAction,
} from "../actions/verification";

import { useOtpStore } from "./otp-store";

type VerificationApi = {
  submit: (code: string) => Promise<ActionResult<unknown>>;
  resend: () => Promise<ActionResult<null>>;
};

export function useVerification(): VerificationApi {
  const { OTPContext, email, challengeToken } = useOtpStore();

  return {
    async submit(code) {
      if (OTPContext === "mfa" && challengeToken) {
        return verifyMfaAction({ challengeToken, code });
      }
      return verifyEmailAction({ code });
    },
    async resend() {
      if (OTPContext === "verifyAccount") return resendVerificationAction();
      return { ok: true, data: null };
    },
  };
}
```

```ts
// features/auth/client/use-password-reset.ts
"use client";

import type { ActionResult } from "@/shared/lib/action-result";

import { forgotPasswordAction } from "../actions/password";
import { resetPasswordAction } from "../actions/password";

export function usePasswordReset() {
  return {
    async forgot(email: string): Promise<ActionResult<string>> {
      return forgotPasswordAction({ email });
    },
    async reset(resetToken: string, newPassword: string): Promise<ActionResult<string>> {
      return resetPasswordAction({ resetToken, newPassword });
    },
  };
}
```

- [ ] **Step 5: Run tests and commit**

Run: `npm test -- --runInBand tests/auth/client-hooks.test.ts && npm run lint && npm run typecheck`
Expected: PASS.
Commit: `git add features/auth tests/auth && git commit -m "feat(auth): add client hooks and OTP store"`

---

### Task 10: Move UI into components/containers, wire routes, middleware and OAuth callback

**Files:**

- Move: `components/Auth/*` → `features/auth/ui/components/*`
- Create: `features/auth/ui/containers/login-form-container.tsx`, `signup-form-container.tsx`, `verification-container.tsx`, `forget-password-container.tsx`, `reset-password-container.tsx`
- Create: `features/auth/ui/components/verification-page.tsx`
- Create: `features/auth/index.ts`, `features/auth/index.server.ts`
- Modify: `app/(auth)/login/page.tsx`, `app/(auth)/signup/page.tsx`, `app/(auth)/verification/page.tsx`, `app/(auth)/forget-password/page.tsx`, `app/(auth)/reset-password/page.tsx`, `app/page.tsx`, `middleware.ts`
- Create: `app/api/auth/oauth/callback/route.ts`
- Delete: `auth.ts`, `utils/Oauth.ts`
- Create: `tests/auth/middleware.test.ts`, `tests/auth/ui-containers.test.tsx`, `tests/auth/home-hydration.test.tsx`
- Move: `tests/auth/characterization.test.tsx` → `features/auth/__tests__/characterization.test.tsx` and update imports

**Interfaces:**

- Consumes: all client hooks and actions from Tasks 8–9, `publicConfig`.
- Produces: public API `@/features/auth`, `@/features/auth/index.server`, and unchanged rendered auth UI.

- [ ] **Step 1: Move component files (JSX untouched)**

```bash
mkdir -p features/auth/ui/components features/auth/ui/containers features/auth/__tests__
git mv components/Auth/LoginForm.tsx features/auth/ui/components/login-form.tsx
git mv components/Auth/SignUpForm.tsx features/auth/ui/components/signup-form.tsx
git mv components/Auth/ForgetPasswordForm.tsx features/auth/ui/components/forget-password-form.tsx
git mv components/Auth/ResetPasswordForm.tsx features/auth/ui/components/reset-password-form.tsx
git mv components/Auth/Oauth.tsx features/auth/ui/components/oauth.tsx
git mv components/Auth/InputField.tsx features/auth/ui/components/input-field.tsx
git mv components/Auth/PhoneNumber.tsx features/auth/ui/components/phone-number.tsx
git mv components/Auth/FormLoading.tsx features/auth/ui/components/form-loading.tsx
git mv tests/auth/characterization.test.tsx features/auth/__tests__/characterization.test.tsx
```

Fix only import paths in moved files. In `login-form.tsx` and `signup-form.tsx`, change the logo import from `"../../public/images/logo.jpg"` to `"../../../../public/images/logo.jpg"`. In `input-field.tsx`, `phone-number.tsx` and `form-loading.tsx`, change `export default <Name>;` to `export { <Name> };` and update the imports in the moved components. Every file in `features/` must use a named export.

- [ ] **Step 2: Convert presentational components to props-in/callbacks-out**

For `features/auth/ui/components/login-form.tsx`, replace lines 1–79 (imports, schema, `useForm`, handlers) with this block and keep the JSX return block unchanged:

```tsx
import Image from "next/image";
import type React from "react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";

import type { LoginInput } from "../../contract/login.inputs";
import { EyeIcon, EyeOffIcon } from "@/shared/ui/auth-icons";

import logo from "../../../../public/images/logo.jpg";

type LoginFormProps = {
  children: React.ReactNode;
  register: UseFormRegister<LoginInput>;
  errors: FieldErrors<LoginInput> & { root?: { message?: string } };
  isSubmitting: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  onForgotPassword: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onSignup: (event: React.MouseEvent<HTMLButtonElement>) => void;
};

export function LoginForm({
  children,
  register,
  errors,
  isSubmitting,
  onSubmit,
  onForgotPassword,
  onSignup,
}: LoginFormProps) {
```

In the same file, replace these three handler expressions inside the unchanged JSX:

- `onSubmit={handleSubmit(onSubmit)}` → `onSubmit={onSubmit}`; the container passes the `handleSubmit(...)` result.
- `onClick={(event) => handleForgetPassword(event)}` → `onClick={onForgotPassword}`.
- `onClick={(event) => handleSignup(event)}` → `onClick={onSignup}`.

Change the final line from `export default LoginForm;` to `export { LoginForm };`. Do not edit any `className`, `data-test`, `data-testid`, label or text.

For `signup-form.tsx`, apply the same treatment: remove `useForm`/`zodResolver`/`generateKeyPair`/`useOTPContext`/`useRouter`/`toast` and the `onSubmit` body; add props:

```tsx
type SignUpFormProps = {
  children: React.ReactNode;
  control: Control<SignupFormValues>;
  register: UseFormRegister<SignupFormValues>;
  errors: FieldErrors<SignupFormValues> & { root?: { message?: string } };
  firstError: [string, unknown] | undefined;
  isSubmitting: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  onLogin: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};
```

where `SignupFormValues` is exported from `features/auth/client/forms.ts` as `z.infer<typeof registerInputSchema>`; change every `data-testid="root-error"` duplication in JSX to keep exactly the original markup (including the duplicated root error block at lines 265–284). Replace `handleLogin` with `onLogin`, change `onSubmit={handleSubmit(onSubmit)}` to `onSubmit={onSubmit}`, and export as named `SignUpForm`.

For `forget-password-form.tsx` and `reset-password-form.tsx`, remove `useForm`, zod schemas and service calls; accept `register`, `errors`, `isSubmitting` and `onSubmit: React.FormEventHandler<HTMLFormElement>` props plus `onBackToLogin: (event: React.MouseEvent<HTMLAnchorElement>) => void` for the anchor in the forget form. Change `onSubmit={handleSubmit(onSubmit)}` to `onSubmit={onSubmit}` and `onClick` of the back-to-login anchor to `onBackToLogin`. Keep all JSX unchanged. Export named `ForgetPasswordForm` and `ResetPasswordForm`.

For `oauth.tsx`, declare `type OAuthProps = { operation: "Login" | "Sign up" };` locally, import `{ GitHubIcon, GoogleIcon }` from `@/shared/ui/auth-icons` and `publicConfig` from `@/shared/config/env`, keep the original JSX including both icon children, and change only the two href expressions:

```tsx
href={`${publicConfig.apiBaseUrl}/api/auth/oauth/google`}
href={`${publicConfig.apiBaseUrl}/api/auth/oauth/github`}
```

Change `export default Oauth;` to `export { Oauth };`. Do not import `../../types/auth`; that is a legacy boundary violation.

- [ ] **Step 3: Add the OTP presentational component**

Move the JSX from `app/(auth)/verification/page.tsx:72-126` verbatim into `features/auth/ui/components/verification-page.tsx`. Keep the `OTPDigits` construction from lines 25-32 unchanged except `handleUpdateOTP` → `onOtpChange` so the six `InputOTPSlot` elements stay byte-for-byte identical. Replace only these expressions: `otp` → prop `otp`, `setOTP(newOTP)` → `onOtpChange(newOTP)`, the `errors.root` block → `rootError` with the same `className` and `data-testid="root-error"`, `onClick={handleVerifyOTP}` → `onClick={onVerify}`, `onClick={handleResendOTP}` → `onClick={onResend}`, `isSubmitting` → prop, `email` → prop. Import `Button`, `InputOTP`, `InputOTPGroup` and `InputOTPSlot` from `@/shared/ui/*`, keep `Image` from `next/image`, and import no service, store or router. Use this signature:

```tsx
type VerificationPageProps = {
  otp: string;
  email: string;
  isSubmitting: boolean;
  rootError?: string;
  onOtpChange: (next: string) => void;
  onVerify: () => void;
  onResend: () => void;
};
```

Export as named `VerificationPage`. Keep every Tailwind class and the `InputOTP`/`OTPDigits` markup unchanged.

- [ ] **Step 4: Write failing container tests**

```tsx
// tests/auth/ui-containers.test.tsx
jest.mock("@/features/auth/client/use-login", () => ({ useLogin: jest.fn() }));
jest.mock("@/features/auth/client/use-register", () => ({ useRegister: jest.fn() }));
jest.mock("@/features/auth/client/use-verification", () => ({ useVerification: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}));

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter, useSearchParams } from "next/navigation";
import { useLogin } from "@/features/auth/client/use-login";
import { useVerification } from "@/features/auth/client/use-verification";
import { useOtpStore } from "@/features/auth/client/otp-store";
import { LoginFormContainer } from "@/features/auth/ui/containers/login-form-container";
import { VerificationContainer } from "@/features/auth/ui/containers/verification-container";

describe("auth containers", () => {
  const push = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push });
    useOtpStore.getState().cleanOTPContext();
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
    (useVerification as jest.Mock).mockReturnValue({
      submit: jest.fn(async () => ({ ok: true, data: null })),
      resend: jest.fn(async () => ({ ok: true, data: null })),
    });
  });

  it("routes to /verification on an MFA challenge (Review Focus #2)", async () => {
    (useLogin as jest.Mock).mockReturnValue(
      jest.fn(async () => ({
        ok: true,
        data: { mfaRequired: true, challengeToken: "c", expiresAt: "e" },
      }))
    );
    render(<LoginFormContainer={<div data-testid="oauth-child" />} />);
    expect(screen.getByTestId("email")).toBeInTheDocument();
    await userEvent.type(screen.getByTestId("email"), "a@b.test");
    await userEvent.type(screen.getByTestId("password"), "Valid@1234");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByTestId("oauth-child")).toBeInTheDocument();
    expect(push).toHaveBeenCalledWith("/verification");
  });

  it("renders the same root error element on failed login", async () => {
    (useLogin as jest.Mock).mockReturnValue(
      jest.fn(async () => ({ ok: false, error: { code: "HTTP_ERROR", message: "Bad credentials" } }))
    );
    render(<LoginFormContainer={<span />} />);
    await userEvent.type(screen.getByTestId("email"), "a@b.test");
    await userEvent.type(screen.getByTestId("password"), "Valid@1234");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByTestId("root-error")).toHaveTextContent("Bad credentials");
  });

  it("seeds an OAuth MFA challenge from ?challenge= (Review Focus #2)", async () => {
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams("challenge=challenge-token-1234567890")
    );
    render(<VerificationContainer />);
    expect(useOtpStore.getState().OTPContext).toBe("mfa");
    expect(useOtpStore.getState().challengeToken).toBe("challenge-token-1234567890");
    expect(screen.getByRole("button", { name: "Verify" })).toBeInTheDocument();
  });

  it("keeps OTP validation feedback in the root-error element", async () => {
    render(<VerificationContainer />);
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByTestId("root-error")).toHaveTextContent("OTP must be 6 digits.");
  });
});
```

- [ ] **Step 5: Implement containers and wire pages**

```tsx
// features/auth/ui/containers/login-form-container.tsx
"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import type React from "react";

import { loginResolver, type LoginFormValues } from "../../client/forms";
import { useLogin } from "../../client/use-login";
import { LoginForm } from "../components/login-form";

export function LoginFormContainer({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const submitLogin = useLogin();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    defaultValues: { email: "", password: "" },
    resolver: loginResolver,
  });

  return (
    <LoginForm
      children={children}
      register={register}
      errors={errors}
      isSubmitting={isSubmitting}
      onForgotPassword={(event) => {
        event.preventDefault();
        router.push("/forget-password");
      }}
      onSignup={(event) => {
        event.preventDefault();
        router.push("/signup");
      }}
      onSubmit={handleSubmit(async (values) => {
        const result = await submitLogin(values);
        if (!result.ok) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        router.push("mfaRequired" in result.data ? "/verification" : "/");
      })}
    />
  );
}
```

`LoginFormValues`, `SignupFormValues`, `ForgetPasswordFormValues` and `ResetPasswordFormValues` are already exported from `features/auth/client/forms.ts` (Task 9); do not redefine them.

```tsx
// features/auth/ui/containers/signup-form-container.tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import type React from "react";

import { registerResolver, type SignupFormValues } from "../../client/forms";
import { useRegister } from "../../client/use-register";
import { SignUpForm } from "../components/signup-form";

export function SignUpFormContainer({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const submit = useRegister();
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: registerResolver,
    defaultValues: {
      name: "",
      username: "",
      email: "",
      phoneNumber: "",
      password: "",
      repeatPassword: "",
    },
    shouldFocusError: true,
  });

  useEffect(() => {
    document.getElementById("name")?.focus();
  }, []);

  return (
    <SignUpForm
      children={children}
      control={control}
      register={register}
      errors={errors}
      firstError={Object.entries(errors)[0]}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit(async (values) => {
        const result = await submit(values);
        if (!result.ok) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        router.push("/verification");
      })}
      onLogin={(event) => {
        event.preventDefault();
        router.push("/login");
      }}
    />
  );
}
```

```tsx
// features/auth/ui/containers/forget-password-container.tsx
"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "@/shared/ui/use-toast";

import { forgetResolver, type ForgetPasswordFormValues } from "../../client/forms";
import { usePasswordReset } from "../../client/use-password-reset";
import { ForgetPasswordForm } from "../components/forget-password-form";

export function ForgetPasswordContainer() {
  const router = useRouter();
  const { forgot } = usePasswordReset();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgetPasswordFormValues>({ resolver: forgetResolver });

  return (
    <ForgetPasswordForm
      register={register}
      errors={errors}
      isSubmitting={false}
      onSubmit={handleSubmit(async ({ email }) => {
        const result = await forgot(email);
        if (!result.ok) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        toast({ title: "Reset Password", description: result.data, duration: 5000 });
      })}
      onBackToLogin={(event) => {
        event.preventDefault();
        router.push("/login");
      }}
    />
  );
}
```

```tsx
// features/auth/ui/containers/reset-password-container.tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "@/shared/ui/use-toast";

import { resetResolver, type ResetPasswordFormValues } from "../../client/forms";
import { usePasswordReset } from "../../client/use-password-reset";
import { ResetPasswordForm } from "../components/reset-password-form";

export function ResetPasswordContainer() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { reset } = usePasswordReset();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({ resolver: resetResolver });

  return (
    <ResetPasswordForm
      register={register}
      errors={errors}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit(async ({ password }) => {
        const result = await reset(searchParams.get("token") ?? "", password);
        if (!result.ok) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        toast({
          title: "You have Now New password ",
          description: "Password updated",
          duration: 1500,
        });
        setTimeout(() => router.push("/login"), 1750);
      })}
    />
  );
}
```

```tsx
// features/auth/ui/containers/verification-container.tsx
"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";

import { useOtpStore } from "../../client/otp-store";
import { useVerification } from "../../client/use-verification";
import { VerificationPage } from "../components/verification-page";

export function VerificationContainer() {
  const [otp, setOtp] = useState("");
  const challenge = useSearchParams().get("challenge");
  const { setOTPContext, cleanOTPContext, email } = useOtpStore();
  const verification = useVerification();
  const router = useRouter();
  const {
    setError,
    formState: { errors, isSubmitting },
  } = useForm();

  useEffect(() => {
    if (challenge) setOTPContext("mfa", "", challenge);
  }, [challenge, setOTPContext]);

  const rootError = typeof errors.root?.message === "string" ? errors.root.message : undefined;

  return (
    <VerificationPage
      otp={otp}
      email={email}
      isSubmitting={isSubmitting}
      rootError={rootError}
      onOtpChange={setOtp}
      onVerify={async () => {
        if (otp.length !== 6) {
          setError("root", { type: "manual", message: "OTP must be 6 digits." });
          return;
        }
        const result = await verification.submit(otp);
        if (!result.ok) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        cleanOTPContext();
        router.push("/");
      }}
      onResend={() => {
        void verification.resend();
      }}
    />
  );
}
```

Replace the five auth page files with thin renders:

```tsx
// app/(auth)/login/page.tsx
import { LoginFormContainer, Oauth } from "@/features/auth";

export default function Login() {
  return (
    <LoginFormContainer>
      <Oauth operation="Login" />
    </LoginFormContainer>
  );
}
```

Apply the same pattern for `signup/page.tsx` (`SignUpFormContainer` + `Oauth operation="Sign up"`), `verification/page.tsx` (`VerificationContainer`), `forget-password/page.tsx` (`ForgetPasswordContainer`) and `reset-password/page.tsx` (`ResetPasswordContainer`). Keep any surrounding markup from the original pages unchanged.

- [ ] **Step 6: Update home hydration, middleware and OAuth callback (Review Focus #5)**

In `app/page.tsx`, replace `getWhoAmI` with the real session action while keeping all JSX and local UI state unchanged:

```tsx
import { getViewerAction } from "@/features/auth";
import { useWhoAmI } from "@/store/user";

// inside the existing component, replacing getUser:
const getUser = async () => {
  const result = await getViewerAction();
  if (!result.ok) {
    router.push("/login");
    return;
  }
  setWhoAmI({
    user: {
      id: result.data.id as unknown as number,
      userType: "user",
    },
  });
};
```

The cast is a transitional boundary marker: backend ids are UUID strings and legacy numeric consumers are migrated in later feature slices; no `Number()` conversion is introduced here.

Replace `middleware.ts` with:

```ts
import { NextRequest, NextResponse } from "next/server";

const PUBLIC_ROUTES = new Set([
  "/login",
  "/signup",
  "/verification",
  "/forget-password",
  "/reset-password",
]);

function isRouteMatched(pathname: string, routes: Set<string>): boolean {
  return routes.has(pathname);
}

export function middleware(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get("access_token")?.value);
  if (!hasSession) {
    if (isRouteMatched(request.nextUrl.pathname, PUBLIC_ROUTES)) return NextResponse.next();
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (isRouteMatched(request.nextUrl.pathname, PUBLIC_ROUTES)) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
```

```ts
// app/api/auth/oauth/callback/route.ts
import { NextResponse } from "next/server";

import { exchangeOAuthCodeAction } from "@/features/auth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return NextResponse.redirect(new URL("/login?error=oauth", url.origin));

  const result = await exchangeOAuthCodeAction(code);
  if (!result.ok) return NextResponse.redirect(new URL("/login?error=oauth", url.origin));
  return NextResponse.redirect(new URL("/", url.origin));
}
```

```ts
// tests/auth/middleware.test.ts
import { NextRequest } from "next/server";

import { middleware } from "@/middleware";

function request(path: string, cookies: Record<string, string> = {}) {
  const req = new NextRequest(new URL(path, "http://localhost:3000"));
  for (const [name, value] of Object.entries(cookies)) req.cookies.set(name, value);
  return req;
}

describe("middleware", () => {
  it("redirects anonymous users to /login", () => {
    expect(middleware(request("/"))?.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("allows public routes without a cookie", () => {
    expect(middleware(request("/login"))?.headers.get("location")).toBeNull();
  });

  it("redirects authenticated users away from /login", () => {
    expect(middleware(request("/login", { access_token: "access" }))?.headers.get("location")).toBe(
      "http://localhost:3000/",
    );
  });

  it("does not treat /login-extra as a public route", () => {
    expect(middleware(request("/login-extra"))?.headers.get("location")).toBe(
      "http://localhost:3000/login",
    );
  });
});
```

```tsx
// tests/auth/home-hydration.test.tsx
jest.mock("@/features/auth", () => ({ getViewerAction: jest.fn() }));
jest.mock("@/store/user", () => ({ useWhoAmI: jest.fn() }));
jest.mock("next/navigation", () => ({ useRouter: jest.fn(() => ({ push: jest.fn() })) }));
jest.mock("@/components/Chats/ChatRoom", () => () => null);
jest.mock("@/components/Chats/Message/MessageLoading", () => () => null);
jest.mock("@/components/Contacts/ContactsSideBar", () => () => null);
jest.mock("@/components/GlobalSearch/GlobalSearchSideBar", () => () => null);
jest.mock("@/components/Settings/Settings", () => () => null);
jest.mock("@/components/SideBar/SideBar", () => () => null);

import { render, waitFor } from "@testing-library/react";

import Home from "@/app/page";
import { getViewerAction } from "@/features/auth";
import { useWhoAmI } from "@/store/user";

describe("home hydration", () => {
  it("writes the UUID string into the legacy store unchanged (Review Focus #5)", async () => {
    const id = "01954c80-7c3a-7f42-9c2e-3f1c9d4a7b60";
    (getViewerAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { id, email: "a@b.test" },
    });
    const setWhoAmI = jest.fn();
    (useWhoAmI as jest.Mock).mockReturnValue({ user: null, setWhoAmI });

    render(<Home />);

    await waitFor(() => expect(setWhoAmI).toHaveBeenCalledWith({ user: { id, userType: "user" } }));
  });
});
```

- [ ] **Step 7: Define public APIs and delete dead OAuth/next-auth files**

```ts
// features/auth/index.ts
export { Oauth } from "./ui/components/oauth";
export { LoginForm } from "./ui/components/login-form";
export { SignUpForm } from "./ui/components/signup-form";
export { ForgetPasswordForm } from "./ui/components/forget-password-form";
export { ResetPasswordForm } from "./ui/components/reset-password-form";
export { VerificationPage } from "./ui/components/verification-page";

export { LoginFormContainer } from "./ui/containers/login-form-container";
export { SignUpFormContainer } from "./ui/containers/signup-form-container";
export { ForgetPasswordContainer } from "./ui/containers/forget-password-container";
export { ResetPasswordContainer } from "./ui/containers/reset-password-container";
export { VerificationContainer } from "./ui/containers/verification-container";

export { useLogin } from "./client/use-login";
export { useRegister } from "./client/use-register";
export { useVerification } from "./client/use-verification";
export { usePasswordReset } from "./client/use-password-reset";
export { useOtpStore } from "./client/otp-store";

export { loginAction } from "./actions/login";
export { registerAction } from "./actions/register";
export {
  verifyEmailAction,
  verifyMfaAction,
  resendVerificationAction,
} from "./actions/verification";
export { forgotPasswordAction, resetPasswordAction } from "./actions/password";
export { getViewerAction, logoutAction } from "./actions/session";
export { exchangeOAuthCodeAction } from "./actions/oauth";

export type { AuthResult, MfaChallenge, SessionUser } from "./domain/session";
export type { LoginInput } from "./contract/login.inputs";
export type { RegisterInput } from "./contract/register.inputs";
```

```ts
// features/auth/index.server.ts
export { getViewer } from "./server/queries";
export { authCache, invalidateAuth } from "./server/cache";
export { exchangeOAuthCode } from "./server/gateway";
```

```bash
git rm auth.ts utils/Oauth.ts
```

Update `features/auth/__tests__/characterization.test.tsx` to keep the same assertions but render the public containers from `@/features/auth`: `LoginFormContainer` with `<Oauth operation="Login" />`, `SignUpFormContainer` with `<Oauth operation="Sign up" />`, `ForgetPasswordContainer` and `ResetPasswordContainer`. Mock `@/features/auth/client/use-login`, `use-register`, `use-password-reset`, `@/shared/client/keys`, `@/shared/ui/use-toast` and `next/navigation` so no backend call is made. Keep every `data-testid`, button name and visible string identical; only the two signup validation messages described in spec §11 may differ.

- [ ] **Step 8: Run all verification and commit**

Run: `npm test -- --runInBand && npm run lint && npm run typecheck && npm run format:check`
Expected: PASS. If `format:check` reports files, run `npm run format` and re-check. React hooks exhaustive-deps errors are fixed by restructuring the containers, never by disabling the rule.
Commit: `git add . && git commit -m "feat(auth): migrate auth UI to real backend with unchanged markup"`

---

### Task 11: Final verification, docs and boundary audit

**Files:**

- Modify: `README.md`
- Verify: all `features/` and `shared/` files

**Interfaces:**

- Consumes: everything from Tasks 1–10.
- Produces: documented setup and a clean lint/typecheck/test run for this slice.

- [ ] **Step 1: Add setup documentation**

Add this section to `README.md`:

```md
## Backend integration (auth slice)

- Copy `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` into `.env.local`.
- Start the backend from `../backend` on port 4000. Set `APP_ORIGIN=http://localhost:3000` (or include it in `APP_ORIGINS`) so CORS allows the Next origin.
- Keep `CAPTCHA_ENABLED=false` for this slice; the UI has no captcha widget yet.
- For social login, configure the backend OAuth provider credentials and `OAUTH_SUCCESS_REDIRECT=http://localhost:3000/api/auth/oauth/callback`.
- Access and refresh tokens live in httpOnly cookies named `access_token` and `refresh_token`; browser code never reads them.
- Backend register requires a 12–128 character password and a 5–32 character lowercase username; login requires at least 8 characters.
- For MFA-enabled social logins, set `OAUTH_MFA_REDIRECT=http://localhost:3000/verification`; the verification container seeds its OTP context from `?challenge=`.
- `POST /api/auth/password/reset` returns 204, so the reset toast uses the fixed description `Password updated`.
```

- [ ] **Step 2: Audit boundaries and shapes**

```bash
grep -r 'NEXT_SERVER_IP\|api/v1\|connect\.sid\|user_type\|blockerID=1\|console\.log' features shared app middleware.ts --include='*.ts' --include='*.tsx' || true
grep -r 'from "@/services\|from "@/store\|from "@/hooks\|from "@/components/Auth\|from "@/lib/' features shared --include='*.ts' --include='*.tsx' || true
grep -r 'backendFetch' features --include='*.ts' --include='*.tsx'
```

Expected: no `/api/v1`, no `connect.sid`, no `user_type`, no `blockerID=1`, no secret logging in `features/` or `shared/`; every `backendFetch` call site includes `cache: "no-store"` or a `{ revalidate, tags }` policy; no feature/shared imports of legacy folders.

- [ ] **Step 3: Verify architecture rules**

```bash
npm run lint
npx tsc --noEmit
npm test -- --runInBand
```

Expected: all pass. Confirm by inspection that `features/auth/index.ts` contains no `server/` or `ui/screens` exports, every `features/auth/server/*.ts` starts with `import "server-only"`, and every `features/auth/actions/*.ts` starts with `"use server"`.

- [ ] **Step 4: Confirm DOM parity**

Run: `npm test -- --runInBand features/auth/__tests__/characterization.test.tsx`
Expected: PASS with the same assertions written in Task 1. Report any intentional text difference: only the two signup validation messages described in spec §11.

- [ ] **Step 5: Commit**

```bash
git add README.md && git commit -m "docs: document backend auth integration setup"
```

---

## Handoff notes for remaining features (not part of this plan's execution)

The spec's §8 playbook is the checklist for `contacts`, `chats`, `settings`, `groups`, `channels`, `stories`, `admin`, `media` and `notifications`. Start each with characterization tests, then `domain` → `contract` → `server`/`actions` → `client` → UI split. The next highest-priority slice is `chats`: replace the disconnected socket transport with a polling transport backed by `GET /api/chats/:chatId/messages?limit=30&cursor=...`, and convert the legacy numeric chat/message ids to UUID domain types at the boundary.
