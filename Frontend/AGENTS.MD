# AGENTS.md

Instructions for AI coding agents (and humans) working in this repo. Read it fully before
changing code. Rules marked **[lint]** are enforced by ESLint (`.eslintrc.cjs`) and must not
be suppressed.
## Skills
- Any frontend work (Next.js / React / React Native): load `frontend-architecture`
  before planning or coding. Layers: api-client → cache/query → logic hooks → UI.
  Never fetch inside components.
- Reviews: load `code-simplification`. Remove an abstraction only if it has one
  implementation, no test seam, and no dependency-inversion role.
- Subagents: these rules apply to you; load the skills named in your task.

## 0. Prime directives

1. Organize by **feature**, then by **layer inside the feature**. Never create new top-level
   layer folders (`components/`, `hooks/`, `utils/`, `store/`, `services/`, `types/`).
2. Every concern has exactly one home, and dependencies point one way (§4).
3. Server code, client code and pure code never share a file.
4. Wire shape (DTO) ≠ domain model ≠ form input. Convert at the boundary; DTOs never travel
   past `contract/` and the gateways.
5. Refactors are behavior-preserving and small (§12). Add no dependencies without asking.
6. **Never `eslint-disable` a boundary rule** (`import/no-restricted-paths`,
   `no-restricted-imports`, `no-restricted-globals`, `no-restricted-syntax`,
   `import/no-cycle`). If a rule blocks you, the design is wrong: move the code or ask.

## 1. Stack facts (do not assume newer APIs)

- Next.js **14.2 App Router**, React **18**, TypeScript 5. `pages/` code is legacy.
- In Next 14: `params`/`searchParams`/`cookies()`/`headers()` are **synchronous**.
  There is no `'use cache'`, no `useActionState` (use `useFormState` from `react-dom`),
  no React 19 APIs. Use `unstable_cache` for non-`fetch` caching.
- **`fetch` is cached by default in Next 14.** Every backend call must state its cache
  policy explicitly (§7).
- Zustand **5** (`create<T>()(...)`; wrap selectors that return new objects in `useShallow`),
  zod **3**, react-hook-form 7, next-auth **v5 beta** (API still moves: only touch it inside
  `shared/server/auth.ts` / `shared/client/session.ts`), socket.io-client 4.
- UI kit: **Radix + Tailwind + cva**, wrapped in `shared/ui`. MUI/Emotion are legacy:
  no new usage.
- ESLint 8 with `.eslintrc.cjs` (no flat config), Prettier 3, Jest + Testing Library,
  Cypress for e2e.

## 2. Concerns and their homes

| Concern                                   | Home                                           | Must not                                     |
| ----------------------------------------- | ---------------------------------------------- | -------------------------------------------- |
| Business rules, entities, derived data    | `domain/`                                      | import React, Next, zod, fetch, `Date.now()` |
| API data shape (DTOs, mappers, inputs)    | `contract/`                                    | import UI, stores, Next, fetch               |
| Server logic (use-cases, backend calls)   | `server/` + `actions/`                         | import `client/` or `ui/` (except screens)   |
| Server caching (tags, TTLs, invalidation) | `server/cache.ts`                              | live anywhere else                           |
| Client logic (hooks, forms, sockets)      | `client/`                                      | import `server/`, `next/headers`             |
| Client caching (entity store, hydration)  | `client/*-store.tsx`                           | duplicate server data ad hoc                 |
| UI                                        | `ui/components`, `ui/containers`, `ui/screens` | contain business rules or fetch              |
| Design-system primitives                  | `shared/ui/`                                   | know about any feature                       |
| Routing / composition                     | `app/`                                         | contain logic                                |

## 3. Layout

```
app/                       routing only: page/layout/route/loading/error (thin)
features/
  <feature>/               kebab-case, e.g. chat, contacts, profile, auth
    index.ts               PUBLIC, client-safe: types, domain fns, actions, hooks, components, containers
    index.server.ts        PUBLIC, server-only: screens, queries, cache invalidation helpers
    domain/                pure TS: entities, value objects, rules (plain data + functions)
    contract/              zod DTO schemas, mappers, action-input schemas, socket-event schemas
    server/                'server-only': gateway.ts, cache.ts, queries.ts, commands.ts
    actions/               'use server': thin adapters (auth → validate → command → invalidate)
    client/                'use client'-side logic: hooks, store, socket handlers, forms, gateway.ts
    ui/
      components/          presentational: props in, callbacks out
      containers/          connected: wire client/ hooks to components (client boundary)
      screens/             async server components that compose a page (may call server/)
    __tests__/             cross-layer / integration tests for this feature
shared/
  lib/                     pure helpers: cn, dates, phone, ActionResult, errors
  config/                  isomorphic constants + validated NEXT_PUBLIC_* env
  ui/                      design-system primitives (Radix/cva wrappers, form primitives)
  client/                  http client, typed socket, session hook, media helpers
  server/                  backendFetch + CachePolicy, auth wrapper, env (secrets), logger
mocks/ (or services/mocks) json-server dev mocks; never imported by app code
```

Create a layer folder only when the feature needs it. The layers are a permission matrix (§4),
not a scaffold: a small feature may be just `domain/` + `ui/components/`.

Next-mandated root files (`middleware.ts`, `auth.ts`, `next.config.js`) may import
`shared/server`. Nothing else lives outside the tree above.

## 4. Dependency rules **[lint]**

Within a feature (a layer may import itself plus the layers listed):

| Layer           | May import (same feature)                            | May import from `shared/` |
| --------------- | ---------------------------------------------------- | ------------------------- |
| `domain`        | nothing                                              | `lib`, `config`           |
| `contract`      | `domain`                                             | `lib`, `config`           |
| `server`        | `domain`, `contract`                                 | + `server`                |
| `actions`       | `domain`, `contract`, `server`                       | + `server`                |
| `client`        | `domain`, `contract`, `actions`                      | + `client`                |
| `ui/components` | `domain`                                             | + `ui`                    |
| `ui/containers` | `domain`, `client`, `ui/components`                  | + `ui`, `client`          |
| `ui/screens`    | `domain`, `server`, `ui/components`, `ui/containers` | + `ui`, `server`          |

Across the codebase:

- `app/` → `features/*` public API → `shared/`. Never the reverse. `shared/` imports no
  feature, no `app/`, no legacy folder.
- Other features and `app/` import a feature **only** through `index.ts` or
  `index.server.ts`. No deep imports. Inside a feature, use relative imports.
- `index.ts` must stay client-safe (no `server/`, no `ui/screens`). Server-only exports go in
  `index.server.ts`. Both use explicit named exports, never `export *`.
- Code outside server layers must never import any `index.server.ts`.
- Feature → feature imports are one-way and rare. If two features need each other, compose them
  in `app/` or pass data/callbacks via props. `import/no-cycle` fails the build on cycles.
- Features never import legacy folders. Move the dependency into `shared/` or the owning
  feature first (§12).
- Third-party UI libs (`@radix-ui/*`, `@mui/*`, `@emotion/*`, `cmdk`, `input-otp`),
  `next-auth` and `socket.io-client` are imported only inside `shared/`.
- Server-only APIs (`next/headers`, `next/cache`, `server-only`) are allowed only in
  `server/`, `actions/`, `ui/screens/` and `shared/server/`.
- `process.env` is read only in `shared/config/**` and `shared/server/env.ts`.
- Raw `fetch` is banned in feature layers: use `backendFetch` (server) or the client http
  helper (client) from a `gateway.ts`.
- Named exports only in `features/` and `shared/` (Next special files in `app/` keep default
  exports). File names are kebab-case.

## 5. Layer rules

### domain/

- Plain serializable data + pure functions. **No classes** (class instances cannot cross the
  RSC boundary).
- Time is an ISO-8601 string or epoch ms. Inject `now` as a parameter; never call
  `Date.now()` / `Math.random()` inside rules. Format dates in the UI with `dayjs`.
- Deterministic, unit-testable with zero mocks.

### contract/

- One zod schema per wire payload; types come from `z.infer`. Naming: `*.dto.ts`,
  `*.mapper.ts`, `*.inputs.ts`, `socket-events.ts`.
- Mappers are the only place that knows backend field names: `toChat(dto): Chat`,
  `toCreateChatBody(input): CreateChatBody`. Convert snake_case, nullability, dates, enums here.
- Action input schemas live here so the form (client) and the action (server) share one
  source of truth. UI-only form fields extend them in `client/forms/`.
- Every response is parsed (`schema.parse`) at the gateway. A parse failure throws
  `ContractError` (log the zod issues; never show them to users).
- Mock data in `mocks/db.json` must parse with the DTO schemas (one jest test per feature).

### server/

- First line of every file: `import "server-only";`.
- `gateway.ts`: the only place that calls the backend. Flow: `backendFetch` → `schema.parse`
  → mapper → returns **domain** objects.
- `cache.ts`: tags, TTLs and invalidation helpers for the feature (§7).
- `queries.ts` (reads) and `commands.ts` (writes): orchestration. Wrap per-request reused reads
  with `react`'s `cache()`.
- Throws typed errors from `shared/lib/errors`. Never returns DTOs.

### actions/

- First line: `"use server";`. Export only async functions. Keep each under ~30 lines.
- Fixed shape: `requireSession()` → `safeParse` input → call a command → invalidate cache tags →
  return `ActionResult<T>`. Expected failures are returned, not thrown.
- No business logic here; it belongs in `domain/` or `server/commands.ts`.

```ts
"use server";

import type { ActionResult } from "@/shared/lib/action-result";
import { requireSession } from "@/shared/server/auth";

import { sendMessageInputSchema } from "../contract/message.inputs";
import type { Message } from "../domain/message";
import { invalidateChat } from "../server/cache";
import { sendMessage } from "../server/commands";

export async function sendMessageAction(raw: unknown): Promise<ActionResult<Message>> {
  const session = await requireSession();
  const parsed = sendMessageInputSchema.safeParse(raw);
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
  const message = await sendMessage(session.userId, parsed.data);
  invalidateChat(message.chatId, session.userId);
  return { ok: true, data: message };
}
```

### client/

- Hooks (`use-*.ts`), stores, socket handlers, form hooks, optional `gateway.ts` for browser
  I/O. Files that create context/stores at module scope start with `"use client"`.
- Components never fetch. Data arrives as props (from a screen) or from a `client/` hook.
- Socket events: parse with `contract/socket-events.ts` → mapper → store action. The connection
  itself lives in `shared/client/socket.ts` (one lazy, typed instance).
- Forms: react-hook-form + `zodResolver` in `client/forms/`; submit through an action.
  Call `form.setError` from `fieldErrors`.

### ui/

- `components/`: presentational. Props in, callbacks out. No hooks from `client/`, no stores,
  no `next/navigation`, no data fetching. Receives **domain** types.
- `containers/`: the client boundary (`"use client"`). Connect `client/` hooks to components.
  This is the only `ui` place that may use `next/navigation` and react-hook-form.
- `screens/`: async server components. Call `server/queries`, pass plain props to containers.
  Exported via `index.server.ts`; `app/**/page.tsx` renders them.
- Use `@/shared/ui/*` for primitives. Add `"use client"` only where hooks/events require it.

### app/

- `page.tsx`: read params → render a feature screen. `layout.tsx`: shell and providers.
  `route.ts`: adapt HTTP to a feature command/query and map errors to status codes (use it for
  webhooks, uploads, streaming, external consumers; use server actions for our own mutations).
- Route segment config (`dynamic`, `revalidate`) must be literals; it cannot reference constants.

## 6. Data flow

```
READ    backend JSON ─▶ server/gateway (parse DTO ─▶ mapper) ─▶ queries ─▶ ui/screens (RSC)
        ─▶ props (domain objects) ─▶ ui/containers ─▶ ui/components
        └▶ (realtime features) screen → store provider initial state → socket updates

WRITE   ui/components (callback) ─▶ ui/containers ─▶ client hook ─▶ actions/ (validate input)
        ─▶ server/commands ─▶ gateway (mapper ─▶ DTO body) ─▶ backend
        ─▶ invalidate tags ─▶ ActionResult ─▶ hook updates store / router.refresh()
```

Three shapes, three owners: **DTO** (`contract/`), **domain** (`domain/`), **form values**
(`client/forms/`). Never pass a DTO into a component, store or domain function.

## 7. Caching

### Server (Next 14 Data Cache)

- `shared/server/http.ts` exports `backendFetch(path, { cache: CachePolicy, ... })` where
  `CachePolicy = "no-store" | { revalidate: number | false; tags: string[] }`. The policy
  argument is **required**; there is no default.
- Each feature declares TTLs and tag builders once in `server/cache.ts`
  (`chatCache.tags.list(userId)`). Invalidation helpers (`revalidateTag` / `revalidatePath`)
  live there too and are called from `actions/` or `route.ts`, never from UI or client code.
- The Data Cache is shared across users. Per-user data uses `no-store`, or tags/keys that
  include the user id. Never rely on Next to separate users for you.
- Never read `cookies()`/`headers()` inside an `unstable_cache` callback. Pass values in as
  arguments (they become part of the key).
- Use `react`'s `cache()` for per-request memoization (session, current user).

### Client

- There is no query library here. The client cache is a **per-feature zustand store**:
  normalized (`byId` + `ids`), fed by (1) RSC props through a provider's `initial` state and
  (2) socket events. Mutations update the store from `ActionResult`.
- Create stores with a factory + context provider (`createChatStore(initial)`), never a module-level
  singleton, for data that is hydrated from the server (prevents cross-request leakage in SSR).
  A global singleton is acceptable only for pure UI state that is never server-rendered
  (e.g. a modal open flag).
- A screen cannot import `client/`, so expose the provider through a container
  (`ui/containers/chat-provider.tsx`).
- No ad-hoc `useEffect(() => fetch(...))` and no module-level `let cache`. Client reads go through
  a `client/gateway.ts` function called from a hook.
- Use `router.refresh()` only when the server data changed and no store holds it.

```tsx
"use client";

import { createContext, useContext, useRef, type ReactNode } from "react";

import { createStore, useStore } from "zustand";

import type { Message } from "../domain/message";

type State = { ids: string[]; byId: Record<string, Message>; upsert: (m: Message) => void };
const create = (initial: Pick<State, "ids" | "byId">) =>
  createStore<State>()((set) => ({
    ...initial,
    upsert: (m) =>
      set((s) => ({
        byId: { ...s.byId, [m.id]: m },
        ids: s.ids.includes(m.id) ? s.ids : [...s.ids, m.id],
      })),
  }));

const Ctx = createContext<ReturnType<typeof create> | null>(null);

export function ChatStoreProvider({
  initial,
  children,
}: {
  initial: Pick<State, "ids" | "byId">;
  children: ReactNode;
}) {
  const ref = useRef<ReturnType<typeof create>>();
  if (!ref.current) ref.current = create(initial);
  return <Ctx.Provider value={ref.current}>{children}</Ctx.Provider>;
}

export function useChatStore<T>(selector: (s: State) => T): T {
  const store = useContext(Ctx);
  if (!store) throw new Error("useChatStore must be used inside ChatStoreProvider");
  return useStore(store, selector);
}
```

## 8. Conventions

- **Errors**: `shared/lib/errors.ts` (`AppError`, `ContractError`, `HttpError`,
  `UnauthorizedError`). Gateways translate transport errors; actions translate errors to
  `ActionResult`; RSC use `notFound()` / `error.tsx`.
- **ActionResult**: `{ ok: true; data } | { ok: false; error: { code; message; fieldErrors? } }`
  in `shared/lib/action-result.ts`.
- **Auth**: `requireSession()` / `getSession()` from `shared/server/auth` on the server;
  `useSession` wrapper from `shared/client/session` on the client.
- **Env**: secrets via `shared/server/env.ts`, public values via `shared/config`. Validate with zod
  at module load.
- **Naming**: files kebab-case (`message-bubble.tsx`), components PascalCase, hooks `useX`,
  zod schemas `xxxSchema`, DTO types `XxxDto`, mappers `toXxx` / `toXxxBody`.
- **Comments**: explain why, not what. No commented-out code.
- **Promote to `shared/` on the third use**, not the second. Duplicate before you abstract.

## 9. Where does it go?

| I need to...                                     | Put it in                                 |
| ------------------------------------------------ | ----------------------------------------- |
| Decide if a message is editable                  | `domain/` (takes `now` as an argument)    |
| Rename `last_message_at` to `lastMessageAt`      | `contract/*.mapper.ts`                    |
| Validate the send-message payload                | `contract/*.inputs.ts` (form + action)    |
| Call the backend from the server                 | `server/gateway.ts` via `backendFetch`    |
| Pick revalidate time and tags                    | `server/cache.ts`                         |
| Invalidate after a mutation                      | `actions/` calling `server/cache` helpers |
| Get the current user                             | `shared/server/auth`                      |
| Optimistic send, unread counter, scroll position | `client/` hook or store                   |
| Apply a socket event                             | `client/` socket handler → store action   |
| Markup and styling of a bubble                   | `ui/components`                           |
| Connect a hook to a component                    | `ui/containers`                           |
| Fetch for a page and compose it                  | `ui/screens`, rendered from `app/`        |
| A Button variant or Radix wrapper                | `shared/ui`                               |
| Format a date or phone number                    | `shared/lib` (pure), call from UI         |
| Read an env var                                  | `shared/config` or `shared/server/env.ts` |

## 10. Testing

| Layer           | Test                                                 | Rules                             |
| --------------- | ---------------------------------------------------- | --------------------------------- |
| `domain`        | pure unit tests, colocated `*.test.ts`               | no mocks, no jsdom                |
| `contract`      | mapper tests + fixture parsing (incl. mock db)       | assert on domain output           |
| `server`        | mock `backendFetch`; assert policy + mapping         | assert cache tags/TTL             |
| `actions`       | mock `server/commands`; assert result + invalidation | cover validation and unauthorized |
| `client`        | hooks with Testing Library; fake store/gateway       | no real network or sockets        |
| `ui/components` | render with props; query by role                     | no snapshots                      |
| `ui/containers` | render with a provider and a fake hook               | one happy path + one error        |
| e2e             | Cypress, critical journeys only                      | no logic tests                    |

Cross-layer tests live in `features/<f>/__tests__/` (they sit outside the layer zones). Test files
follow the same import zones as the layer they sit in.

## 11. Tooling

This frontend is **pnpm-only**. Use `pnpm install`, `pnpm add`, `pnpm remove`,
`pnpm run <script>`, `pnpm test`, and `pnpm exec ...`. Never use `npm install`,
`npm uninstall`, or `npx`: they rewrite the dependency tree and break this
workspace. `pnpm-lock.yaml` is the only lockfile; do not commit a `package-lock.json`.

```
pnpm run lint          # eslint . (errors fail CI)
pnpm run lint:fix      # fix lint issues (next lint --fix); use when linter shows errors
pnpm run typecheck     # tsc --noEmit
pnpm run format        # prettier --write .
pnpm run format:check  # prettier --check .
pnpm test              # jest
```

- Prettier: `.prettierrc.json` (tailwind class sorting inside `cn`, `cva`, `clsx`, `twMerge`).
  Never hand-format. ESLint has no stylistic rules, so the two tools do not conflict.
- Husky + lint-staged run `eslint --fix` and `prettier --write` on staged files.
- Fix lint errors by restructuring, not by suppressing. A narrow `eslint-disable-next-line` with
  a reason is acceptable only for non-boundary rules.

## 12. Refactoring protocol (legacy → features)

Legacy folders still exist (`components/`, `hooks/`, `lib/`, `services/`, `store/`, ...). New
code goes in `features/` and `shared/` only. Migrate one feature at a time.

| Legacy                         | Destination                                                          |
| ------------------------------ | -------------------------------------------------------------------- |
| `components/ui/*`              | `shared/ui/`                                                         |
| `components/<feature>/*`       | `features/<f>/ui/{components,containers}`                            |
| `hooks/*`                      | `features/<f>/client/` (or `shared/client/` if generic)              |
| `store/*`                      | `features/<f>/client/<f>-store.tsx`                                  |
| `services/api/*`               | `features/<f>/contract/` + `server/gateway.ts` / `client/gateway.ts` |
| `lib/utils` (`cn`, formatters) | `shared/lib/`                                                        |
| `types/*`                      | `domain/` (domain types) or `contract/` (DTOs)                       |
| `services/mocks`               | stays; dev only                                                      |

Steps (one PR per step, behavior-preserving, tests green):

0. **Seed `shared/`** first: `git mv` the primitives a feature needs into `shared/ui`,
   `shared/lib`, `shared/server/http.ts`, and update legacy imports. Features may not import legacy.
1. Add characterization tests for the feature's current behavior.
2. Extract `domain/` types and pure functions.
3. Add `contract/`: DTO schemas, mappers, inputs. Parse real or mocked responses.
4. Add `server/` (gateway, cache, queries, commands) and/or `client/gateway.ts`.
5. Add `actions/` for mutations.
6. Move stores, hooks and socket handlers into `client/`.
7. Split UI into `components/`, `containers/`, `screens/`.
8. Reduce `app/` routes to thin renders of screens; add `index.ts` / `index.server.ts`.
9. Delete the legacy files. When a legacy folder is empty, remove it from `LEGACY` in
   `.eslintrc.cjs`.

When touching a legacy file for another reason: fix only what the task needs. Do not reorganize
unrelated code.

## 13. Before you finish

- [ ] New files are in the right layer (§9) and kebab-case.
- [ ] No lint suppressions on boundary rules; `pnpm run lint`, `pnpm run typecheck`, `pnpm test` pass.
- [ ] No DTO crosses into UI, store or domain; mappers cover both directions.
- [ ] Every `backendFetch` has an explicit cache policy; mutations invalidate tags.
- [ ] Server files start with `import "server-only"`; actions with `"use server"`; containers with
      `"use client"`.
- [ ] `index.ts` is client-safe; server exports are in `index.server.ts`.
- [ ] No new dependencies, no new top-level folders, no unrelated reformatting.
