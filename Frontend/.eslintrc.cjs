/* eslint-env node */
/**
 * ESLint 8 (eslintrc format) + eslint-config-next 14.
 * No extra dependencies: boundaries use `import/no-restricted-paths` and
 * `no-restricted-imports`, both already available through eslint-config-next.
 *
 * Boundary zones are GENERATED from the folders that exist on disk, so adding a
 * feature needs no config change. Edit LAYERS / LEGACY / BAN below to change policy.
 * See AGENTS.md for the reasoning behind every rule.
 */
const fs = require("node:fs");
const path = require("node:path");

// ───────────────────────────── layout ─────────────────────────────
const ROOT = __dirname;
const SRC = fs.existsSync(path.join(ROOT, "src")) ? "src" : ".";
const abs = (...parts) => path.join(ROOT, SRC, ...parts);
const glob = (pattern) => (SRC === "." ? pattern : `${SRC}/${pattern}`);
const dirsIn = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
    : [];

const FEATURES = dirsIn(abs("features"));

// Pre-refactor top-level folders. New code (features/, shared/) must not import
// them. Delete an entry once its folder is empty / migrated.
const LEGACY = [
  "components",
  "hooks",
  "lib",
  "services",
  "store",
  "stores",
  "utils",
  "types",
  "context",
  "contexts",
  "providers",
].filter((dir) => fs.existsSync(abs(dir)));

// ───────────────────── layers inside a feature ─────────────────────
// uses:   other layers of the SAME feature this layer may import
// shared: extra shared/ areas allowed (shared/lib and shared/config are always allowed)
// server: may import index.server.ts entry points (server-only code)
const LAYERS = {
  domain: { uses: [], shared: [], server: false },
  contract: { uses: ["domain"], shared: [], server: false },
  server: { uses: ["domain", "contract"], shared: ["server"], server: true },
  actions: { uses: ["domain", "contract", "server"], shared: ["server"], server: true },
  client: { uses: ["domain", "contract", "actions"], shared: ["client"], server: false },
  "ui/components": { uses: ["domain"], shared: ["ui"], server: false },
  "ui/containers": {
    uses: ["domain", "client", "ui/components"],
    shared: ["ui", "client"],
    server: false,
  },
  "ui/screens": {
    uses: ["domain", "server", "ui/components", "ui/containers"],
    shared: ["ui", "server"],
    server: true,
  },
};
const LAYER_NAMES = Object.keys(LAYERS);

// shared/<area> may import these other shared areas (and nothing from features/app/legacy)
const SHARED_USES = {
  lib: [],
  config: ["lib"],
  ui: ["lib", "config", "client"],
  client: ["lib", "config"],
  server: ["lib", "config"],
};
const SHARED_AREAS = Object.keys(SHARED_USES);

// ─────────────────── boundary zones (import/no-restricted-paths) ───────────────────
const zones = [];
const zone = (targets, from, message) => {
  if (from.length === 0) return;
  for (const target of [].concat(targets)) zones.push({ target, from, message });
};
const layerDir = (feature, layer) => abs("features", feature, layer);
const internals = (feature) => LAYER_NAMES.map((layer) => layerDir(feature, layer));
const serverEntries = FEATURES.map((feature) => abs("features", feature, "index.server.ts"));

for (const feature of FEATURES) {
  const root = abs("features", feature);

  for (const [name, layer] of Object.entries(LAYERS)) {
    const allowedLayers = new Set([name, ...layer.uses]);
    const allowedShared = new Set(["lib", "config", ...layer.shared]);
    zone(
      layerDir(feature, name),
      [
        ...LAYER_NAMES.filter((n) => !allowedLayers.has(n)).map((n) => layerDir(feature, n)),
        ...SHARED_AREAS.filter((s) => !allowedShared.has(s)).map((s) => abs("shared", s)),
        ...(layer.server ? [] : serverEntries),
      ],
      `${feature}/${name} may only import [${layer.uses.join(", ") || "nothing"}] from its own ` +
        `feature and shared/{lib,config${layer.shared.map((s) => `,${s}`).join("")}}` +
        `${layer.server ? "" : " (never an index.server.ts)"}. See AGENTS.md → Dependency rules.`,
    );
  }

  zone(
    root,
    LEGACY.map((dir) => abs(dir)),
    "features/ must not import legacy folders. Move the dependency into shared/ or the owning feature first.",
  );

  zone(
    [
      abs("app"),
      ...LEGACY.map((dir) => abs(dir)),
      ...FEATURES.filter((other) => other !== feature).map((other) => abs("features", other)),
    ],
    internals(feature),
    `Import "${feature}" only through its public API: features/${feature}/index.ts (client-safe) or index.server.ts (server-only).`,
  );

  zone(
    path.join(root, "index.ts"),
    [
      layerDir(feature, "server"),
      layerDir(feature, "ui/screens"),
      path.join(root, "index.server.ts"),
    ],
    "index.ts must stay client-safe. Export server-only things from index.server.ts.",
  );
}

zone(
  abs("shared"),
  [
    ...FEATURES.map((feature) => abs("features", feature)),
    abs("app"),
    ...LEGACY.map((dir) => abs(dir)),
  ],
  "shared/ is the bottom layer: it must not import features/, app/ or legacy folders.",
);
for (const area of SHARED_AREAS) {
  zone(
    abs("shared", area),
    SHARED_AREAS.filter((o) => o !== area && !SHARED_USES[area].includes(o)).map((o) =>
      abs("shared", o),
    ),
    `shared/${area} may only import shared/{${SHARED_USES[area].join(",") || "nothing"}}.`,
  );
}

// ─────────────────── package bans (no-restricted-imports) ───────────────────
const BAN = {
  vendorUi: {
    names: ["@radix-ui", "@mui", "@emotion", "cmdk", "input-otp"],
    message: "Wrap third-party UI primitives in shared/ui and import the wrapper.",
  },
  auth: {
    names: ["next-auth"],
    message:
      "Use shared/server/auth (server) or shared/client/session (client), never next-auth directly.",
  },
  socket: {
    names: ["socket.io-client"],
    message: "Use the typed socket from shared/client/socket.",
  },
  pagesRouter: {
    names: ["next/router"],
    message: "App Router only. Use next/navigation.",
  },
  store: {
    names: ["zustand", "zukeeper"],
    message: "Stores live in client/. Read them through a client/ hook.",
  },
  forms: {
    names: ["react-hook-form", "@hookform"],
    message: "Form wiring belongs in client/ (hooks) or ui/containers.",
  },
  browserLibs: {
    names: ["@ffmpeg", "browser-image-compression", "emoji-mart", "@emoji-mart", "react-player"],
    message:
      "Browser-only library: use it from client/ or shared/client (or wrap it in shared/ui).",
  },
  presentation: {
    names: ["lucide-react", "react-icons", "clsx", "tailwind-merge", "class-variance-authority"],
    message: "Presentation helpers do not belong in this layer.",
  },
  react: {
    names: ["react", "react-dom"],
    message: "This layer must stay framework-free (plain TypeScript).",
  },
  nextAll: {
    names: ["next"],
    message: "This layer must stay framework-free (plain TypeScript).",
  },
  nextServer: {
    names: ["next/headers", "next/cache", "server-only"],
    message: "Server-only API: allowed only in server/, actions/ and ui/screens/.",
  },
  nextRouting: {
    names: ["next/navigation"],
    message: "Routing hooks belong in ui/containers or client/. Pass callbacks/hrefs as props.",
  },
  sharp: {
    names: ["sharp"],
    message: "Server-only image processing: use it from server/.",
  },
  zod: {
    names: ["zod"],
    message: "Schemas live in contract/ (wire + action input) or client/forms.",
  },
};

const importBans = (...groups) => [
  "error",
  {
    paths: groups.flatMap((g) => g.names.map((name) => ({ name, message: g.message }))),
    patterns: groups.map((g) => ({ group: g.names.map((n) => `${n}/**`), message: g.message })),
  },
];

const COMMON = [BAN.vendorUi, BAN.auth, BAN.socket, BAN.pagesRouter];

const FETCH = {
  name: "fetch",
  message: "Network I/O goes through a gateway using shared/server/http or shared/client/http.",
};
const STORAGE = ["localStorage", "sessionStorage"].map((name) => ({
  name,
  message: "Persistence belongs in client/ (a store or a hook).",
}));
const BROWSER = [
  "window",
  "document",
  "navigator",
  "location",
  "localStorage",
  "sessionStorage",
].map((name) => ({ name, message: "Browser APIs belong in client/ or shared/client." }));
const PROCESS = {
  name: "process",
  message: "Read config through shared/config or shared/server/env.",
};

const LAYER_POLICY = {
  domain: {
    bans: [
      BAN.react,
      BAN.nextAll,
      BAN.store,
      BAN.forms,
      BAN.browserLibs,
      BAN.presentation,
      BAN.sharp,
      BAN.zod,
    ],
    globals: [FETCH, PROCESS, ...BROWSER],
  },
  contract: {
    bans: [
      BAN.react,
      BAN.nextAll,
      BAN.store,
      BAN.forms,
      BAN.browserLibs,
      BAN.presentation,
      BAN.sharp,
    ],
    globals: [FETCH, PROCESS, ...BROWSER],
  },
  server: {
    bans: [BAN.store, BAN.forms, BAN.browserLibs, BAN.presentation],
    globals: [FETCH, ...BROWSER],
  },
  actions: {
    bans: [BAN.store, BAN.forms, BAN.browserLibs, BAN.presentation],
    globals: [FETCH, ...BROWSER],
  },
  client: {
    bans: [BAN.nextServer, BAN.sharp],
    globals: [FETCH],
  },
  "ui/components": {
    bans: [
      BAN.store,
      BAN.forms,
      BAN.browserLibs,
      BAN.nextServer,
      BAN.nextRouting,
      BAN.sharp,
      BAN.zod,
    ],
    globals: [FETCH, ...STORAGE],
  },
  "ui/containers": {
    bans: [BAN.store, BAN.browserLibs, BAN.nextServer, BAN.sharp, BAN.zod],
    globals: [FETCH],
  },
  "ui/screens": {
    bans: [BAN.store, BAN.forms, BAN.browserLibs, BAN.sharp, BAN.zod],
    globals: [FETCH, ...BROWSER],
  },
};

// ─────────────────── syntax bans ───────────────────
const NO_PROCESS_ENV = {
  selector: "MemberExpression[object.name='process'][property.name='env']",
  message: "Read env only via shared/config (NEXT_PUBLIC_*) or shared/server/env (secrets).",
};
const NO_EXPORT_ALL = {
  selector: "ExportAllDeclaration",
  message:
    "Public API files use explicit named exports (no `export *`) so the surface stays deliberate.",
};

const FEATURE_FILES = [glob("features/**/*.{ts,tsx}")];
const SHARED_FILES = [glob("shared/**/*.{ts,tsx}")];
const APP_FILES = [glob("app/**/*.{ts,tsx}")];

module.exports = {
  root: true,
  extends: ["next/core-web-vitals"],
  plugins: ["unicorn"],
  ignorePatterns: [
    ".next/",
    "node_modules/",
    "coverage/",
    "public/",
    "next-env.d.ts",
    "services/mocks/", // json-server dev mocks (CommonJS)
  ],
  rules: {
    // ── hygiene ──
    eqeqeq: ["error", "always", { null: "ignore" }],
    "no-var": "error",
    "prefer-const": "error",
    "object-shorthand": "error",
    "no-console": ["warn", { allow: ["warn", "error"] }],
    "react/self-closing-comp": "error",
    "react/jsx-no-useless-fragment": ["error", { allowExpressions: true }],
    "react-hooks/exhaustive-deps": "error",

    // ── imports ──
    "import/first": "error",
    "import/no-duplicates": "error",
    "import/newline-after-import": "error",
    "import/order": [
      "error",
      {
        groups: ["builtin", "external", "internal", "parent", "sibling", "index"],
        pathGroups: [
          { pattern: "react", group: "external", position: "before" },
          { pattern: "@/**", group: "internal" },
        ],
        pathGroupsExcludedImportTypes: ["react"],
        "newlines-between": "always",
        alphabetize: { order: "asc", caseInsensitive: true },
      },
    ],

    // ── boundaries (zones are generated above; applies to every file, triggers by target) ──
    "import/no-restricted-paths": ["error", { basePath: ROOT, zones }],

    // ── unicorn: cherry-picked, not `recommended` (too noisy for a refactor) ──
    "unicorn/prefer-node-protocol": "error",
    "unicorn/throw-new-error": "error",
    "unicorn/error-message": "error",
    "unicorn/no-thenable": "error",
  },
  overrides: [
    // 1. New architecture: stricter hygiene
    {
      files: [...APP_FILES, ...FEATURE_FILES, ...SHARED_FILES],
      rules: {
        "import/no-cycle": ["error", { maxDepth: 6, ignoreExternal: true }],
        "no-restricted-syntax": ["error", NO_PROCESS_ENV],
        "no-console": ["error", { allow: ["warn", "error"] }],
      },
    },
    // 2. features/ + shared/: named exports, kebab-case files (app/ keeps Next's default exports)
    {
      files: [...FEATURE_FILES, ...SHARED_FILES],
      rules: {
        "import/no-default-export": "error",
        "unicorn/filename-case": [
          "error",
          {
            case: "kebabCase",
            ignore: [/^index\.server\.ts$/, /\.d\.ts$/, /\.(dto|inputs|mapper|types)\.ts$/],
          },
        ],
      },
    },
    // 3. One override per layer: each file matches exactly one, so rule options never get clobbered
    ...Object.entries(LAYER_POLICY).map(([name, policy]) => ({
      files: [glob(`features/*/${name}/**/*.{ts,tsx}`)],
      rules: {
        "no-restricted-imports": importBans(...COMMON, ...policy.bans),
        "no-restricted-globals": ["error", ...policy.globals],
      },
    })),
    // 4. Feature public API files: explicit exports only
    {
      files: [glob("features/*/index.ts"), glob("features/*/index.server.ts")],
      rules: { "no-restricted-syntax": ["error", NO_PROCESS_ENV, NO_EXPORT_ALL] },
    },
    // 5. The only places allowed to read process.env
    {
      files: [glob("shared/config/**/*.{ts,tsx}"), glob("shared/server/env.ts")],
      rules: { "no-restricted-syntax": "off" },
    },
    // 6. Tests: jest-dom + testing-library; boundaries between layers still apply via zones
    {
      files: ["**/*.{test,spec}.{ts,tsx}", "**/__tests__/**/*.{ts,tsx}"],
      extends: ["plugin:jest-dom/recommended", "plugin:testing-library/react"],
      rules: {
        "no-restricted-imports": "off",
        "no-restricted-globals": "off",
        "no-console": "off",
      },
    },
    // 7. Node-side config files
    {
      files: ["*.cjs", "*.config.{js,mjs,ts}", "jest.setup.*"],
      env: { node: true },
      rules: { "no-restricted-syntax": "off" },
    },
  ],
};
