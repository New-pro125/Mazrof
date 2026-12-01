# Cypress Legacy Suite Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:test-driven-development and superpowers:code-simplification while implementing. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the legacy `Frontend/cypress/e2e/ui/*.spec.cy.ts` suites pass against the current frontend and backend by replacing stale selectors and provider-driven flows, adding missing test hooks, and fixing the genuine frontend bugs uncovered during runtime diagnosis.

**Architecture:** Cypress commands own deterministic auth/API setup; specs assert user-visible behavior only. Feature UI components own stable `data-test` hooks. Server actions parse DTO-shaped objects at the action boundary. Stories UI is verified with stubbed `/api/stories` responses because the legacy Stories screen is not integrated with the new bearer-token auth flow; that integration remains a documented follow-up.

**Tech Stack:** Next.js 14 App Router, React 18, TypeScript, React Hook Form/Zod, Zustand, Cypress 13, Jest/React Testing Library, Express backend as a runtime dependency.

**Evidence:** Baseline full run: 43 tests, 3 passing, 35 failing, 5 skipped (`/tmp/opencode/cypress-full.log`). Root-cause and diagnostic evidence: `/tmp/opencode/backend-dev.log`, `/tmp/opencode/frontend-dev.log`, `/tmp/opencode/cypress-diag-email3.log`.

## Global Constraints

- Plan first: do not implement until the user explicitly approves this plan.
- Scope is `Frontend/` only. Backend code is not changed; the backend is a local runtime dependency for Cypress verification.
- Use TDD for every production fix: add or update a failing Jest/component test first, watch it fail, write the minimal fix, watch it pass. Cypress specs are themselves failing tests for stale selectors/flows.
- Apply code-simplification: preserve behavior, follow existing conventions, avoid new abstractions, delete dead test helpers, and keep changes scoped to the failing suite.
- Never use `git add -A`, `git add .`, or bare directory staging. Stage exact file paths only.
- Leave the pre-existing dirty `Frontend/AGENTS.MD` untouched and unstaged.
- Do not push, create a PR, merge, rewrite history, or delete a worktree.
- Preserve the admin gateway base semantics: `` `${legacyServerApiPrefix}api/v1` ``. This plan does not alter `shared/config/env.ts` exports.
- Preserve `loginByApi` behavior: POST `http://localhost:4000/api/auth/login`, read `{ success, data: { user, tokens } }`, and set httpOnly `access_token`/`refresh_token` cookies.
- No Cypress test may navigate to a real Google/GitHub origin or contain provider credentials.
- Avoid arbitrary `cy.wait()` calls; use Cypress `should()` retries and explicit intercepts/aliases.
- Static gate after each task from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`, `npm run lint:full`, `npm run typecheck:full`, `npm run format:check`, `npm run build`, `npx prettier --check 'cypress/**/*.{ts,tsx}'`, and `npx tsc --noEmit -p cypress/tsconfig.json`. All must exit 0.
- Runtime gate requires local services. Start from `backend/`: `docker compose up -d postgres redis`, then `npm run db:migrate`, then `APP_ORIGIN=http://localhost:3000 NOTIFICATIONS_ENABLED=false MEDIA_BUCKET=messenger-media MEDIA_ACCESS_KEY_ID=minioadmin MEDIA_SECRET_ACCESS_KEY=minioadmin npm run dev`. From `Frontend/`, create an untracked `.env.local` containing exactly:

  ```dotenv
  NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
  NEXT_SERVER_IP=http://localhost:4000/
  ```

  Then run `npm run dev`. Delete `.env.local`, Cypress screenshots, temporary users/rows, and stop every process/container started for verification afterward. Never commit `.env.local`.

## Review Focus

- `InputField` must forward React Hook Form's `onChange` while keeping the floating-label state. The current override (`onChange={(e) => setInput(e.target.value)}`) drops RHF values.
- Signup root errors use `data-testid="root-error"` and are rendered twice. Remove the duplicate and add a stable `data-test="signup-root-error"` without removing the existing testid.
- Current signup validation accepts ASCII names of at least 3 characters and requires E.164 phone values. Arabic and 2-character names are invalid under current behavior; duplicated email/username surface as a root error, not field errors.
- OAuth routes return `404` when providers are disabled. Replace provider journeys with assertions that each button links to the configured local backend OAuth URL.
- `useChats()` currently reads `result.ok` without guarding an undefined result; the same risk exists in `polling-transport.ts`.
- The range inputs are controlled React inputs; `.invoke("val", value)` does not notify React. Use the native value setter plus an `input` event.
- `emailChangeSchema` and `otpSchema` are object schemas. Their actions currently pass raw strings to `safeParse`, so every valid email/code returns `Invalid email address.`
- Stories service still targets `api/v1/stories`; backend routes are under `/api/stories`. Full DTO/auth migration is out of scope, so Cypress stubs the endpoint and verifies UI hooks.

## Deliverables by Task

Each task ends with its named commit. Run the focused tests first, then all static gates from `Frontend/` before committing. Stage only the files listed in that task.

---

### Task 1: Fix signup form typing and align signup Cypress scenarios

**Files:**

- Modify: `Frontend/features/auth/ui/components/input-field.tsx`
- Modify: `Frontend/features/auth/ui/components/signup-form.tsx`
- Modify: `Frontend/features/auth/ui/components/phone-number.tsx`
- Modify: `Frontend/features/auth/__tests__/ui/signup-form.test.tsx`
- Modify: `Frontend/cypress/support/commands.ts`
- Modify: `Frontend/cypress/global.d.ts`
- Modify: `Frontend/cypress/e2e/ui/auth.spec.cy.ts`
- Modify: `Frontend/cypress/fixtures/users.json`

**Interfaces:**

- Consumes: `registerResolver` from `features/auth/client/forms.ts`; `useRegister` from `features/auth/client/use-register.ts`.
- Produces: typed signup values reaching `useRegister`, stable `signup-*-error` and `signup-root-error` hooks, and a Cypress `signup` command that types like a user.

- [ ] **Step 1: Add the failing RHF typing test**

In `Frontend/features/auth/__tests__/ui/signup-form.test.tsx`, add a test inside `describe("Functionality")` named `passes typed values to useRegister`. Use the existing `renderForm()` helper and `userEvent.type` for every field, including `screen.getByTestId("PhoneNumber")` with `"+201284188136"`. Capture `submit` via `(useRegister as jest.Mock).mock.results.at(-1)?.value`. Click the submit button and assert `submit` was called with an object containing:

```ts
{
  name: "Test User",
  username: "testuser123",
  email: "typed@example.com",
  phoneNumber: "+201284188136",
  password: "Valid@123456",
  repeatPassword: "Valid@123456",
}
```

Run:

```bash
cd Frontend
npm test -- --runInBand --silent features/auth/__tests__/ui/signup-form.test.tsx
```

Expected: FAIL because `InputField` overrides RHF's `onChange`, so values stay empty.

- [ ] **Step 2: Forward the RHF change handler**

In `Frontend/features/auth/ui/components/input-field.tsx`, keep `register(id)` in a local `field` variable and spread it onto the `<input>`. Replace the current `onChange` with:

```tsx
const field = register(id);

// ...
<input
  {...field}
  id={id}
  type={showPassword ? "text" : type}
  data-testid={testid}
  data-test={dataTest}
  className={/* unchanged */}
  onChange={(event) => {
    setInput(event.target.value);
    void field.onChange(event);
  }}
  autoComplete="off"
/>
```

Do not change the floating-label logic or error styling.

- [ ] **Step 3: Make the root error hook stable and unique**

In `Frontend/features/auth/ui/components/signup-form.tsx`, delete the second duplicate `errors.root` block (lines 145-149). On the remaining block, keep `data-testid="root-error"` and add `data-test="signup-root-error"`.

In `Frontend/features/auth/ui/components/phone-number.tsx`, add `data-test="signup-phone-error"` to the error paragraph that currently renders `{error}`. This component is only used by the signup form; do not introduce a new generic prop.

- [ ] **Step 4: Update Cypress helpers**

In `Frontend/cypress/support/commands.ts`:

- Replace `cy.signup` so it types with `.clear().type()` for text/password fields and `cy.getBySel("PhoneNumber").clear().type(user.phone)`, then clicks `cy.get("[data-testid=submit]")`.
- Replace `errorAssertions` with `errorAssertions(errorFields: string[], rootError = false)`:
  - expected field errors must exist;
  - unexpected field errors must not exist;
  - when `rootError` is true, `cy.getBySel("signup-root-error").should("be.visible")`;
  - otherwise `cy.getBySel("signup-root-error", { timeout: 200 }).should("not.exist")`.
- Use short explicit timeouts for negative assertions; do not use `timeout: 0`.
- Fix `getBySel` typing in `Frontend/cypress/global.d.ts` from `args?: unkown` to `args?: Partial<Cypress.Loggable & Cypress.Timeoutable>`.
- Declare `errorAssertions(errorFields: string[], rootError?: boolean): void` and update `UserSignUp.phone` to `string` (already correct).

- [ ] **Step 5: Align the signup spec with current validation**

In `Frontend/cypress/fixtures/users.json`:

- Add `"e164": "+201284188136"` under `phone.valid`.
- Add `"arabic": "مختبر"` and `"short": "Yu"` under `name.invalid`, preserving the existing `valid` entries so no other fixture consumer breaks.

In `Frontend/cypress/e2e/ui/auth.spec.cy.ts`:

- Set `phone: userData.phone.valid.e164` in `beforeEach`.
- Keep the English-name valid scenario; assert `cy.errorAssertions([])`.
- Convert the Arabic-name and short-English/short-Arabic scenarios to invalid-name scenarios expecting `cy.errorAssertions(["name"])`.
- For duplicated email and duplicated username, call `cy.errorAssertions([], true)`.
- For password mismatch, expect `repeatPassword`, not `password`.
- Keep all format-error scenarios; only change assertions where current validation/root-error behavior differs.
- Remove `console.log` from the first test.

- [ ] **Step 6: Verify and commit**

Run the focused Jest test and all static gates. Then start runtime services per Global Constraints and run:

```bash
cd Frontend
npx cypress run --spec cypress/e2e/ui/auth.spec.cy.ts --browser electron
```

Expected for this task: all signup scenarios pass; the two OAuth scenarios still fail and are fixed in Task 2. Commit:

```bash
git add Frontend/features/auth/ui/components/input-field.tsx Frontend/features/auth/ui/components/signup-form.tsx Frontend/features/auth/ui/components/phone-number.tsx Frontend/features/auth/__tests__/ui/signup-form.test.tsx Frontend/cypress/support/commands.ts Frontend/cypress/global.d.ts Frontend/cypress/e2e/ui/auth.spec.cy.ts Frontend/cypress/fixtures/users.json
git commit -m "test(frontend): align signup cypress flows with current validation"
```

---

### Task 2: Replace OAuth provider journeys with deterministic link assertions

**Files:**

- Modify: `Frontend/cypress/e2e/ui/auth.spec.cy.ts`
- Modify: `Frontend/cypress/support/commands.ts`
- Modify: `Frontend/cypress/global.d.ts`
- Modify: `Frontend/cypress.config.ts`
- Modify: `Frontend/package.json`
- Modify: `Frontend/package-lock.json`

**Interfaces:**

- Consumes: `Oauth` links rendered by `Frontend/features/auth/ui/components/oauth.tsx`.
- Produces: no `cy.origin` provider journeys, no provider credentials in specs, and no dead social-login plugin.

- [ ] **Step 1: Write the failing deterministic assertions**

Replace `context("Redirection scenarios")` in `Frontend/cypress/e2e/ui/auth.spec.cy.ts` with:

```ts
context("OAuth entry points", function () {
  it("links Google sign up to the configured backend route", function () {
    cy.getBySel("google-button")
      .find("a")
      .should("have.attr", "href", "http://localhost:4000/api/auth/oauth/google");
  });

  it("links GitHub sign up to the configured backend route", function () {
    cy.getBySel("github-button")
      .find("a")
      .should("have.attr", "href", "http://localhost:4000/api/auth/oauth/github");
  });
});
```

Run the focused Cypress spec after services are up. Expected: these two tests pass while the provider-origin failures disappear.

- [ ] **Step 2: Remove dead test helpers and plugin**

Delete these commands from `Frontend/cypress/support/commands.ts` and their declarations from `Frontend/cypress/global.d.ts`: `login`, `loginByGitHub`, `AssertSuccessfulOAuth`, `loginByGoogleUI`, `loginByGoogleApi`, `loginAndGoToSettings`, and `loginErrorAssertions`. Keep only active helpers: `getBySel`, `signup`, `errorAssertions`, and `loginByApi`.

In `Frontend/cypress.config.ts`, remove the `cypress-social-logins` import, the `GoogleSocialLogin` task, and the `before:browser:launch` hook if it becomes unused. Then run:

```bash
cd Frontend
npm uninstall -D cypress-social-logins
```

Verify with `grep -R "GoogleSocialLogin\|cypress-social-logins\|loginByGoogle\|loginByGitHub\|AssertSuccessfulOAuth\|loginAndGoToSettings\|loginErrorAssertions" Frontend/cypress Frontend/cypress.config.ts Frontend/package.json` that only historical docs, if any, remain.

- [ ] **Step 3: Verify and commit**

Run all static gates and the focused Cypress spec. Expected: all auth tests pass with no external origins. Commit:

```bash
git add Frontend/cypress/e2e/ui/auth.spec.cy.ts Frontend/cypress/support/commands.ts Frontend/cypress/global.d.ts Frontend/cypress.config.ts Frontend/package.json Frontend/package-lock.json
git commit -m "test(frontend): make oauth cypress checks deterministic"
```

### Task 3: Repair home/sidebar selectors, seed chat data, and guard undefined action results

**Files:**

- Modify: `Frontend/features/side-bar/ui/containers/side-bar.tsx`
- Modify: `Frontend/features/side-bar/ui/containers/chats-list.tsx`
- Modify: `Frontend/features/side-bar/__tests__/ui/side-bar-cypress-selectors.test.tsx`
- Create: `Frontend/features/side-bar/__tests__/ui/chats-list-cypress-selectors.test.tsx`
- Modify: `Frontend/features/chat/client/hooks.ts`
- Modify: `Frontend/features/chat/client/polling-transport.ts`
- Modify: `Frontend/tests/chat/client.test.ts`
- Modify: `Frontend/cypress/support/commands.ts`
- Modify: `Frontend/cypress/global.d.ts`
- Modify: `Frontend/cypress/e2e/ui/home.spec.cy.ts`
- Modify: `Frontend/cypress/fixtures/users.json`

**Interfaces:**

- Consumes: `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/chats/`, and `POST /api/chats/:chatId/messages`.
- Produces: stable `sidebar` and `chatList-chat` hooks, a `seedDirectChat` command, and action-result guards that tolerate an undefined response without throwing.

- [ ] **Step 1: Add failing selector tests**

In `Frontend/features/side-bar/__tests__/ui/side-bar-cypress-selectors.test.tsx`, extend the existing assertion with:

```tsx
expect(container.querySelector('[data-test="sidebar"]')).toBeInTheDocument();
```

Create `Frontend/features/side-bar/__tests__/ui/chats-list-cypress-selectors.test.tsx`. Mock `@/features/chat` with `useChats: () => [CHAT]` and `useChatStore` selecting a no-op `setSelectedChat` plus `messagesByChat: {}`, mock `@/shared/client/session` with `useSession: () => ({ id: "viewer" })`, render `ChatList`, and assert `container.querySelector('[data-test="chatList-chat"]')` exists. Use the same `CHAT` shape as `Frontend/tests/chat/client.test.ts`.

Run:

```bash
cd Frontend
npm test -- --runInBand --silent features/side-bar/__tests__/ui
```

Expected: FAIL because neither hook exists.

- [ ] **Step 2: Add the failing undefined-result tests**

In `Frontend/tests/chat/client.test.ts`, add two tests:

- `ignores an undefined listChatsAction result`: set `(listChatsAction as jest.Mock).mockResolvedValueOnce(undefined)`, render the provider/hook that calls `useChats()`, wait for the mock call, and assert no unhandled rejection occurs.
- `ignores an undefined sendMessageAction result in the transport`: set `(sendMessageAction as jest.Mock).mockResolvedValueOnce(undefined)`, create the polling transport through the existing harness, call `sendMessage`, and assert it resolves without throwing.

Run:

```bash
cd Frontend
npm test -- --runInBand --silent tests/chat/client.test.ts
```

Expected: FAIL with `Cannot read properties of undefined (reading 'ok')`.

- [ ] **Step 3: Add hooks and guards**

In `Frontend/features/side-bar/ui/containers/side-bar.tsx`, add `data-test="sidebar"` to the outer `<div>` returned when no settings page is active.

In `Frontend/features/side-bar/ui/containers/chats-list.tsx`, add `data-test="chatList-chat"` to the clickable row `<div>`.

In `Frontend/features/chat/client/hooks.ts` and `Frontend/features/chat/client/polling-transport.ts`, insert `if (!result) return;` immediately inside the `.then((result) => { ... })` callbacks that currently read `result.ok`. Do not alter the meaningful success/error branches or session-expiry handling.

Run the focused Jest tests again. Expected: PASS.

- [ ] **Step 4: Add deterministic chat seeding**

In `Frontend/cypress/fixtures/users.json`, add:

```json
"peer": {
  "email": "cypress-peer@example.com",
  "password": "CypressPeer@12345"
}
```

In `Frontend/cypress/support/commands.ts`, add `seedDirectChat(message = "Cypress seeded message")`:

1. `cy.request` `POST http://localhost:4000/api/auth/login` with the peer credentials and `failOnStatusCode: false`. If status is not 200, `cy.request` `POST /api/auth/register` with `{ email, displayName: "Cypress Peer", password }`, then retry the peer login. Do not use `loginByApi`, so primary cookies stay intact.
2. Read the primary `access_token` cookie with `cy.getCookie("access_token")`.
3. `cy.request` `POST http://localhost:4000/api/chats/` with `Authorization: Bearer <primary token>` and `{ participantId: peerId }`.
4. `cy.request` `POST http://localhost:4000/api/chats/:chatId/messages` with the same header and `{ body: message }`.
5. Yield the chat object with `cy.wrap`.

Declare `seedDirectChat(message?: string): Chainable<unknown>` in `Frontend/cypress/global.d.ts`.

- [ ] **Step 5: Rewrite the home spec around current UI**

In `Frontend/cypress/e2e/ui/home.spec.cy.ts`:

- `beforeEach`: keep `cy.loginByApi(...)`, then call `cy.seedDirectChat()` before `cy.visit("/")`.
- Side Bar: assert `[data-test=sidebar]`, logo, name, searchbar, menu button, click menu/settings, then assert `[data-test=settings-devicesButton]` is visible.
- New Chat Button: assert it is hidden until `cy.getBySel("sidebar").trigger("mouseover")`, then assert the three menu items exist/visible. Delete the channel/group creation tests and all `cy.wait(100000)` calls; those flows are not part of the current backend contract.
- Chat List: assert the row and its existing child hooks (`chatList-chat-avatar`, `-name`, `-lastMessage`, `-lastSeen`, `-lastMessageStatus`).
- Chat layout: click the seeded row, assert `chatList-chatRoom-name`, `chatList-chatRoom-inputMessage`, `chatList-chatRoom-attachFile`, `chatList-chatRoom-emojiButton`, `chatList-chatRoom-videoCallIcon`, and `chatList-chatRoom-voiceCallIcon`. After typing a message, assert `[data-testid=sendMsIcon]` is visible. Remove assertions for absent `sendMessage`, recording controls, and forced clicks.
- Replace the emoji-picker scenario with a simple assertion that typing text updates `chatList-chatRoom-inputMessage`.
- Delete the entire `Stories scenarios` context; Task 5 covers stories in its own spec.

- [ ] **Step 6: Verify and commit**

Run the focused Jest tests, all static gates, then start runtime services and run:

```bash
cd Frontend
npx cypress run --spec cypress/e2e/ui/home.spec.cy.ts --browser electron
```

Expected: all home tests pass. Commit:

```bash
git add Frontend/features/side-bar/ui/containers/side-bar.tsx Frontend/features/side-bar/ui/containers/chats-list.tsx Frontend/features/side-bar/__tests__/ui/side-bar-cypress-selectors.test.tsx Frontend/features/side-bar/__tests__/ui/chats-list-cypress-selectors.test.tsx Frontend/features/chat/client/hooks.ts Frontend/features/chat/client/polling-transport.ts Frontend/tests/chat/client.test.ts Frontend/cypress/support/commands.ts Frontend/cypress/global.d.ts Frontend/cypress/e2e/ui/home.spec.cy.ts Frontend/cypress/fixtures/users.json
git commit -m "test(frontend): stabilize home cypress suite and chat seeding"
```

---

### Task 4: Fix email-change action parsing and controlled range input interaction

**Files:**

- Modify: `Frontend/features/settings/actions/email-change.ts`
- Create: `Frontend/features/settings/__tests__/actions/email-change.test.ts`
- Modify: `Frontend/cypress/support/commands.ts`
- Modify: `Frontend/cypress/global.d.ts`
- Modify: `Frontend/cypress/e2e/ui/settings.spec.cy.ts`

**Interfaces:**

- Consumes: `emailChangeSchema` and `otpSchema` from `features/settings/contract/inputs.ts`; `requestEmailChangeCommand` and `verifyEmailChangeCommand` from `features/settings/server/commands.ts`.
- Produces: action tests that prove scalar inputs are wrapped in DTO objects, a `setRangeValue` Cypress helper, and a passing settings spec.

- [ ] **Step 1: Add the failing action tests**

Create `Frontend/features/settings/__tests__/actions/email-change.test.ts`. Mock `@/shared/server/auth` with `requireSession` resolving `{ id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7c" }` and `getAccessToken` returning `"token"`. Mock `@/features/settings/server/commands` with `requestEmailChangeCommand` resolving `"Verification code sent."` and `verifyEmailChangeCommand` resolving `undefined`.

Add:

- `wraps the email in the schema object before requesting a change`: call `requestEmailChangeAction("new@example.com")`; expect `ok: true`; expect `requestEmailChangeCommand` called with `{ userId, accessToken: "token" }, "new@example.com"`.
- `wraps the code in the schema object before verifying`: call `verifyEmailChangeAction("123456")`; expect `ok: true`; expect `verifyEmailChangeCommand` called with `{ userId, accessToken: "token" }, "123456"`.

Run:

```bash
cd Frontend
npm test -- --runInBand --silent features/settings/__tests__/actions/email-change.test.ts
```

Expected: FAIL because both actions return `Invalid email address.` without calling their commands.

- [ ] **Step 2: Fix the action boundary**

In `Frontend/features/settings/actions/email-change.ts`, change only these two lines:

```ts
const parsed = emailChangeSchema.safeParse({ email: raw });
// ...
const parsed = otpSchema.safeParse({ code: raw });
```

Keep all error messages and command calls unchanged. Run the focused test again. Expected: PASS.

- [ ] **Step 3: Add the range-input helper**

In `Frontend/cypress/support/commands.ts`, add `setRangeValue(selector: string, value: number)`:

```ts
cy.get(selector).then(($input) => {
  const input = $input[0] as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (!setter) throw new Error("HTMLInputElement value setter is unavailable");
  setter.call(input, String(value));
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});
```

Declare `setRangeValue(selector: string, value: number): Chainable<void>` in `Frontend/cypress/global.d.ts`.

- [ ] **Step 4: Update the settings spec**

In `Frontend/cypress/e2e/ui/settings.spec.cy.ts`:

- Replace both `.invoke("val", ...)` calls with `cy.setRangeValue("#auto-download-size-limit", 80)` and `cy.setRangeValue("#max-limit-file-size", 120)`.
- Keep the existing `Saved.` and reload assertions.
- For the email-change test, keep the real `Send code` request but use a unique email as it already does. Before the full runtime run, clear any cooldown row for the fixture user:

  ```bash
  DB_URL=$(grep '^DATABASE_URL=' backend/.env | cut -d= -f2-)
  psql "$DB_URL" -c "DELETE FROM email_change_requests WHERE user_id = (SELECT id FROM users WHERE email = 'youssefbahy2022@gmail.com');"
  ```

  Run from the repository root. Delete the row again after verification.

- [ ] **Step 5: Verify and commit**

Run the focused Jest test, all static gates, then start runtime services and run:

```bash
cd Frontend
npx cypress run --spec cypress/e2e/ui/settings.spec.cy.ts --browser electron
```

Expected: all four settings tests pass. Commit:

```bash
git add Frontend/features/settings/actions/email-change.ts Frontend/features/settings/__tests__/actions/email-change.test.ts Frontend/cypress/support/commands.ts Frontend/cypress/global.d.ts Frontend/cypress/e2e/ui/settings.spec.cy.ts
git commit -m "fix(frontend): parse email-change actions and stabilize settings cypress"
```

---

### Task 5: Fix Stories endpoint constants and rewrite the stories spec with stubs

**Files:**

- Modify: `Frontend/services/Stories/Stories.ts`
- Create: `Frontend/tests/services/stories.test.ts`
- Modify: `Frontend/app/stories/create/write/page.tsx`
- Modify: `Frontend/app/stories/view/page.tsx`
- Modify: `Frontend/cypress/e2e/ui/stories.spec.cy.ts`

**Interfaces:**

- Consumes: `publicConfig.apiBaseUrl` from `shared/config/env.ts` and the legacy `apiHandler` default export.
- Produces: `/api/stories` endpoint assertions, stable story hooks, and a Cypress spec that verifies the UI contract without provider/database dependence.

- [ ] **Step 1: Add the failing endpoint test**

Create `Frontend/tests/services/stories.test.ts`. Mock `@/shared/client/http` so its default export is a `jest.fn().mockResolvedValue({})`. Import `getStories` and `sendStory` from `@/services/Stories/Stories`.

Add:

- `requests stories from the current backend route`: call `getStories()` and assert `apiHandler` was called with an object whose `endpoint` equals `http://localhost:4000/api/stories` and `method` is `GET`.
- `posts stories to the current backend route`: call `sendStory({ content: "hello", mediaType: "photo", color: "green" })` and assert endpoint `http://localhost:4000/api/stories` and `method` is `POST`.

Run:

```bash
cd Frontend
npm test -- --runInBand --silent tests/services/stories.test.ts
```

Expected: FAIL because the service uses `${process.env.NEXT_SERVER_IP}api/v1/stories`.

- [ ] **Step 2: Fix the endpoint constants only**

In `Frontend/services/Stories/Stories.ts`:

- Import `publicConfig` from `@/shared/config/env`.
- Replace both endpoint expressions with `` `${publicConfig.apiBaseUrl}/api/stories` ``.
- Do not migrate the legacy request/response body shape; that is a documented follow-up. Keep `credentials: "include"` and all existing headers.

Run the focused test again. Expected: PASS.

- [ ] **Step 3: Add stable story hooks**

In `Frontend/app/stories/create/write/page.tsx`:

- Add `data-test="story-text"` to the `<textarea>`.
- Add `data-test="story-color"` and `data-color={clr}` to each color `<button>`.
- Add `data-test="story-submit"` to the `Submit Story` button.

In `Frontend/app/stories/view/page.tsx`:

- Add `data-test="story-noStories"` to the `No stories to display.` paragraph.
- Add `data-test="story-backHomeButton"` to the `Back Home` button. Keep `aria-label="BackHome"`.
- Keep the existing `data-test="story-text"` on the caption.

- [ ] **Step 4: Rewrite the spec with intercepts**

Replace `Frontend/cypress/e2e/ui/stories.spec.cy.ts` with a single described suite:

- `beforeEach`: `cy.loginByApi(...)`, `cy.visit("/")`, open sidebar menu, click `sidebar-stories`.
- Stub `GET **/api/stories` with `{ statusCode: 200, body: { status: "success", data: { allFriendsStories: [] } } }`; assert `cy.getBySel("story-view").click()` then `cy.getBySel("story-noStories")` shows `No stories to display.`
- Stub `POST **/api/stories` with `201` and a minimal success body. Stub `GET **/api/stories` dynamically: before creation return an empty list; after creation return one friend with two stories using text from `cypress/fixtures/stories.json` and `mediaType: "photo"`.
- From `/stories`, click `story-create`, type into `story-text`, click `button[data-test="story-color"][data-color="green"]`, click `story-submit`, then repeat with yellow. Assert the stub count is 2.
- Click `story-view`, assert `story-noStories` does not exist, assert first and second story text, then click `story-backHomeButton` and assert `story-view` is visible again.

Do not call any real story backend endpoint; `cy.intercept` must be registered before navigation that triggers `getStories()`.

- [ ] **Step 5: Verify and commit**

Run the focused Jest test, all static gates, then runtime services and:

```bash
cd Frontend
npx cypress run --spec cypress/e2e/ui/stories.spec.cy.ts --browser electron
```

Expected: all stories tests pass. Commit:

```bash
git add Frontend/services/Stories/Stories.ts Frontend/tests/services/stories.test.ts Frontend/app/stories/create/write/page.tsx Frontend/app/stories/view/page.tsx Frontend/cypress/e2e/ui/stories.spec.cy.ts
git commit -m "test(frontend): stabilize stories cypress suite and endpoint prefix"
```

---

### Task 6: Full verification, cleanup, and follow-up record

**Files:**

- Modify: `Frontend/docs/superpowers/follow-ups.md`

**Interfaces:**

- Consumes: all five focused Cypress runs and all static gates.
- Produces: fresh evidence for the final report and an updated backlog entry describing the remaining Stories DTO/auth integration.

- [ ] **Step 1: Run the full suite**

With backend, PostgreSQL, Redis, frontend, and untracked `.env.local` running, run from `Frontend/`:

```bash
npx cypress run --browser electron > /tmp/opencode/cypress-final.log 2>&1
```

Expected: exit code 0, no failing tests. Any skipped tests must be explicitly listed as intentional in the final report.

- [ ] **Step 2: Rerun all static gates**

Run every static gate from Global Constraints once more on the final tree. All must exit 0.

- [ ] **Step 3: Clean up runtime state**

- Delete `Frontend/.env.local`.
- Delete generated `Frontend/cypress/screenshots` and `Frontend/cypress/videos` files.
- Stop the Next and backend processes started for verification.
- Stop/remove Docker containers started for verification with `docker compose down` from `backend/`.
- Delete the `email_change_requests` row for the fixture user again using the psql command in Task 4.
- Confirm `git status --short --branch`: only intended committed changes plus the pre-existing dirty `Frontend/AGENTS.MD`; index clean.

- [ ] **Step 4: Update the follow-up record**

Add a dated entry to `Frontend/docs/superpowers/follow-ups.md` recording:

- resolved: signup RHF typing, OAuth spec determinism, home selectors/seeding, settings action parsing/range interaction, stories endpoint prefix/UI hooks;
- remaining: Stories still uses the legacy client response shape and a browser fetch without bearer-token integration; it is now stubbed in Cypress and needs a real feature-slice/server-action migration before end-to-end backend verification.

Commit:

```bash
git add Frontend/docs/superpowers/follow-ups.md
git commit -m "docs(frontend): record cypress suite fixes and stories follow-up"
```

## Definition of Done

- All six tasks have one local commit each, with exact-path staging only.
- `Frontend/AGENTS.MD` remains dirty but untouched and unstaged.
- Full Cypress run exits 0 with fresh evidence in `/tmp/opencode/cypress-final.log`.
- All nine static checks pass on the final tree.
- No process, container, temporary env file, temporary spec, screenshot, video, or diagnostic database row remains.
- No push, PR, merge, or history rewrite was performed.

