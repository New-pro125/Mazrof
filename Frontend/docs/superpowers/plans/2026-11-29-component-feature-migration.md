# Component Feature Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move every remaining `Frontend/components/*` group into its owning feature slice, finish the deferred frontend Minors, and leave `app/` as shell-only composition.

**Architecture:** Each component group joins or creates a feature that owns its UI, client hooks, domain shapes, and tests. `app/` composes those features through public barrels and slot props, while shared primitives used by three or more features live in `shared/`. Legacy dependencies are relocated behavior-preservingly; unrelated Stories code stays put.

**Tech Stack:** Next.js 14 App Router, React, TypeScript, Zustand, Jest/React Testing Library, ESLint 8 with import-boundary rules, Prettier, Tailwind CSS.

**Spec:** `Frontend/docs/superpowers/specs/2026-11-29-component-feature-migration-design.md`

## Global Constraints

- Scope is `Frontend/` only. Backend changes and backend Minors are non-goals.
- One plan covers all component groups; do not split it into sub-plans or sub-slices.
- `Frontend/components/` must end with zero files, and `components` must be removed from `LEGACY`.
- Every migrated file uses a kebab-case filename and a PascalCase named export. Public barrels use explicit named exports only; no `export *`.
- `app/` and features import other features only through `features/<feature>/index.ts`; no deep feature imports and no `@/components/...` references.
- Cross-feature dependencies are one-way through barrels or app-level slots. No import cycles and no boundary-rule suppressions.
- Feature layers: `ui/components` is presentational; `ui/containers` is the `"use client"` boundary; `client` may use `domain`; `domain` stays pure and never imports upward. Section 4 of the spec wins where section 3 placement wording conflicts.
- Legacy dependencies needed by migrated components move into the owning feature or `shared/`. Keep `services/Stories/**`, `services/mocks/**`, `lib/cookiesActions.ts`, and `lib/utils.ts`.
- Component tests colocate in the owning feature's `__tests__/` folder. Preserve intent, update mocks to the exact imported modules, and use no snapshots.
- All deferred frontend Minors in spec §8 are in scope. Backend Minors are not.
- Gates: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`, `npm run lint:full`, `npm run typecheck:full`, `npm run format:check`, `npm run build`. All must exit 0.
- Cypress runtime is not executed. Only `npx prettier --check 'cypress/**/*.{ts,tsx}'` and `npx tsc --noEmit -p cypress/tsconfig.json` run.
- Commits use exact file paths only. Never use `git add -A`, `git add .`, or a bare directory path. Protected dirty paths stay untouched and unstaged.
- Do not push, create a PR, merge, rewrite history, or delete a worktree.
- Format moved files with the project Prettier script; do not hand-format.
- `features/chat/index.ts` already exports a type named `Message`; the migrated UI container is exported as `ChatMessage`.
- `InfoChatBar` already accepts `children` and assigns `InfoChatBar.PersonalDrop`; preserve that behavior.
- Existing `shared/client/http.ts` is extended, never replaced.
- This is a behavior-preserving move, not an architecture rewrite: do not add module READMEs, co-located `*.styles.ts` files, `I`-prefix interface renames, or a new query layer. Those are separate follow-ups.

## Review Focus

- **Admin URL semantics:** the base must remain byte-for-byte `` `${process.env.NEXT_SERVER_IP}api/v1` ``. Because `features/**` forbids `process.env`, move only the env read into `shared/config/env.ts` as `` legacyServerApiPrefix = String(process.env.NEXT_SERVER_IP) ``; the gateway still concatenates `` `${legacyServerApiPrefix}api/v1` ``. Pinned in Task 8 Step 2 with exact endpoint assertions and an `rg` check for the absence of `publicConfig`/`serverConfig` in the gateway.
- **HTTP envelope semantics:** all five cases in `Frontend/tests/utils/apihandler.test.ts` move unchanged to `Frontend/tests/shared/client-http.test.ts` in Task 1 Step 1.
- **Generated avatar split:** `utils/genAvatar.tsx` is the function; `components/SideBar/Avatar.tsx` is the UI. Both characterization tests move in Task 1 Step 1.
- **Cypress selectors:** `sidebar-searchbar` and `newChatButton` are pinned in Task 6 Step 1; component-level selectors stay in `chats-search-bar.test.tsx` and `new-chat-button.test.tsx`.
- **Barrel mock completeness:** Task 3 Step 2, Task 4 Step 5, and Task 7 Step 2 require `...jest.requireActual("@/features/chat")` so relocated mocks keep the rest of the chat API.

## Deliverables by task

Each task ends with its named commit. Run the task's focused tests first, then all seven frontend gates (`npm test`, `npm run lint`, `npm run typecheck`, `npm run lint:full`, `npm run typecheck:full`, `npm run format:check`, `npm run build`) from `Frontend/` before committing. If a task explicitly gives a narrower gate set, run that set and still finish with all seven gates before the commit.

---

### Task 1: Seed shared primitives and relocate common legacy dependencies

**Files:**
- Create: `Frontend/shared/ui/generated-avatar.tsx`, `Frontend/shared/lib/api-response.ts`, `Frontend/shared/lib/file.ts`, `Frontend/shared/client/click-outside.ts`, `Frontend/features/chat/client/input-message-media.ts`, `Frontend/tests/shared/generated-avatar.test.tsx`
- Move: `Frontend/utils/icons.tsx` → `Frontend/shared/ui/icons.tsx`; `Frontend/utils/genAvatar.tsx` → `Frontend/shared/lib/gen-avatar.ts`; `Frontend/components/SideBar/Avatar.tsx` → `Frontend/shared/ui/generated-avatar.tsx`; `Frontend/types/SideBar.ts` → `Frontend/shared/lib/shell-props.ts`; `Frontend/types/api.d.ts` → `Frontend/shared/lib/api-response.ts`; `Frontend/utils/inputMessage.ts` → `Frontend/shared/lib/file.ts`; `Frontend/tests/utils/apihandler.test.ts` → `Frontend/tests/shared/client-http.test.ts`; `Frontend/tests/components/SideBar/Avatar.test.tsx` → `Frontend/tests/shared/generated-avatar.test.tsx`
- Modify (extend, do not replace): `Frontend/shared/client/http.ts`, `Frontend/features/chat/index.ts`
- Delete after inlining: `Frontend/lib/apiHandler.ts`, `Frontend/types/request.d.ts`
- Modify importers: `Frontend/app/stories/view/page.tsx`, `Frontend/components/AdminDashboard/AdminDashboard.tsx`, `Frontend/components/Channels/ChannelDropDownMenu.tsx`, `Frontend/components/Chats/InfoChatBar.tsx`, `Frontend/components/Chats/InputMessage/{AttachFiles,EmojiStickersGif,InputMessageButtons,ShowUploadedFiles,UploadFileOptions,UploadingAlert,VoiceNoteHandler}.tsx`, `Frontend/components/Contacts/{ContactsSearchBar,ContactsSideBar}.tsx`, `Frontend/components/GlobalSearch/{ContactsSearchBar,GlobalSearchSideBar}.tsx`, `Frontend/components/Groups/GroupDropDownMenu.tsx`, `Frontend/components/PersonalChats/PersonalDropDownMenu.tsx`, `Frontend/components/Settings/{Block,Nav}.tsx`, `Frontend/components/SideBar/{ChatsSearchBar,SideBar}.tsx`, `Frontend/components/Voicecalls/Voicecall.tsx`, `Frontend/services/AdminDashboard/index.ts`, `Frontend/services/Stories/Stories.ts`, `Frontend/services/User/index.ts`, `Frontend/tests/components/Chats/InfoChatBar.test.tsx`, `Frontend/tests/components/Contacts/{ContactsSearchBar,ContactsSideBar}.test.tsx`, `Frontend/tests/components/GlobalSearch/GlobalSearchSideBar.test.tsx`, `Frontend/tests/components/SideBar/ChatsSearchBar.test.tsx`

**Interfaces:**
- Consumes: existing exports from `utils/icons.tsx`, `utils/genAvatar.tsx`, `components/SideBar/Avatar.tsx`, `types/SideBar.ts`, `lib/apiHandler.ts`, `types/request.d.ts`, `types/api.d.ts`, `utils/inputMessage.ts`.
- Produces: `GeneratedAvatar` from `@/shared/ui/generated-avatar`; `genAvatar` from `@/shared/lib/gen-avatar`; shell state types from `@/shared/lib/shell-props`; default `apiHandler`, `ApiRequest`, and `HTTPMethod` from `@/shared/client/http`; `genericResponse`/`failResponse`/`successResponse` from `@/shared/lib/api-response`; `formatFileSize`/`getFileType`/`isAllowedFileSize`/`convertToBase64`/`capitalizeFirstLetter` from `@/shared/lib/file`; `checkClickOutside` from `@/shared/client/click-outside`; `compressMedia`/`compressImage`/`convertFileToImageVideo`/`KnowFileType` from `@/features/chat`.

- [ ] **Step 1: Move the characterization tests and verify they fail**

```bash
mkdir -p Frontend/tests/shared
git mv Frontend/tests/utils/apihandler.test.ts Frontend/tests/shared/client-http.test.ts
git mv Frontend/tests/components/SideBar/Avatar.test.tsx Frontend/tests/shared/generated-avatar.test.tsx
```

In `Frontend/tests/shared/client-http.test.ts`, replace only the first two imports:

```ts
import apiHandler, { type ApiRequest } from "@/shared/client/http";
```

Keep all five existing cases unchanged: JSON body, non-OK response still parsed, network error logging, missing body, and cache/revalidate passthrough.

In `Frontend/tests/shared/generated-avatar.test.tsx`, replace the imports and mock path:

```tsx
import { GeneratedAvatar } from "@/shared/ui/generated-avatar";
import { genAvatar } from "@/shared/lib/gen-avatar";

jest.mock("@/shared/lib/gen-avatar");
```

Keep both existing assertions and change `<Avatar ... />` to `<GeneratedAvatar ... />`.

Run: `cd Frontend && npm test -- --runInBand --silent tests/shared/client-http.test.ts tests/shared/generated-avatar.test.tsx`
Expected: FAIL because the new module paths/exports do not exist yet.

- [ ] **Step 2: Move and split the legacy files**

```bash
mkdir -p Frontend/shared/ui Frontend/shared/lib Frontend/shared/client
git mv Frontend/utils/icons.tsx Frontend/shared/ui/icons.tsx
git mv Frontend/utils/genAvatar.tsx Frontend/shared/lib/gen-avatar.ts
git mv Frontend/components/SideBar/Avatar.tsx Frontend/shared/ui/generated-avatar.tsx
git mv Frontend/types/SideBar.ts Frontend/shared/lib/shell-props.ts
git mv Frontend/types/api.d.ts Frontend/shared/lib/api-response.ts
git mv Frontend/utils/inputMessage.ts Frontend/shared/lib/file.ts
git rm Frontend/lib/apiHandler.ts Frontend/types/request.d.ts
```

`Frontend/utils/genAvatar.ts` does not exist; the function is in `genAvatar.tsx` and must move to `shared/lib/gen-avatar.ts` as-is. The generated-avatar UI lives in `components/SideBar/Avatar.tsx` and must become a named export:

```tsx
// Frontend/shared/ui/generated-avatar.tsx
import { genAvatar } from "../lib/gen-avatar";

export function GeneratedAvatar({ name }: { name: string }) {
  const avatarLetter = genAvatar(name || "Normal");

  return (
    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-blue-500 text-white">
      <span className="text-lg font-bold">{avatarLetter}</span>
    </div>
  );
}
```

In `Frontend/shared/lib/api-response.ts`, export all four current type aliases verbatim (`statusType`, `failResponse`, `successResponse<T>`, `genericResponse<T>`); currently only `genericResponse` is exported.

`Frontend/shared/lib/file.ts` keeps `capitalizeFirstLetter`, `formatFileSize`, `isAllowedFileSize`, `getFileType`, and `convertToBase64`. Move `checkClickOutside` into `Frontend/shared/client/click-outside.ts`. Move `KnowFileType`, `compressMedia`, `compressImage`, and `convertFileToImageVideo` into `Frontend/features/chat/client/input-message-media.ts`, preserving their bodies and the `browser-image-compression` import there.

- [ ] **Step 3: Extend the existing shared HTTP client and chat barrel**

Append to `Frontend/shared/client/http.ts` without changing `clientFetch` or the existing imports:

```ts
export type HTTPMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

export type ApiRequest = {
  endpoint: string;
  method: HTTPMethod;
  credentials?: "include";
  body?: unknown;
  cache: "force-cache" | "no-store" | "no-cache";
  revalidate?: number;
  headers?: Record<string, string>;
};

async function apiHandler({
  endpoint,
  method,
  credentials,
  headers,
  body,
  cache,
  revalidate,
}: ApiRequest) {
  // existing lib/apiHandler.ts body, verbatim
}

export default apiHandler;
```

Append to `Frontend/features/chat/index.ts`:

```ts
export {
  compressMedia,
  compressImage,
  convertFileToImageVideo,
  KnowFileType,
} from "./client/input-message-media";
```

- [ ] **Step 4: Rewrite all live imports**

```bash
rg -l '@/utils/icons' Frontend/app Frontend/components Frontend/features Frontend/services Frontend/shared Frontend/tests | xargs sed -i 's#@/utils/icons#@/shared/ui/icons#g'
rg -l '@/types/SideBar' Frontend/app Frontend/components Frontend/features Frontend/shared Frontend/tests | xargs sed -i 's#@/types/SideBar#@/shared/lib/shell-props#g'
rg -l '@/lib/apiHandler|@/types/request' Frontend/components Frontend/services Frontend/tests | xargs sed -i -e 's#@/lib/apiHandler#@/shared/client/http#g' -e 's#@/types/request#@/shared/client/http#g'
rg -l '@/types/api' Frontend/components Frontend/services Frontend/tests | xargs sed -i 's#@/types/api#@/shared/lib/api-response#g'
rg -l '@/components/SideBar/Avatar' Frontend/app Frontend/components Frontend/features Frontend/tests | xargs sed -i -e 's#@/components/SideBar/Avatar#@/shared/ui/generated-avatar#g' -e 's#import Avatar from#import { GeneratedAvatar as Avatar } from#g'
rg -l '@/utils/inputMessage' Frontend/components Frontend/tests | xargs sed -i 's#@/utils/inputMessage#@/shared/lib/file#g'
```

Then correct the three mixed imports by hand (legacy code may import `@/features/chat` but not a feature internal):
- `Frontend/components/Chats/InputMessage/EmojiStickersGif.tsx`: import `checkClickOutside` from `@/shared/client/click-outside`.
- `Frontend/components/Chats/InputMessage/UploadFileOptions.tsx`: import `checkClickOutside` from `@/shared/client/click-outside`, and `convertFileToImageVideo`/`compressMedia` from `@/features/chat`.
- `Frontend/app/stories/view/page.tsx` and `Frontend/tests/components/Chats/InfoChatBar.test.tsx`: rename the imported identifier and JSX/mock default to `GeneratedAvatar` where needed; do not leave a default `Avatar` import from the new module.

- [ ] **Step 5: Run the focused tests and gate**

Run: `cd Frontend && npm test -- --runInBand --silent tests/shared/client-http.test.ts tests/shared/generated-avatar.test.tsx tests/components/Chats/InfoChatBar.test.tsx tests/components/SideBar/ChatsSearchBar.test.tsx`
Expected: PASS.
Run: `cd Frontend && npm run lint:full && npm run typecheck:full && npm run format:check`
Expected: exit 0.

- [ ] **Step 6: Commit exact paths**

```bash
git add Frontend/shared/client/http.ts Frontend/shared/ui/icons.tsx Frontend/shared/ui/generated-avatar.tsx Frontend/shared/lib/gen-avatar.ts Frontend/shared/lib/shell-props.ts Frontend/shared/lib/api-response.ts Frontend/shared/lib/file.ts Frontend/shared/client/click-outside.ts Frontend/features/chat/client/input-message-media.ts Frontend/features/chat/index.ts Frontend/tests/shared/client-http.test.ts Frontend/tests/shared/generated-avatar.test.tsx Frontend/tests/utils/apihandler.test.ts Frontend/tests/components/SideBar/Avatar.test.tsx Frontend/lib/apiHandler.ts Frontend/types/request.d.ts Frontend/utils/icons.tsx Frontend/utils/genAvatar.tsx Frontend/utils/inputMessage.ts Frontend/types/SideBar.ts Frontend/types/api.d.ts Frontend/components/SideBar/Avatar.tsx
git add Frontend/app/stories/view/page.tsx Frontend/components/AdminDashboard/AdminDashboard.tsx Frontend/components/Channels/ChannelDropDownMenu.tsx Frontend/components/Chats/InfoChatBar.tsx Frontend/components/Chats/InputMessage/AttachFiles.tsx Frontend/components/Chats/InputMessage/EmojiStickersGif.tsx Frontend/components/Chats/InputMessage/InputMessageButtons.tsx Frontend/components/Chats/InputMessage/ShowUploadedFiles.tsx Frontend/components/Chats/InputMessage/UploadFileOptions.tsx Frontend/components/Chats/InputMessage/UploadingAlert.tsx Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx Frontend/components/Contacts/ContactsSearchBar.tsx Frontend/components/Contacts/ContactsSideBar.tsx Frontend/components/GlobalSearch/ContactsSearchBar.tsx Frontend/components/GlobalSearch/GlobalSearchSideBar.tsx Frontend/components/Groups/GroupDropDownMenu.tsx Frontend/components/PersonalChats/PersonalDropDownMenu.tsx Frontend/components/Settings/Block.tsx Frontend/components/Settings/Nav.tsx Frontend/components/SideBar/ChatsSearchBar.tsx Frontend/components/SideBar/SideBar.tsx Frontend/components/Voicecalls/Voicecall.tsx Frontend/services/AdminDashboard/index.ts Frontend/services/Stories/Stories.ts Frontend/services/User/index.ts Frontend/tests/components/Chats/InfoChatBar.test.tsx Frontend/tests/components/Contacts/ContactsSearchBar.test.tsx Frontend/tests/components/Contacts/ContactsSideBar.test.tsx Frontend/tests/components/GlobalSearch/GlobalSearchSideBar.test.tsx Frontend/tests/components/SideBar/ChatsSearchBar.test.tsx
git commit -m "refactor(frontend): seed shared primitives"
```

---

### Task 2: Migrate Settings shell, viewer store, and frontend Minors

**Files:**
- Create: `Frontend/features/auth/client/viewer-store.tsx`, `Frontend/features/auth/domain/viewer.ts`, `Frontend/features/settings/domain/navigation.ts`, `Frontend/features/settings/client/navigation.ts`, `Frontend/features/settings/ui/components/submit-status.tsx`
- Move: `Frontend/store/user.ts` → `Frontend/features/auth/client/viewer-store.tsx`; `Frontend/components/Settings/{Avatar,DisplayInfo}.tsx` → `Frontend/features/settings/ui/components/`; `Frontend/components/Settings/{Block,Devices,DisplayInfoList,Logout,Nav,PersonalSettings,PrivacySecurity,Privacy,SettingsOptions,ShowProfileInfo,UpdateProfile}.tsx` → `Frontend/features/settings/ui/containers/`; `Frontend/features/settings/ui/components/storage-settings.tsx` → `Frontend/features/settings/ui/containers/storage-settings.tsx`; `Frontend/tests/components/Setting/*` → `Frontend/features/settings/__tests__/ui/`
- Modify: `Frontend/features/settings/index.ts`, `Frontend/features/settings/contract/{inputs,blocks}.ts`, `Frontend/features/settings/server/{cache,commands}.ts`, `Frontend/features/settings/client/use-settings.ts`, `Frontend/features/settings/ui/components/{profile-form,privacy-options,devices-list,blocked-users}.tsx`, `Frontend/features/settings/ui/containers/{storage-settings,settings-container,privacy-security}.tsx`, `Frontend/tests/settings/{contract,server,provider,blocks,sessions,settings-container,ui-state,upload-gate}.*`, `Frontend/app/page.tsx`, `Frontend/tests/auth/home-hydration.test.tsx`, `Frontend/docs/superpowers/follow-ups.md`, `Frontend/docs/superpowers/remaining-audit-findings.md`, `.superpowers/sdd/2026-11-29-settings-integration/task-5-report.md`, `.superpowers/sdd/2026-11-29-settings-integration/task-10-report.md`

**Interfaces:**
- Consumes: `useSettings`, `useSettingsActions`, `useSettingsPageType`, `unblockUserAction`, `revokeSessionAction`, `canUpload` from `features/settings`; `getViewerAction` from `features/auth`.
- Produces: `useWhoAmI` from `@/features/auth`; `WhoAmI` and `useWhoAmIType` types from `@/features/auth`; `AvatarPhoto`, `DisplayInfo`, `Block`, `Devices`, `DisplayInfoList`, `Logout`, `Nav`, `PersonalSettings`, `PrivacySecurity`, `Privacy`, `SettingsOptions`, `ShowProfileInfo`, `ProfileUpdate`, `StorageSettings`, `SubmitStatus`, `SubmitStatusValue`, `handleOnClick` from `@/features/settings`. All submit statuses use `SubmitStatusValue = "idle" | "saving" | "success" | "error" | "no-change"`.

- [ ] **Step 1: Move the viewer store and Settings shell files**

```bash
mkdir -p Frontend/features/auth/client Frontend/features/auth/domain Frontend/features/settings/ui/components Frontend/features/settings/ui/containers Frontend/features/settings/__tests__/ui
git mv Frontend/store/user.ts Frontend/features/auth/client/viewer-store.tsx
git mv Frontend/components/Settings/Avatar.tsx Frontend/features/settings/ui/components/avatar.tsx
git mv Frontend/components/Settings/DisplayInfo.tsx Frontend/features/settings/ui/components/display-info.tsx
git mv Frontend/features/settings/ui/components/storage-settings.tsx Frontend/features/settings/ui/containers/storage-settings.tsx
git mv Frontend/components/Settings/Block.tsx Frontend/features/settings/ui/containers/block.tsx
git mv Frontend/components/Settings/Devices.tsx Frontend/features/settings/ui/containers/devices.tsx
git mv Frontend/components/Settings/DisplayInfoList.tsx Frontend/features/settings/ui/containers/display-info-list.tsx
git mv Frontend/components/Settings/Logout.tsx Frontend/features/settings/ui/containers/logout.tsx
git mv Frontend/components/Settings/Nav.tsx Frontend/features/settings/ui/containers/nav.tsx
git mv Frontend/components/Settings/PersonalSettings.tsx Frontend/features/settings/ui/containers/personal-settings.tsx
git mv Frontend/components/Settings/PrivacySecurity.tsx Frontend/features/settings/ui/containers/privacy-security.tsx
git mv Frontend/components/Settings/Privacy.tsx Frontend/features/settings/ui/containers/privacy.tsx
git mv Frontend/components/Settings/SettingsOptions.tsx Frontend/features/settings/ui/containers/settings-options.tsx
git mv Frontend/components/Settings/ShowProfileInfo.tsx Frontend/features/settings/ui/containers/show-profile-info.tsx
git mv Frontend/components/Settings/UpdateProfile.tsx Frontend/features/settings/ui/containers/profile-update.tsx
git mv Frontend/tests/components/Setting/Devices.test.tsx Frontend/features/settings/__tests__/ui/devices.test.tsx
git mv Frontend/tests/components/Setting/DisplayInfo.test.tsx Frontend/features/settings/__tests__/ui/display-info.test.tsx
git mv Frontend/tests/components/Setting/DisplayInfoList.test.tsx Frontend/features/settings/__tests__/ui/display-info-list.test.tsx
git mv Frontend/tests/components/Setting/Logout.test.tsx Frontend/features/settings/__tests__/ui/logout.test.tsx
git mv Frontend/tests/components/Setting/PrivacySecurity.test.tsx Frontend/features/settings/__tests__/ui/privacy-security.test.tsx
git mv Frontend/tests/components/Setting/SettingsOptions.test.tsx Frontend/features/settings/__tests__/ui/settings-options.test.tsx
git mv Frontend/tests/components/Setting/ShowProfileInfo.test.tsx Frontend/features/settings/__tests__/ui/show-profile-info.test.tsx
git mv Frontend/tests/components/Setting/ProfileForm.test.tsx Frontend/features/settings/__tests__/ui/profile-form.test.tsx
git mv Frontend/tests/components/Setting/RadioComponent.test.tsx Frontend/features/settings/__tests__/ui/privacy-options.test.tsx
git mv Frontend/tests/components/Setting/Storage.test.tsx Frontend/features/settings/__tests__/ui/storage-settings.test.tsx
```

- [ ] **Step 2: Rewrite Settings shell imports to local layers**

Use this exact replacement in the moved files:

```bash
rg -l 'from "@/features/settings"' Frontend/features/settings/ui Frontend/features/settings/__tests__/ui | xargs sed -i 's#from "@/features/settings"#from "../../client/use-settings"#g'
```

Then correct each file individually:
- `devices.tsx`, `logout.tsx`, `nav.tsx`, `personal-settings.tsx`, `privacy.tsx`, `settings-options.tsx`, `profile-update.tsx`: change the import to `from "../../client/ui-state"`.
- `privacy-security.tsx`: use `import { useSettings } from "../../client/use-settings";` and `import { useSettingsPageType, useWhoCanAttributes } from "../../client/ui-state";`. Keep `handleWhoCan` and all four `setWhoCanAttributes(...)` calls: `components/Settings/Privacy.tsx` renders `attribute.title` from that store and `privacy-security.test.tsx` pins every call, so the mapping is live behavior. The ledger's "dead draft mapping" was the duplicate local draft in the already-deleted legacy `RadioComponent.tsx`; do not delete the live store path. Change `import { PrivacyOptionsEnum, PrivacyTitleEnum } from "@/types/settings";` to `import type { PrivacyOptionsEnum, PrivacyTitleEnum } from "../../domain/navigation";`.
- `display-info-list.tsx`, `show-profile-info.tsx`: keep `../../client/use-settings`.
- `block.tsx`: replace `@/services/User`, `@/store/user`, and `@/types/api` imports with `../../client/use-settings` and `../../actions/blocks`; use `BlockedUser` from `../../domain/settings`.
- `ui/containers/storage-settings.tsx` imports `canUpload` from `../../client/upload-gate`, `SubmitStatus` from `../components/submit-status`, and uses local slider state. Update `settings-container.tsx` to import it from `./storage-settings` instead of `../components/storage-settings`.
- Replace legacy relative imports: `./Nav` → `./nav`, `./SettingsOptions` → `./settings-options`, `./ShowProfileInfo` → `./show-profile-info`, `./DisplayInfo` → `../components/display-info`, `./Avatar` → `../components/avatar`, `./Logout` → `./logout`, `./Block` → `./block`, `./Devices` → `./devices`.
- Replace `@/utils/settings` with `../../client/navigation` in `settings-options.tsx` and `privacy-security.tsx`.
- Replace `@/utils/icons` with `@/shared/ui/icons` in `nav.tsx`.
- Convert default exports to named exports: `export default X;` → `export function X(...)` (keep the body and props type). Preserve the `Nav.SettingsButtons = NavSettingsButtons;` static assignment on the named `Nav` export.

Create `Frontend/features/settings/domain/navigation.ts` with these six type shapes copied verbatim from `Frontend/types/settings.ts`:

```ts
export type PrivacyOptionsEnum = "everyone" | "contacts" | "nobody";
export type PageNameEnum =
  | "Personal Settings"
  | "Block"
  | "Profile Update"
  | "Devices"
  | "Privacy Settings"
  | "Privacy"
  | "Storage"
  | null;
export type SettingsPageName = {
  settingPageName: PageNameEnum;
  setPageName: (pageName: PageNameEnum) => void;
};
export type PrivacyTitleEnum = "Last Seen" | "Profile Photo" | "Stories" | "Read Receipts";
export type WhoCanAttributeObject = {
  privacyName: string;
  title: PrivacyTitleEnum;
  value: PrivacyOptionsEnum;
};
export type WhoCanAttributes = {
  attribute: WhoCanAttributeObject;
  setWhoCanAttributes: (newValues: WhoCanAttributeObject) => void;
};
```

Create `Frontend/features/settings/client/navigation.ts` with the behavior-identical click helper:

```ts
import type { MouseEvent } from "react";

import type { PageNameEnum } from "../domain/navigation";

export function handleOnClick(
  event: MouseEvent<HTMLButtonElement>,
  pageName: PageNameEnum,
  setPageName: (pageName: PageNameEnum) => void,
) {
  event.preventDefault();
  setPageName(pageName);
}
```

`getIp` in `Frontend/utils/settings.ts` has no callers: `rg -n 'getIp' Frontend/app Frontend/components Frontend/features Frontend/services Frontend/shared Frontend/tests Frontend/cypress` must return no output. Do not migrate it; delete it together with `Frontend/utils/settings.ts` in Task 9.

Update the relocated Settings shell tests to mock the modules their components now import, not the old barrel:

| Moved test | Change |
| --- | --- |
| `devices.test.tsx` | Import `Devices` from `../../ui/containers/devices` and `useSettingsPageType` from `../../client/ui-state`; replace `jest.mock("@/features/settings", ...)` with `jest.mock("../../client/ui-state", () => ({ useSettingsPageType: jest.fn() }))`; replace the Nav mock path `../../../components/Settings/Nav` with `../../ui/containers/nav` and its `default:` key with `Nav:` because the migrated component is a named export. |
| `privacy-security.test.tsx` | Import the component from `../../ui/containers/privacy-security`; import `useSettings` from `../../client/use-settings`, `useSettingsPageType` and `useWhoCanAttributes` from `../../client/ui-state`, and `handleOnClick` from `../../client/navigation`; replace the barrel mock with mocks of those three deep modules and replace `jest.mock("../../../utils/settings", ...)` with `jest.mock("../../client/navigation", () => ({ handleOnClick: jest.fn() }))`. Keep every `setWhoCanAttributes` assertion unchanged. |
| `settings-options.test.tsx` | Import the component from `../../ui/containers/settings-options`, `useSettingsPageType` from `../../client/ui-state`, and `* as settingsUtils` from `../../client/navigation`; mock `../../client/ui-state` and `../../client/navigation` instead of the barrel and `../../../utils/settings`. |
| `logout.test.tsx` | Import `Logout` from `../../ui/containers/logout` and `useSettingsPageType` from `../../client/ui-state`; mock `../../client/ui-state`; keep the `@/features/auth` mock. |
| `display-info-list.test.tsx` | Import the component from `../../ui/containers/display-info-list`; mock `../../client/use-settings` instead of `@/features/settings`. |
| `display-info.test.tsx` | Import the component from `../../ui/components/display-info`; no mocks change. |
| `show-profile-info.test.tsx` | Import the component from `../../ui/containers/show-profile-info`; mock `../../client/use-settings`; replace the `../../../components/Settings/Avatar.tsx` default mock with `jest.mock("../../ui/components/avatar", () => ({ AvatarPhoto: ({ prop }: AvatarProp) => prop.url && <Image ... /> }))` so it matches the named `AvatarPhoto` import. |
| `profile-form.test.tsx`, `privacy-options.test.tsx` | Keep their existing `@/features/settings/...` imports; only the destination filename of `RadioComponent.test.tsx` changes. |
| `storage-settings.test.tsx` | Import `StorageSettings` from `../../ui/containers/storage-settings`, and change both `status="saved"` occurrences to `status="success"` to match the unified status value. |

- [ ] **Step 3: Add the viewer store to the auth barrel and update app imports**

Create `Frontend/features/auth/domain/viewer.ts` with the current `WhoAmI`/`useWhoAmIType` shapes copied verbatim. Change `viewer-store.tsx` to import the types from `../domain/viewer` and export only `useWhoAmI`; delete `useBlockUsers` and `useIsFirstTimeChat` and their types.

```ts
// Frontend/features/auth/index.ts — append
export { useWhoAmI } from "./client/viewer-store";
export type { WhoAmI, useWhoAmIType } from "./domain/viewer";
```

```ts
// Frontend/app/page.tsx
import { getViewerAction, useWhoAmI } from "@/features/auth";
```

```ts
// Frontend/tests/auth/home-hydration.test.tsx
import { getViewerAction, useWhoAmI } from "@/features/auth";
jest.mock("@/features/auth", () => ({
  ...jest.requireActual("@/features/auth"),
  getViewerAction: jest.fn(),
  useWhoAmI: jest.fn(),
}));
// delete jest.mock("@/store/user", ...)
```

- [ ] **Step 4: Write failing tests for the Minors before fixing them**

```tsx
// Frontend/features/settings/__tests__/ui/storage-settings.test.tsx — add
import { StorageSettings } from "../../ui/containers/storage-settings";

it("reports no changes with status text and keeps the slider label in sync", async () => {
  const onSave = jest.fn();
  render(
    <StorageSettings
      storage={{ autoDownloadSizeLimit: 50, maxLimitFileSize: 50 }}
      onSave={onSave}
      status="no-change"
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /save/i }));
  expect(screen.getByRole("status")).toHaveTextContent("No changes to save.");
  expect(onSave).toHaveBeenCalledWith({});
  fireEvent.change(screen.getByRole("slider", { name: /auto download/i }), {
    target: { value: "75" },
  });
  expect(screen.getByText("75 MB")).toBeInTheDocument();
});

it("uses an alert role for a failed save", () => {
  render(
    <StorageSettings
      storage={{ autoDownloadSizeLimit: 50, maxLimitFileSize: 50 }}
      onSave={jest.fn()}
      status="error"
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Could not save.");
});
```

```tsx
// Frontend/features/settings/__tests__/ui/devices-list.test.tsx — add
it("disables pending session actions and removes metadata only when absent", () => {
  render(
    <DevicesList
      sessions={[{ id: "s1", current: false, lastUsedAt: null, clientIp: null }]}
      onRevoke={jest.fn()}
      pendingId="s1"
    />,
  );
  expect(screen.getByRole("button", { name: /revoke/i })).toBeDisabled();
  expect(screen.queryByTestId("session-metadata")).toBeNull();
});

it("renders session metadata when present", () => {
  render(
    <DevicesList
      sessions={[{ id: "s2", current: false, lastUsedAt: "2026-11-29", clientIp: null }]}
      onRevoke={jest.fn()}
      pendingId={null}
    />,
  );
  expect(screen.getByTestId("session-metadata")).toHaveTextContent("2026-11-29");
});
```

```ts
// Frontend/tests/settings/upload-gate.test.tsx — replace the inert mock
import { canUpload as publicCanUpload } from "@/features/settings";
import { canUpload } from "@/features/settings/client/upload-gate";

it("exports the same upload gate from the public barrel", () => {
  expect(publicCanUpload).toBe(canUpload);
});
```

Run: `cd Frontend && npm test -- --runInBand --silent features/settings/__tests__/ui/storage-settings.test.tsx features/settings/__tests__/ui/devices-list.test.tsx tests/settings/upload-gate.test.tsx`
Expected: FAIL (missing `no-change` status, `alert` role, live MB label, pending disabled state, `data-testid`, or identity assertion).

- [ ] **Step 5: Fix the Minors**

- Delete `blockUserSchema` from `features/settings/contract/blocks.ts`; make `userIdSchema` in `contract/inputs.ts` the only schema; update `tests/settings/contract.test.ts`.
- Remove `revalidateTag` and `settingsCache.invalidate` from `features/settings/server/cache.ts`; remove every `invalidate(...)` call from `features/settings/server/commands.ts`; update `tests/settings/server.test.ts` to assert command outputs directly.
- Remove `useMemo` from `features/settings/client/use-settings.ts`; return the constant actions object directly. In `tests/settings/provider.test.tsx`, replace exact `Object.keys` order with `expect(Object.keys(actions).sort()).toEqual([...].sort())`.
- Add `features/settings/ui/components/submit-status.tsx`:

```tsx
export type SubmitStatusValue = "idle" | "saving" | "success" | "error" | "no-change";

const statusText: Record<Exclude<SubmitStatusValue, "idle">, string> = {
  saving: "Saving...",
  success: "Saved.",
  error: "Could not save.",
  "no-change": "No changes to save.",
};

export function SubmitStatus({ status }: { status: SubmitStatusValue }) {
  if (status === "idle") return null;
  return (
    <p
      role={status === "error" ? "alert" : "status"}
      className={`text-sm ${status === "error" ? "text-red-900" : "text-blue-700"}`}
    >
      {statusText[status]}
    </p>
  );
}
```

Use it in `profile-form.tsx`, `privacy-options.tsx`, and `ui/containers/storage-settings.tsx`. Rename the old `saved` status value to `success` in all three components, their tests, and `settings-container.tsx`; visible copy stays `Saved.`. Errors use `role="alert"`; saving/success/no-change use `role="status"`. In `storage-settings.tsx`, use `useState` to mirror both sliders, derive the MB labels from that state, call `onSave(changes)` even when `changes` is empty, and show exactly `No changes to save.` when the container reports `no-change` after a no-op save.
- In `devices-list.tsx`, add `pendingId?: string | null`, disable buttons when `pendingId === session.id`, and render a metadata span with `data-testid="session-metadata"` only when `lastUsedAt || clientIp`. In `blocked-users.tsx`, add the same `pendingId` pattern and a pending-disabled assertion. In `settings-container.tsx`, track pending ids in state, set them before awaiting, and clear them only after the action settles; never remove state on a failed action. Add a no-op save case that sets status to `no-change` without calling the server action.
- In `tests/settings/blocks.test.tsx`, drive failure through the real container path, not a test-local `onUnblock` closure.
- In `features/settings/client/ui-state.ts`, delete the six locally mirrored type aliases and the `Mirrors @/types/settings` comment; add `import type { PageNameEnum, SettingsPageName, PrivacyTitleEnum, PrivacyOptionsEnum, WhoCanAttributeObject, WhoCanAttributes } from "../domain/navigation";` and leave both `create(...)` calls verbatim.
- In `tests/settings/ui-state.test.ts`, replace `import type { PageNameEnum, WhoCanAttributeObject } from "@/types/settings";` with `import type { PageNameEnum, WhoCanAttributeObject } from "@/features/settings/domain/navigation";` and pin full enum families (all seven `PageNameEnum` values including `null`, all four `PrivacyTitleEnum` values, and all three `PrivacyOptionsEnum` values) instead of single sample values.
- Delete `@services/User` after `block.tsx` no longer calls it.
- Docs-only: change "eleven actions" to "ten actions" in `.superpowers/sdd/2026-11-29-settings-integration/task-5-report.md`; change the `UploadingAlert.test.tsx` wording from added to modified in `task-10-report.md`; separate resolved settings areas from the open Cypress helper gap in `Frontend/docs/superpowers/follow-ups.md` and `Frontend/docs/superpowers/remaining-audit-findings.md`.

- [ ] **Step 6: Add and export the public API, then run gates**

```ts
// Frontend/features/settings/index.ts — replace the existing export block with these exact lines
export { AvatarPhoto } from "./ui/components/avatar";
export { DisplayInfo } from "./ui/components/display-info";
export { SubmitStatus, type SubmitStatusValue } from "./ui/components/submit-status";
export { Block } from "./ui/containers/block";
export { Devices } from "./ui/containers/devices";
export { DisplayInfoList } from "./ui/containers/display-info-list";
export { Logout } from "./ui/containers/logout";
export { Nav } from "./ui/containers/nav";
export { PersonalSettings } from "./ui/containers/personal-settings";
export { PrivacySecurity } from "./ui/containers/privacy-security";
export { Privacy } from "./ui/containers/privacy";
export { SettingsOptions } from "./ui/containers/settings-options";
export { ShowProfileInfo } from "./ui/containers/show-profile-info";
export { ProfileUpdate } from "./ui/containers/profile-update";
export { StorageSettings } from "./ui/containers/storage-settings";
export { handleOnClick } from "./client/navigation";
export type { PageNameEnum, PrivacyOptionsEnum, PrivacyTitleEnum, WhoCanAttributeObject } from "./domain/navigation";
```

Run: `cd Frontend && npm test -- --runInBand --silent` then all seven gates.
Expected: PASS.

- [ ] **Step 7: Commit exact paths**

```bash
git add Frontend/features/auth/client/viewer-store.tsx Frontend/features/auth/domain/viewer.ts Frontend/features/auth/index.ts Frontend/features/settings/index.ts Frontend/features/settings/contract/inputs.ts Frontend/features/settings/contract/blocks.ts Frontend/features/settings/server/cache.ts Frontend/features/settings/server/commands.ts Frontend/features/settings/client/use-settings.ts Frontend/features/settings/client/navigation.ts Frontend/features/settings/domain/navigation.ts Frontend/features/settings/ui/components/avatar.tsx Frontend/features/settings/ui/components/display-info.tsx Frontend/features/settings/ui/components/submit-status.tsx Frontend/features/settings/ui/components/profile-form.tsx Frontend/features/settings/ui/components/privacy-options.tsx Frontend/features/settings/ui/components/storage-settings.tsx Frontend/features/settings/ui/containers/storage-settings.tsx Frontend/features/settings/ui/containers/block.tsx Frontend/features/settings/ui/containers/devices.tsx Frontend/features/settings/ui/containers/display-info-list.tsx Frontend/features/settings/ui/containers/logout.tsx Frontend/features/settings/ui/containers/nav.tsx Frontend/features/settings/ui/containers/personal-settings.tsx Frontend/features/settings/ui/containers/privacy-security.tsx Frontend/features/settings/ui/containers/privacy.tsx Frontend/features/settings/ui/containers/settings-options.tsx Frontend/features/settings/ui/containers/show-profile-info.tsx Frontend/features/settings/ui/containers/profile-update.tsx Frontend/features/settings/ui/components/devices-list.tsx Frontend/features/settings/ui/components/blocked-users.tsx Frontend/features/settings/ui/containers/settings-container.tsx
git add Frontend/features/settings/__tests__/ui/devices.test.tsx Frontend/features/settings/__tests__/ui/display-info.test.tsx Frontend/features/settings/__tests__/ui/display-info-list.test.tsx Frontend/features/settings/__tests__/ui/logout.test.tsx Frontend/features/settings/__tests__/ui/privacy-security.test.tsx Frontend/features/settings/__tests__/ui/settings-options.test.tsx Frontend/features/settings/__tests__/ui/show-profile-info.test.tsx Frontend/features/settings/__tests__/ui/profile-form.test.tsx Frontend/features/settings/__tests__/ui/privacy-options.test.tsx Frontend/features/settings/__tests__/ui/storage-settings.test.tsx
git add Frontend/app/page.tsx Frontend/tests/auth/home-hydration.test.tsx Frontend/tests/settings/contract.test.ts Frontend/tests/settings/server.test.ts Frontend/tests/settings/provider.test.tsx Frontend/tests/settings/blocks.test.tsx Frontend/tests/settings/sessions.test.tsx Frontend/tests/settings/settings-container.test.tsx Frontend/tests/settings/ui-state.test.ts Frontend/tests/settings/upload-gate.test.tsx
git add Frontend/store/user.ts Frontend/services/User/index.ts Frontend/components/Settings/Avatar.tsx Frontend/components/Settings/PersonalSettings.tsx Frontend/components/Settings/DisplayInfoList.tsx Frontend/components/Settings/Devices.tsx Frontend/components/Settings/SettingsOptions.tsx Frontend/components/Settings/PrivacySecurity.tsx Frontend/components/Settings/Logout.tsx Frontend/components/Settings/Privacy.tsx Frontend/components/Settings/Nav.tsx Frontend/components/Settings/Block.tsx Frontend/components/Settings/UpdateProfile.tsx Frontend/components/Settings/ShowProfileInfo.tsx Frontend/components/Settings/DisplayInfo.tsx Frontend/tests/components/Setting/Devices.test.tsx Frontend/tests/components/Setting/DisplayInfo.test.tsx Frontend/tests/components/Setting/DisplayInfoList.test.tsx Frontend/tests/components/Setting/Logout.test.tsx Frontend/tests/components/Setting/PrivacySecurity.test.tsx Frontend/tests/components/Setting/SettingsOptions.test.tsx Frontend/tests/components/Setting/ShowProfileInfo.test.tsx Frontend/tests/components/Setting/ProfileForm.test.tsx Frontend/tests/components/Setting/RadioComponent.test.tsx Frontend/tests/components/Setting/Storage.test.tsx
git add Frontend/docs/superpowers/follow-ups.md Frontend/docs/superpowers/remaining-audit-findings.md .superpowers/sdd/2026-11-29-settings-integration/task-5-report.md .superpowers/sdd/2026-11-29-settings-integration/task-10-report.md
git commit -m "refactor(frontend): migrate settings shell and fix deferred minors"
```

---

### Task 3: Relocate chat dependencies and migrate message UI

**Files:**
- Create: `Frontend/features/chat/client/{message-provider.tsx,stickers-data.ts}`, `Frontend/features/chat/domain/{input-message.ts,message.ts,message-presentation.ts}`
- Move: `Frontend/store/inputMessage.ts`, `Frontend/provider/MessageProvider/MessageProvider.ts`, `Frontend/types/inputMessage.d.ts`, `Frontend/types/Message.d.ts`, `Frontend/data.ts`, `Frontend/components/Chats/Message/*`, `Frontend/components/Chats/message-presentation.ts`, `Frontend/components/Chats/ChatSearchResults.tsx`, matching tests, `Frontend/tests/__mocks__/provider/MessageProvider/MessageProvider.ts`
- Modify: `Frontend/features/chat/index.ts`, all chat tests that import moved paths

**Interfaces:**
- Consumes: `useChatActions`, `useChatStore`, `useChatSearch`, `displayNameFor`, `isTombstone`, `Message`, `MessageType` from existing `features/chat`.
- Produces: all nine input-message store hooks, `MessageContext`, `useMessageContext`, `Stickers`, `Gifs`, `presentationalFields`, `ChatMessage`, `MessageText`, `MessageCreatedAt`, `MessageImage`, `MessageVideo`, `MessageFile`, `VoiceMessage`, `MessageLoading`, `MessageDialog`, `DeleteMessage`, `EditMessage`, `ForwardMessage`, `PinnedMessage` from `@/features/chat`.

- [ ] **Step 1: Move dependency and message files**

```bash
mkdir -p Frontend/features/chat/client/__mocks__ Frontend/features/chat/domain Frontend/features/chat/ui/components/message Frontend/features/chat/ui/containers/message Frontend/features/chat/__tests__/components/message Frontend/features/chat/__tests__/containers/message
git mv Frontend/store/inputMessage.ts Frontend/features/chat/client/input-message-store.tsx
git mv Frontend/provider/MessageProvider/MessageProvider.ts Frontend/features/chat/client/message-provider.tsx
git mv Frontend/tests/__mocks__/provider/MessageProvider/MessageProvider.ts Frontend/features/chat/client/__mocks__/message-provider.tsx
git mv Frontend/types/inputMessage.d.ts Frontend/features/chat/domain/input-message.ts
git mv Frontend/types/Message.d.ts Frontend/features/chat/domain/message.ts
git mv Frontend/data.ts Frontend/features/chat/client/stickers-data.ts
git mv Frontend/components/Chats/message-presentation.ts Frontend/features/chat/domain/message-presentation.ts
git mv Frontend/components/Chats/ChatSearchResults.tsx Frontend/features/chat/ui/components/chat-search-results.tsx
```

```bash
git mv Frontend/components/Chats/Message/MessageText.tsx Frontend/features/chat/ui/components/message/message-text.tsx
git mv Frontend/components/Chats/Message/MessageCreatedAt.tsx Frontend/features/chat/ui/components/message/message-created-at.tsx
git mv Frontend/components/Chats/Message/MessageImage.tsx Frontend/features/chat/ui/components/message/message-image.tsx
git mv Frontend/components/Chats/Message/MessageVideo.tsx Frontend/features/chat/ui/components/message/message-video.tsx
git mv Frontend/components/Chats/Message/MessageFile.tsx Frontend/features/chat/ui/components/message/message-file.tsx
git mv Frontend/components/Chats/Message/VoiceMessage.tsx Frontend/features/chat/ui/components/message/voice-message.tsx
git mv Frontend/components/Chats/Message/MessageLoading.tsx Frontend/features/chat/ui/components/message/message-loading.tsx
git mv Frontend/components/Chats/Message/Message.tsx Frontend/features/chat/ui/containers/message/message.tsx
git mv Frontend/components/Chats/Message/MessageDialog.tsx Frontend/features/chat/ui/containers/message/message-dialog.tsx
git mv Frontend/components/Chats/Message/DeleteMessage.tsx Frontend/features/chat/ui/containers/message/delete-message.tsx
git mv Frontend/components/Chats/Message/EditMessage.tsx Frontend/features/chat/ui/containers/message/edit-message.tsx
git mv Frontend/components/Chats/Message/ForwardMessage.tsx Frontend/features/chat/ui/containers/message/forward-message.tsx
git mv Frontend/components/Chats/Message/PinnedMessage.tsx Frontend/features/chat/ui/containers/message/pinned-message.tsx
```

Move the matching tests with one explicit `git mv` per file:

```bash
git mv Frontend/tests/components/Chats/Message/MessageFile.test.tsx Frontend/features/chat/__tests__/components/message/message-file.test.tsx
git mv Frontend/tests/components/Message/MessageImage.test.tsx Frontend/features/chat/__tests__/components/message/message-image.test.tsx
git mv Frontend/tests/components/Message/MessageVideo.test.tsx Frontend/features/chat/__tests__/components/message/message-video.test.tsx
git mv Frontend/tests/components/Chats/ChatSearchResults.test.tsx Frontend/features/chat/__tests__/components/chat-search-results.test.tsx
git mv Frontend/tests/components/Message/Message.test.tsx Frontend/features/chat/__tests__/containers/message/message.test.tsx
git mv Frontend/tests/components/Chats/Message/MessageDialog.test.tsx Frontend/features/chat/__tests__/containers/message/message-dialog.test.tsx
git mv Frontend/tests/components/Chats/Message/DeleteMessage.test.tsx Frontend/features/chat/__tests__/containers/message/delete-message.test.tsx
git mv Frontend/tests/components/Chats/Message/EditMessage.test.tsx Frontend/features/chat/__tests__/containers/message/edit-message.test.tsx
```

- [ ] **Step 2: Rewrite import specifiers**

```bash
rg -l '@/store/inputMessage' Frontend/features/chat Frontend/tests | xargs sed -i 's#@/store/inputMessage#@/features/chat/client/input-message-store#g'
rg -l '@/provider/MessageProvider/MessageProvider' Frontend/features/chat Frontend/tests | xargs sed -i 's#@/provider/MessageProvider/MessageProvider#@/features/chat/client/message-provider#g'
rg -l '@/types/inputMessage' Frontend/features/chat Frontend/tests | xargs sed -i 's#@/types/inputMessage#@/features/chat/domain/input-message#g'
rg -l '@/types/Message' Frontend/features/chat Frontend/tests | xargs sed -i 's#@/types/Message#@/features/chat/domain/message#g'
rg -l '@/data' Frontend/features/chat Frontend/tests | xargs sed -i 's#@/data#@/features/chat/client/stickers-data#g'
```

Inside moved message files, replace `./Message/*` with `./<kebab-name>`, `./message-presentation` with `../../domain/message-presentation`, and self-barrel imports with relative paths to `../../client/hooks`, `../../client/chat-store`, or `../../domain/chat`. Rename the migrated component's identifier and JSX tag from `Message` to `ChatMessage` inside `message.tsx` and every importer. In each relocated test, replace legacy component imports with named exports from `@/features/chat` and merge multiple `@/features/chat` mocks into one factory using `...jest.requireActual("@/features/chat")`.

`Frontend/features/chat/client/input-message-media.ts` was created in Task 1; verify its four exports are present and do not recreate it.

- [ ] **Step 3: Export the migrated surface**

Append to `Frontend/features/chat/index.ts`:

```ts
export { ChatSearchResults } from "./ui/components/chat-search-results";
export { MessageText } from "./ui/components/message/message-text";
export { MessageCreatedAt } from "./ui/components/message/message-created-at";
export { MessageImage } from "./ui/components/message/message-image";
export { MessageVideo } from "./ui/components/message/message-video";
export { MessageFile } from "./ui/components/message/message-file";
export { VoiceMessage } from "./ui/components/message/voice-message";
export { MessageLoading } from "./ui/components/message/message-loading";
export { ChatMessage } from "./ui/containers/message/message";
export { MessageDialog } from "./ui/containers/message/message-dialog";
export { DeleteMessage } from "./ui/containers/message/delete-message";
export { EditMessage } from "./ui/containers/message/edit-message";
export { ForwardMessage } from "./ui/containers/message/forward-message";
export { PinnedMessage } from "./ui/containers/message/pinned-message";
export { MessageContext, useMessageContext } from "./client/message-provider";
export { Stickers, Gifs } from "./client/stickers-data";
export { presentationalFields } from "./domain/message-presentation";
export type { MessageType } from "./domain/message";
export type {
  InputMessageStore,
  ShowFileOptions,
  isRecordingOption,
  ShowSideBar,
  FileInfo,
  FileInput,
  OpenAlert,
  isMaxSizeError,
  StickersGifsArray,
  StickerGif,
} from "./domain/input-message";
```

Also export the nine hooks by name from `./client/input-message-store`: `useInputTextMessage`, `useShowFileOptions`, `useIsRecording`, `useShowSideBar`, `useFileInfo`, `useFileInput`, `useOpenAlert`, `useIsMaxSizeError`, `useStickersGifs`.

- [ ] **Step 4: Run gates and commit exact paths**

Run: `cd Frontend && npm test -- --runInBand --silent features/chat` then all seven gates. Expected: PASS.

```bash
git add Frontend/features/chat/index.ts Frontend/features/chat/client/input-message-store.tsx Frontend/features/chat/client/message-provider.tsx Frontend/features/chat/client/__mocks__/message-provider.tsx Frontend/features/chat/client/stickers-data.ts Frontend/features/chat/domain/input-message.ts Frontend/features/chat/domain/message.ts Frontend/features/chat/domain/message-presentation.ts
git add Frontend/features/chat/ui/components/chat-search-results.tsx Frontend/features/chat/ui/components/message/message-text.tsx Frontend/features/chat/ui/components/message/message-created-at.tsx Frontend/features/chat/ui/components/message/message-image.tsx Frontend/features/chat/ui/components/message/message-video.tsx Frontend/features/chat/ui/components/message/message-file.tsx Frontend/features/chat/ui/components/message/voice-message.tsx Frontend/features/chat/ui/components/message/message-loading.tsx
git add Frontend/features/chat/ui/containers/message/message.tsx Frontend/features/chat/ui/containers/message/message-dialog.tsx Frontend/features/chat/ui/containers/message/delete-message.tsx Frontend/features/chat/ui/containers/message/edit-message.tsx Frontend/features/chat/ui/containers/message/forward-message.tsx Frontend/features/chat/ui/containers/message/pinned-message.tsx
git add Frontend/features/chat/__tests__/components/message/message-file.test.tsx Frontend/features/chat/__tests__/components/message/message-image.test.tsx Frontend/features/chat/__tests__/components/message/message-video.test.tsx Frontend/features/chat/__tests__/components/chat-search-results.test.tsx Frontend/features/chat/__tests__/containers/message/message.test.tsx Frontend/features/chat/__tests__/containers/message/message-dialog.test.tsx Frontend/features/chat/__tests__/containers/message/delete-message.test.tsx Frontend/features/chat/__tests__/containers/message/edit-message.test.tsx
git add Frontend/store/inputMessage.ts Frontend/provider/MessageProvider/MessageProvider.ts Frontend/tests/__mocks__/provider/MessageProvider/MessageProvider.ts Frontend/types/inputMessage.d.ts Frontend/types/Message.d.ts Frontend/data.ts Frontend/components/Chats/message-presentation.ts Frontend/components/Chats/ChatSearchResults.tsx
git add Frontend/components/Chats/Message/MessageText.tsx Frontend/components/Chats/Message/MessageCreatedAt.tsx Frontend/components/Chats/Message/MessageImage.tsx Frontend/components/Chats/Message/MessageVideo.tsx Frontend/components/Chats/Message/MessageFile.tsx Frontend/components/Chats/Message/VoiceMessage.tsx Frontend/components/Chats/Message/MessageLoading.tsx Frontend/components/Chats/Message/Message.tsx Frontend/components/Chats/Message/MessageDialog.tsx Frontend/components/Chats/Message/DeleteMessage.tsx Frontend/components/Chats/Message/EditMessage.tsx Frontend/components/Chats/Message/ForwardMessage.tsx Frontend/components/Chats/Message/PinnedMessage.tsx
git add Frontend/tests/components/Chats/Message/MessageFile.test.tsx Frontend/tests/components/Chats/Message/MessageDialog.test.tsx Frontend/tests/components/Chats/Message/DeleteMessage.test.tsx Frontend/tests/components/Chats/Message/EditMessage.test.tsx Frontend/tests/components/Message/Message.test.tsx Frontend/tests/components/Message/MessageVideo.test.tsx Frontend/tests/components/Message/MessageImage.test.tsx Frontend/tests/components/Chats/ChatSearchResults.test.tsx
git commit -m "refactor(frontend): migrate chat message ui"
```

---

### Task 4: Migrate chat containers, personal chats, voicecalls, and the app shell

**Files:**
- Create: `Frontend/app/chat-room.tsx`, `Frontend/features/personal-chats/**`, `Frontend/features/voicecalls/**`, `Frontend/features/chat/__tests__/containers/chat-room-slots.test.tsx`
- Move: `Frontend/components/Chats/{ChatRoom,ManagedChatRoom,ManagedComposer,ChatLayout,InfoChatBar}.tsx`, `Frontend/components/Chats/InputMessage/*`, `Frontend/components/PersonalChats/*`, `Frontend/components/Voicecalls/Voicecall.tsx`, matching tests
- Modify: `Frontend/app/page.tsx`, `Frontend/features/chat/index.ts`, `Frontend/tests/auth/home-hydration.test.tsx`, `Frontend/tests/components/Chats/ChatSearchRoom.test.tsx`

**Interfaces:**
- Consumes: `useChatStore`, `useChatActions`, `ManagedChatViewerRole` from `@/features/chat`; `PersonalChat` from `@/features/personal-chats`; `GroupDropDownMenu` from `@/features/groups`; `ChannelDropDownMenu` from `@/features/channels`.
- Produces: `ChatRoomProps` with `directRoom?: ReactNode`, `groupMenu?: (props: ManagedMenuSlotProps) => ReactNode`, `channelMenu?: (props: ManagedMenuSlotProps) => ReactNode`; `ManagedMenuSlotProps = { chatId: string; role: ManagedChatViewerRole }`.

- [ ] **Step 1: Write the failing slot test**

```tsx
// Frontend/features/chat/__tests__/containers/chat-room-slots.test.tsx
import type { ReactNode } from "react";

import { render, screen } from "@testing-library/react";
import { useChatStore } from "../../client/chat-store";
import { ChatRoom } from "../../ui/containers/chat-room";

type Room = { id: string; type: "direct" | "group" | "channel" };
type SlotProps = { chatId: string; role: string };

jest.mock("../../client/chat-store", () => {
  const state: { selectedChatRoom: Room | null } = { selectedChatRoom: null };
  return {
    useChatStore: Object.assign(
      (selector: (s: unknown) => unknown) => selector(state),
      {
        getState: () => ({ getMessages: () => [] }),
        __setSelected: (room: Room | null) => {
          state.selectedChatRoom = room;
        },
      },
    ),
  };
});
jest.mock("../../client/hooks", () => ({ useChatActions: () => ({ markRead: jest.fn() }) }));
jest.mock("../../ui/containers/managed-chat-room", () => ({
  ManagedChatRoom: ({
    chatType,
    groupMenu,
    channelMenu,
  }: {
    chatType: string;
    groupMenu?: (props: SlotProps) => ReactNode;
    channelMenu?: (props: SlotProps) => ReactNode;
  }) => (
    <div data-testid="managed-room">
      {chatType}
      {groupMenu?.({ chatId: "c1", role: "owner" })}
      {channelMenu?.({ chatId: "c1", role: "owner" })}
    </div>
  ),
}));

const setSelected = (useChatStore as unknown as { __setSelected: (room: Room | null) => void })
  .__setSelected;

const slots = {
  directRoom: <div>direct room</div>,
  groupMenu: ({ chatId }: SlotProps) => <div>group menu {chatId}</div>,
  channelMenu: ({ chatId }: SlotProps) => <div>channel menu {chatId}</div>,
};

it("renders the direct slot and no managed room", () => {
  setSelected({ id: "d1", type: "direct" });
  render(<ChatRoom {...slots} />);
  expect(screen.getByText("direct room")).toBeInTheDocument();
  expect(screen.queryByTestId("managed-room")).toBeNull();
});

it("renders only the group menu for a group room", () => {
  setSelected({ id: "c1", type: "group" });
  render(<ChatRoom {...slots} />);
  expect(screen.getByText("group menu c1")).toBeInTheDocument();
  expect(screen.queryByText("channel menu c1")).toBeNull();
  expect(screen.queryByText("direct room")).toBeNull();
});

it("renders only the channel menu for a channel room", () => {
  setSelected({ id: "h1", type: "channel" });
  render(<ChatRoom {...slots} />);
  expect(screen.getByText("channel menu c1")).toBeInTheDocument();
  expect(screen.queryByText("group menu c1")).toBeNull();
});
```

Run: `cd Frontend && npm test -- --runInBand --silent features/chat/__tests__/containers/chat-room-slots.test.tsx`
Expected: FAIL because `ChatRoom` does not accept slots yet.

- [ ] **Step 2: Move container files with explicit commands**

```bash
mkdir -p Frontend/features/chat/ui/containers/input-message Frontend/features/personal-chats/ui/components Frontend/features/personal-chats/ui/containers Frontend/features/voicecalls/ui/components Frontend/features/personal-chats/__tests__/ui Frontend/features/voicecalls/__tests__/ui
git mv Frontend/components/Chats/ChatRoom.tsx Frontend/features/chat/ui/containers/chat-room.tsx
git mv Frontend/components/Chats/ManagedChatRoom.tsx Frontend/features/chat/ui/containers/managed-chat-room.tsx
git mv Frontend/components/Chats/ManagedComposer.tsx Frontend/features/chat/ui/containers/managed-composer.tsx
git mv Frontend/components/Chats/ChatLayout.tsx Frontend/features/chat/ui/containers/chat-layout.tsx
git mv Frontend/components/Chats/InfoChatBar.tsx Frontend/features/chat/ui/containers/info-chat-bar.tsx
git mv Frontend/components/Chats/InputMessage/InputMessage.tsx Frontend/features/chat/ui/containers/input-message/input-message.tsx
git mv Frontend/components/Chats/InputMessage/InputMessageButtons.tsx Frontend/features/chat/ui/containers/input-message/input-message-buttons.tsx
git mv Frontend/components/Chats/InputMessage/AttachFiles.tsx Frontend/features/chat/ui/containers/input-message/attach-files.tsx
git mv Frontend/components/Chats/InputMessage/Emoji.tsx Frontend/features/chat/ui/containers/input-message/emoji.tsx
git mv Frontend/components/Chats/InputMessage/EmojiStickersGif.tsx Frontend/features/chat/ui/containers/input-message/emoji-stickers-gif.tsx
git mv Frontend/components/Chats/InputMessage/StickersGifs.tsx Frontend/features/chat/ui/containers/input-message/stickers-gifs.tsx
git mv Frontend/components/Chats/InputMessage/UploadFileOptions.tsx Frontend/features/chat/ui/containers/input-message/upload-file-options.tsx
git mv Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx Frontend/features/chat/ui/containers/input-message/voice-note-handler.tsx
git mv Frontend/components/Chats/InputMessage/UploadingAlert.tsx Frontend/features/chat/ui/containers/input-message/uploading-alert.tsx
git mv Frontend/components/Chats/InputMessage/ShowUploadedFiles.tsx Frontend/features/chat/ui/containers/input-message/show-uploaded-files.tsx
git mv Frontend/components/PersonalChats/PersonalChat.tsx Frontend/features/personal-chats/ui/containers/personal-chat.tsx
git mv Frontend/components/PersonalChats/PersonalDropDownMenu.tsx Frontend/features/personal-chats/ui/components/personal-drop-down-menu.tsx
git mv Frontend/components/Voicecalls/Voicecall.tsx Frontend/features/voicecalls/ui/components/voicecall.tsx
```

Move matching tests with one explicit `git mv` per file:

```bash
mkdir -p Frontend/features/chat/__tests__/containers/input-message
git mv Frontend/tests/components/Chats/ChatSearchRoom.test.tsx Frontend/features/chat/__tests__/containers/chat-search-room.test.tsx
git mv Frontend/tests/components/Chats/ManagedChatRoom.test.tsx Frontend/features/chat/__tests__/containers/managed-composer.test.tsx
git mv Frontend/tests/components/Chats/InfoChatBar.test.tsx Frontend/features/chat/__tests__/containers/info-chat-bar.test.tsx
git mv Frontend/tests/components/Chats/ChatLayout.test.tsx Frontend/features/chat/__tests__/containers/chat-layout.test.tsx
git mv Frontend/tests/components/InputMessage/Emoji.test.tsx Frontend/features/chat/__tests__/containers/input-message/emoji.test.tsx
git mv Frontend/tests/components/InputMessage/InputMessageButtons.test.tsx Frontend/features/chat/__tests__/containers/input-message/input-message-buttons.test.tsx
git mv Frontend/tests/components/InputMessage/StickersGifs.test.tsx Frontend/features/chat/__tests__/containers/input-message/stickers-gifs.test.tsx
git mv Frontend/tests/components/InputMessage/UploadFileOptions.test.tsx Frontend/features/chat/__tests__/containers/input-message/upload-file-options.test.tsx
git mv Frontend/tests/components/InputMessage/UploadingAlert.test.tsx Frontend/features/chat/__tests__/containers/input-message/uploading-alert.test.tsx
git mv Frontend/tests/components/InputMessage/VoiceNoteHandler.test.tsx Frontend/features/chat/__tests__/containers/input-message/voice-note-handler.test.tsx
```

`Frontend/tests/components/SideBar/Avatar.test.tsx` already moved in Task 1; do not move it again.

- [ ] **Step 3: Implement slots and remove cross-feature imports**

```tsx
// Frontend/features/chat/ui/containers/chat-room.tsx
export type ManagedMenuSlotProps = { chatId: string; role: ManagedChatViewerRole };
export type ManagedChatMenuSlot = (props: ManagedMenuSlotProps) => ReactNode;
export type ChatRoomProps = {
  directRoom?: ReactNode;
  groupMenu?: ManagedChatMenuSlot;
  channelMenu?: ManagedChatMenuSlot;
};

export function ChatRoom({ directRoom, groupMenu, channelMenu }: ChatRoomProps) {
  const selected = useChatStore((state) => state.selectedChatRoom);
  const selectedId = selected?.id;
  useEffect(() => {
    if (!selectedId) return;
    const messages = useChatStore.getState().getMessages(selectedId);
    void markRead(selectedId, messages.at(-1)?.id);
  }, [selectedId, markRead]);

  return (
    <div className={`bg-light dark:bg-dark relative ${!selected && "hidden"} min-h-screen flex-1 overflow-hidden md:block`}>
      {selected?.type === "direct" && directRoom}
      {selected?.type === "group" && (
        <ManagedChatRoom chatType="group" groupMenu={groupMenu} channelMenu={channelMenu} />
      )}
      {selected?.type === "channel" && (
        <ManagedChatRoom chatType="channel" groupMenu={groupMenu} channelMenu={channelMenu} />
      )}
    </div>
  );
}
```

Import `useChatActions` locally and destructure `markRead` inside `ChatRoom`; do not leave unused imports in the shell. In `managed-chat-room.tsx`, remove both dropdown imports and add `groupMenu?: ManagedChatMenuSlot; channelMenu?: ManagedChatMenuSlot;` to props. Replace the inline dropdown children with `groupMenu?.({ chatId: chat.id, role: viewerRole })` and `channelMenu?.({ chatId: chat.id, role: viewerRole })`.

In `info-chat-bar.tsx`, keep the existing `children` prop and `InfoChatBar.PersonalDrop = <PersonalDropDownMenu />` assignment from `personal-chats`; do not remove them. App composition passes no extra nodes into the existing `call-bar` area; `PersonalChat` does not need a new `personalDropMenu` prop.

Create `Frontend/app/chat-room.tsx`:

```tsx
"use client";

import {
  ChatRoom,
  type ManagedChatViewerRole,
} from "@/features/chat";
import { ChannelDropDownMenu } from "@/features/channels";
import { GroupDropDownMenu } from "@/features/groups";
import { PersonalChat } from "@/features/personal-chats";

type MenuProps = { chatId: string; role: ManagedChatViewerRole };

export default function ChatRoomShell() {
  return (
    <ChatRoom
      directRoom={<PersonalChat />}
      groupMenu={({ chatId, role }: MenuProps) => (
        <GroupDropDownMenu chatId={chatId} role={role} />
      )}
      channelMenu={({ chatId, role }: MenuProps) => (
        <ChannelDropDownMenu chatId={chatId} role={role} />
      )}
    />
  );
}
```

The shell contains no `useEffect`, `useChatActions`, or `useChatStore` imports. All mark-read behavior stays in `ChatRoom`.

- [ ] **Step 4: Update app and barrels**

```ts
// Frontend/app/page.tsx
import ChatRoomShell from "./chat-room";
// remove MessageLoading import (unused)
// replace <ChatRoom /> with <ChatRoomShell />
```

Append to `Frontend/features/chat/index.ts`:

```ts
export { ChatRoom, type ChatRoomProps } from "./ui/containers/chat-room";
export type { ManagedMenuSlotProps, ManagedChatMenuSlot } from "./ui/containers/chat-room";
export { ManagedChatRoom } from "./ui/containers/managed-chat-room";
export { ManagedComposer } from "./ui/containers/managed-composer";
export { ChatLayout } from "./ui/containers/chat-layout";
export { InfoChatBar, type InfoChatBarSearchProps } from "./ui/containers/info-chat-bar";
export { InputMessage } from "./ui/containers/input-message/input-message";
export { InputMessageButtons } from "./ui/containers/input-message/input-message-buttons";
export { AttachFiles } from "./ui/containers/input-message/attach-files";
export { Emoji } from "./ui/containers/input-message/emoji";
export { EmojiStickersGif } from "./ui/containers/input-message/emoji-stickers-gif";
export { StickersGifs } from "./ui/containers/input-message/stickers-gifs";
export { UploadFilesOption } from "./ui/containers/input-message/upload-file-options";
export { VoiceNoteHandler } from "./ui/containers/input-message/voice-note-handler";
export { UploadingAlert } from "./ui/containers/input-message/uploading-alert";
export { ShowUploadedFiles } from "./ui/containers/input-message/show-uploaded-files";
```

Do not append the nine input-message hooks here; Task 3 already exports them.

Create barrels:

```ts
// Frontend/features/personal-chats/index.ts
export { PersonalChat } from "./ui/containers/personal-chat";
export { PersonalDropDownMenu } from "./ui/components/personal-drop-down-menu";
```

```ts
// Frontend/features/voicecalls/index.ts
export { Voicecall } from "./ui/components/voicecall";
```

- [ ] **Step 5: Update global test mocks and run gates**

In `Frontend/tests/auth/home-hydration.test.tsx`, replace `jest.mock("@/components/Chats/ChatRoom", ...)` with `jest.mock("@/app/chat-room", ...)`, and delete the `MessageLoading` mock. In `Frontend/features/chat/__tests__/containers/chat-search-room.test.tsx`, merge all `@/features/chat` mocks into one factory with `...jest.requireActual("@/features/chat")`, remove the group/channel dropdown mocks, and render `<ManagedChatRoom chatType="group" groupMenu={() => <div />} />`. In `Frontend/features/chat/__tests__/containers/managed-composer.test.tsx`, merge its `@/features/chat` mock with `...jest.requireActual("@/features/chat")` and remove the deep `@/features/chat/contract/chat.dto` import.

Run: `cd Frontend && npm test -- --runInBand --silent features/chat features/personal-chats features/voicecalls tests/auth/home-hydration.test.tsx` then all seven gates. Expected: PASS.

- [ ] **Step 6: Commit exact paths**

```bash
git add Frontend/app/chat-room.tsx Frontend/app/page.tsx Frontend/features/chat/index.ts Frontend/features/chat/__tests__/containers/chat-room-slots.test.tsx Frontend/tests/auth/home-hydration.test.tsx
git add Frontend/features/chat/ui/containers/chat-room.tsx Frontend/features/chat/ui/containers/managed-chat-room.tsx Frontend/features/chat/ui/containers/managed-composer.tsx Frontend/features/chat/ui/containers/chat-layout.tsx Frontend/features/chat/ui/containers/info-chat-bar.tsx
git add Frontend/features/chat/ui/containers/input-message/input-message.tsx Frontend/features/chat/ui/containers/input-message/input-message-buttons.tsx Frontend/features/chat/ui/containers/input-message/attach-files.tsx Frontend/features/chat/ui/containers/input-message/emoji.tsx Frontend/features/chat/ui/containers/input-message/emoji-stickers-gif.tsx Frontend/features/chat/ui/containers/input-message/stickers-gifs.tsx Frontend/features/chat/ui/containers/input-message/upload-file-options.tsx Frontend/features/chat/ui/containers/input-message/voice-note-handler.tsx Frontend/features/chat/ui/containers/input-message/uploading-alert.tsx Frontend/features/chat/ui/containers/input-message/show-uploaded-files.tsx
git add Frontend/features/chat/__tests__/containers/chat-search-room.test.tsx Frontend/features/chat/__tests__/containers/managed-composer.test.tsx Frontend/features/chat/__tests__/containers/info-chat-bar.test.tsx Frontend/features/chat/__tests__/containers/chat-layout.test.tsx Frontend/features/chat/__tests__/containers/input-message/emoji.test.tsx Frontend/features/chat/__tests__/containers/input-message/input-message-buttons.test.tsx Frontend/features/chat/__tests__/containers/input-message/stickers-gifs.test.tsx Frontend/features/chat/__tests__/containers/input-message/upload-file-options.test.tsx Frontend/features/chat/__tests__/containers/input-message/uploading-alert.test.tsx Frontend/features/chat/__tests__/containers/input-message/voice-note-handler.test.tsx
git add Frontend/features/personal-chats/index.ts Frontend/features/personal-chats/ui/containers/personal-chat.tsx Frontend/features/personal-chats/ui/components/personal-drop-down-menu.tsx Frontend/features/voicecalls/index.ts Frontend/features/voicecalls/ui/components/voicecall.tsx
git add Frontend/components/Chats/ChatRoom.tsx Frontend/components/Chats/ManagedChatRoom.tsx Frontend/components/Chats/ManagedComposer.tsx Frontend/components/Chats/ChatLayout.tsx Frontend/components/Chats/InfoChatBar.tsx
git add Frontend/components/Chats/InputMessage/InputMessage.tsx Frontend/components/Chats/InputMessage/InputMessageButtons.tsx Frontend/components/Chats/InputMessage/AttachFiles.tsx Frontend/components/Chats/InputMessage/Emoji.tsx Frontend/components/Chats/InputMessage/EmojiStickersGif.tsx Frontend/components/Chats/InputMessage/StickersGifs.tsx Frontend/components/Chats/InputMessage/UploadFileOptions.tsx Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx Frontend/components/Chats/InputMessage/UploadingAlert.tsx Frontend/components/Chats/InputMessage/ShowUploadedFiles.tsx
git add Frontend/components/PersonalChats/PersonalChat.tsx Frontend/components/PersonalChats/PersonalDropDownMenu.tsx Frontend/components/Voicecalls/Voicecall.tsx
git add Frontend/tests/components/Chats/ChatSearchRoom.test.tsx Frontend/tests/components/Chats/ManagedChatRoom.test.tsx Frontend/tests/components/Chats/InfoChatBar.test.tsx Frontend/tests/components/Chats/ChatLayout.test.tsx
git add Frontend/tests/components/InputMessage/Emoji.test.tsx Frontend/tests/components/InputMessage/InputMessageButtons.test.tsx Frontend/tests/components/InputMessage/StickersGifs.test.tsx Frontend/tests/components/InputMessage/UploadFileOptions.test.tsx Frontend/tests/components/InputMessage/UploadingAlert.test.tsx Frontend/tests/components/InputMessage/VoiceNoteHandler.test.tsx
git commit -m "refactor(frontend): migrate chat containers with app shell slots"
```

---

### Task 5: Migrate Groups and Channels

**Files:**
- Create: `Frontend/features/groups/**`, `Frontend/features/channels/**`, their `__tests__` folders
- Move: `Frontend/components/Groups/**`, `Frontend/components/Channels/**`, matching tests, `Frontend/types/group.d.ts`, `Frontend/types/channel.d.ts`
- Modify: none. `Frontend/tests/chat/legacy-removal.test.tsx` is owned by Task 7 only.

**Interfaces:**
- Consumes: `@/features/chat` exports `useManagedChats`, `useChatStore`, `memberRefSchema`, `ManagedChatViewerRole`, `ManagedChatRoom`.
- Produces: `GroupDialog`, `GroupDropDownMenu`, `GroupChats`, `GroupMembersList`, `MuteNotification` from `@/features/groups`; `ChannelDialog`, `ChannelDropDownMenu`, `ChannelChats` from `@/features/channels`; `GroupData` and `ChannelData` types from those barrels.

- [ ] **Step 1: Move files with explicit commands**

```bash
mkdir -p Frontend/features/groups/ui/components Frontend/features/groups/ui/containers Frontend/features/groups/domain Frontend/features/groups/__tests__ Frontend/features/channels/ui/components Frontend/features/channels/ui/containers Frontend/features/channels/domain Frontend/features/channels/__tests__
git mv Frontend/components/Groups/GroupChats/GroupChats.tsx Frontend/features/groups/ui/containers/group-chats.tsx
git mv Frontend/components/Groups/DeleteGroup.tsx Frontend/features/groups/ui/containers/delete-group.tsx
git mv Frontend/components/Groups/GroupMembersList.tsx Frontend/features/groups/ui/containers/group-members-list.tsx
git mv Frontend/components/Groups/GroupDialog.tsx Frontend/features/groups/ui/containers/group-dialog.tsx
git mv Frontend/components/Groups/LeaveGroup.tsx Frontend/features/groups/ui/containers/leave-group.tsx
git mv Frontend/components/Groups/EditMember.tsx Frontend/features/groups/ui/containers/edit-member.tsx
git mv Frontend/components/Groups/GroupDropDownMenu.tsx Frontend/features/groups/ui/containers/group-drop-down-menu.tsx
git mv Frontend/components/Groups/AddMember.tsx Frontend/features/groups/ui/containers/add-member.tsx
git mv Frontend/components/Groups/GroupSettings.tsx Frontend/features/groups/ui/containers/group-settings.tsx
git mv Frontend/components/Groups/DeleteMember.tsx Frontend/features/groups/ui/containers/delete-member.tsx
git mv Frontend/components/Groups/MuteNotification.tsx Frontend/features/groups/ui/containers/mute-notification.tsx
git mv Frontend/types/group.d.ts Frontend/features/groups/domain/group.ts
git mv Frontend/components/Channels/ChannelChats/ChannelChats.tsx Frontend/features/channels/ui/containers/channel-chats.tsx
git mv Frontend/components/Channels/AddSubscriber.tsx Frontend/features/channels/ui/containers/add-subscriber.tsx
git mv Frontend/components/Channels/ChannelDialog.tsx Frontend/features/channels/ui/containers/channel-dialog.tsx
git mv Frontend/components/Channels/ChannelDropDownMenu.tsx Frontend/features/channels/ui/containers/channel-drop-down-menu.tsx
git mv Frontend/components/Channels/ChannelSettings.tsx Frontend/features/channels/ui/containers/channel-settings.tsx
git mv Frontend/components/Channels/DeleteChannel.tsx Frontend/features/channels/ui/containers/delete-channel.tsx
git mv Frontend/components/Channels/DeleteMember.tsx Frontend/features/channels/ui/containers/delete-member.tsx
git mv Frontend/components/Channels/EditMember.tsx Frontend/features/channels/ui/containers/edit-member.tsx
git mv Frontend/components/Channels/InviteLink.tsx Frontend/features/channels/ui/containers/invite-link.tsx
git mv Frontend/components/Channels/LeaveChannel.tsx Frontend/features/channels/ui/containers/leave-channel.tsx
git mv Frontend/components/Channels/Popup.tsx Frontend/features/channels/ui/components/popup.tsx
git mv Frontend/types/channel.d.ts Frontend/features/channels/domain/channel.ts
```

Move the matching tests with one explicit `git mv` per file:

```bash
git mv Frontend/tests/components/Groups/AddAdmins.test.tsx Frontend/features/groups/__tests__/add-admins.test.tsx
git mv Frontend/tests/components/Groups/EditMember.test.tsx Frontend/features/groups/__tests__/edit-member.test.tsx
git mv Frontend/tests/components/Groups/GroupDialog.test.tsx Frontend/features/groups/__tests__/group-dialog.test.tsx
git mv Frontend/tests/components/Groups/GroupDropDownMenu.test.tsx Frontend/features/groups/__tests__/group-drop-down-menu.test.tsx
git mv Frontend/tests/components/Groups/GroupMembersList.test.tsx Frontend/features/groups/__tests__/group-members-list.test.tsx
git mv Frontend/tests/components/Groups/GroupSettings.test.tsx Frontend/features/groups/__tests__/group-settings.test.tsx
git mv Frontend/tests/components/Groups/MuteNotification.test.tsx Frontend/features/groups/__tests__/mute-notification.test.tsx
git mv Frontend/tests/components/Channels/AddAdmins.test.tsx Frontend/features/channels/__tests__/add-admins.test.tsx
git mv Frontend/tests/components/Channels/ChannelDialog.test.tsx Frontend/features/channels/__tests__/channel-dialog.test.tsx
git mv Frontend/tests/components/Channels/ChannelDropDownMenu.test.tsx Frontend/features/channels/__tests__/channel-drop-down-menu.test.tsx
git mv Frontend/tests/components/Channels/ChannelSettings.test.tsx Frontend/features/channels/__tests__/channel-settings.test.tsx
git mv Frontend/tests/components/Channels/EditMember.test.tsx Frontend/features/channels/__tests__/edit-member.test.tsx
```

`Frontend/tests/components/Channels/AddAdmins.test.tsx` and `Frontend/tests/components/Groups/AddAdmins.test.tsx` are legacy-named copies of the add-member tests; keep their filenames but update their imports and mocks to the relocated components.

- [ ] **Step 2: Rewrite imports and add barrels**

```bash
rg -l '@/components/Chats/ManagedChatRoom' Frontend/features/groups Frontend/features/channels Frontend/tests | xargs sed -i 's#@/components/Chats/ManagedChatRoom#@/features/chat#g'
rg -l '@/components/Groups/GroupMembersList' Frontend/features/channels Frontend/tests | xargs sed -i 's#@/components/Groups/GroupMembersList#@/features/groups#g'
rg -l '@/components/Groups/MuteNotification' Frontend/features/channels Frontend/tests | xargs sed -i 's#@/components/Groups/MuteNotification#@/features/groups#g'
```

Inside moved files, replace relative component imports with kebab-case paths, replace `@/utils/icons` with `@/shared/ui/icons`, and convert default exports to named exports. In `group-chats.tsx` and `channel-chats.tsx`, change the `ManagedChatRoom` import to a named barrel import and pass the corresponding menu slot:

```tsx
<ManagedChatRoom
  chatType="group"
  groupMenu={({ chatId, role }) => <GroupDropDownMenu chatId={chatId} role={role} />}
/>
```

Create the barrels:

```ts
// Frontend/features/groups/index.ts
export { AddMember } from "./ui/containers/add-member";
export { DeleteGroup } from "./ui/containers/delete-group";
export { DeleteMember } from "./ui/containers/delete-member";
export { EditMember } from "./ui/containers/edit-member";
export { GroupChats } from "./ui/containers/group-chats";
export { GroupDialog } from "./ui/containers/group-dialog";
export { GroupDropDownMenu } from "./ui/containers/group-drop-down-menu";
export { GroupMembersDialog, GroupMembersDialog as GroupMembersList } from "./ui/containers/group-members-list";
export { GroupSettings } from "./ui/containers/group-settings";
export { LeaveGroup } from "./ui/containers/leave-group";
export { MuteNotification } from "./ui/containers/mute-notification";
export type { GroupData } from "./domain/group";
```

```ts
// Frontend/features/channels/index.ts
export { AddSubscriber } from "./ui/containers/add-subscriber";
export { ChannelChats } from "./ui/containers/channel-chats";
export { ChannelDialog } from "./ui/containers/channel-dialog";
export { ChannelDropDownMenu } from "./ui/containers/channel-drop-down-menu";
export { ChannelSettings } from "./ui/containers/channel-settings";
export { DeleteChannel } from "./ui/containers/delete-channel";
export { DeleteMember } from "./ui/containers/delete-member";
export { EditMember } from "./ui/containers/edit-member";
export { InviteLinkDialog, InviteLinkDialog as InviteLink } from "./ui/containers/invite-link";
export { LeaveChannel } from "./ui/containers/leave-channel";
export { Popup } from "./ui/components/popup";
export type { ChannelData } from "./domain/channel";
```

Do not move or edit `Frontend/tests/chat/legacy-removal.test.tsx` in this task; Task 7 owns it after all four barrels exist.

- [ ] **Step 3: Run gates and commit exact paths**

Run: `cd Frontend && npm test -- --runInBand --silent features/groups features/channels` then all seven gates. Expected: PASS.

```bash
git add Frontend/features/groups/index.ts Frontend/features/groups/domain/group.ts Frontend/features/channels/index.ts Frontend/features/channels/domain/channel.ts
git add Frontend/features/groups/ui/containers/add-member.tsx Frontend/features/groups/ui/containers/delete-group.tsx Frontend/features/groups/ui/containers/delete-member.tsx Frontend/features/groups/ui/containers/edit-member.tsx Frontend/features/groups/ui/containers/group-chats.tsx Frontend/features/groups/ui/containers/group-dialog.tsx Frontend/features/groups/ui/containers/group-drop-down-menu.tsx Frontend/features/groups/ui/containers/group-members-list.tsx Frontend/features/groups/ui/containers/group-settings.tsx Frontend/features/groups/ui/containers/leave-group.tsx Frontend/features/groups/ui/containers/mute-notification.tsx
git add Frontend/features/channels/ui/components/popup.tsx Frontend/features/channels/ui/containers/add-subscriber.tsx Frontend/features/channels/ui/containers/channel-chats.tsx Frontend/features/channels/ui/containers/channel-dialog.tsx Frontend/features/channels/ui/containers/channel-drop-down-menu.tsx Frontend/features/channels/ui/containers/channel-settings.tsx Frontend/features/channels/ui/containers/delete-channel.tsx Frontend/features/channels/ui/containers/delete-member.tsx Frontend/features/channels/ui/containers/edit-member.tsx Frontend/features/channels/ui/containers/invite-link.tsx Frontend/features/channels/ui/containers/leave-channel.tsx
git add Frontend/features/groups/__tests__/add-admins.test.tsx Frontend/features/groups/__tests__/edit-member.test.tsx Frontend/features/groups/__tests__/group-dialog.test.tsx Frontend/features/groups/__tests__/group-drop-down-menu.test.tsx Frontend/features/groups/__tests__/group-members-list.test.tsx Frontend/features/groups/__tests__/group-settings.test.tsx Frontend/features/groups/__tests__/mute-notification.test.tsx Frontend/features/channels/__tests__/add-admins.test.tsx Frontend/features/channels/__tests__/channel-dialog.test.tsx Frontend/features/channels/__tests__/channel-drop-down-menu.test.tsx Frontend/features/channels/__tests__/channel-settings.test.tsx Frontend/features/channels/__tests__/edit-member.test.tsx
git add Frontend/types/group.d.ts Frontend/types/channel.d.ts Frontend/components/Groups/AddMember.tsx Frontend/components/Groups/DeleteGroup.tsx Frontend/components/Groups/DeleteMember.tsx Frontend/components/Groups/EditMember.tsx Frontend/components/Groups/GroupChats/GroupChats.tsx Frontend/components/Groups/GroupDialog.tsx Frontend/components/Groups/GroupDropDownMenu.tsx Frontend/components/Groups/GroupMembersList.tsx Frontend/components/Groups/GroupSettings.tsx Frontend/components/Groups/LeaveGroup.tsx Frontend/components/Groups/MuteNotification.tsx Frontend/components/Channels/AddSubscriber.tsx Frontend/components/Channels/ChannelChats/ChannelChats.tsx Frontend/components/Channels/ChannelDialog.tsx Frontend/components/Channels/ChannelDropDownMenu.tsx Frontend/components/Channels/ChannelSettings.tsx Frontend/components/Channels/DeleteChannel.tsx Frontend/components/Channels/DeleteMember.tsx Frontend/components/Channels/EditMember.tsx Frontend/components/Channels/InviteLink.tsx Frontend/components/Channels/LeaveChannel.tsx Frontend/components/Channels/Popup.tsx
git add Frontend/tests/components/Groups/AddAdmins.test.tsx Frontend/tests/components/Groups/EditMember.test.tsx Frontend/tests/components/Groups/GroupDialog.test.tsx Frontend/tests/components/Groups/GroupDropDownMenu.test.tsx Frontend/tests/components/Groups/GroupMembersList.test.tsx Frontend/tests/components/Groups/GroupSettings.test.tsx Frontend/tests/components/Groups/MuteNotification.test.tsx Frontend/tests/components/Channels/AddAdmins.test.tsx Frontend/tests/components/Channels/ChannelDialog.test.tsx Frontend/tests/components/Channels/ChannelDropDownMenu.test.tsx Frontend/tests/components/Channels/ChannelSettings.test.tsx Frontend/tests/components/Channels/EditMember.test.tsx
git commit -m "refactor(frontend): migrate groups and channels features"
```

---

### Task 6: Migrate SideBar

**Files:**
- Create: `Frontend/features/side-bar/**`, `Frontend/features/side-bar/__tests__/ui/side-bar-cypress-selectors.test.tsx`
- Move: `Frontend/components/SideBar/SideBar.tsx`, `ChatsList.tsx`, `ChatsSearchBar.tsx`, `NewChatButton.tsx` (Avatar.tsx already moved in Task 1), and the four matching tests
- Modify: `Frontend/app/page.tsx`, relocated test mocks and imports

**Interfaces:**
- Consumes: `ChatList`, `useChatStore`, `useChats`, `displayNameFor`, `isTombstone` from `@/features/chat`; `useSettingsPageType` from `@/features/settings`; `ChannelDialog` from `@/features/channels`; `GroupDialog` from `@/features/groups`; shell prop types from `@/shared/lib/shell-props`.
- Produces: `SideBar`, `ChatsSearchBar`, `ChatList`, `NewChatButton` from `@/features/side-bar`.

- [ ] **Step 1: Write the failing selector-preservation test**

Create a new shell-level test that renders `SideBar` with its **real** `ChatsSearchBar` and `NewChatButton` children; the existing `SideBar.test.tsx` mocks those children and therefore cannot assert these selectors.

```tsx
// Frontend/features/side-bar/__tests__/ui/side-bar-cypress-selectors.test.tsx
import { render } from "@testing-library/react";

import { SideBar } from "../../ui/containers/side-bar";

jest.mock("next/image", () => (props: { alt?: string; src: string }) => (
  <img {...props} alt={props.alt ?? ""} />
));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/features/chat", () => ({
  ...jest.requireActual("@/features/chat"),
  useChatStore: Object.assign(
    (selector: (state: unknown) => unknown) =>
      selector({ selectedChatRoom: null, messagesByChat: {} }),
    { getState: () => ({ selectedChatRoom: null, messagesByChat: {} }) },
  ),
  useChats: () => [],
}));
jest.mock("@/shared/client/session", () => ({ useSession: () => ({ id: "viewer" }) }));
jest.mock("@/features/settings", () => ({ useSettingsPageType: () => ({ settingPageName: null }) }));
jest.mock("../../ui/containers/chats-list", () => ({ ChatList: () => null }));
jest.mock("@/features/channels", () => ({ ChannelDialog: () => null }));
jest.mock("@/features/groups", () => ({ GroupDialog: () => null }));

const shellProps = {
  darkMode: false,
  setDarkMode: jest.fn(),
  showContacts: false,
  setShowContacts: jest.fn(),
  showGlobalSearch: false,
  setShowGlobalSearch: jest.fn(),
};

it("keeps the Cypress-facing data-test attributes", () => {
  const { container } = render(<SideBar {...shellProps} />);
  expect(container.querySelector('[data-test="sidebar-searchbar"]')).toBeInTheDocument();
  expect(container.querySelector('[data-test="newChatButton"]')).toBeInTheDocument();
});
```

Keep this exact assertion pair in `side-bar-cypress-selectors.test.tsx`. Add the existing component-level selector assertions (for example `sidebar-menuButton`, `sidebar-settings`, `newChatButton-group`) to the relocated `Frontend/features/side-bar/__tests__/ui/chats-search-bar.test.tsx` and `Frontend/features/side-bar/__tests__/ui/new-chat-button.test.tsx`; do not add them to the SideBar container tests.

Run: `cd Frontend && npm test -- --runInBand --silent features/side-bar/__tests__/ui/side-bar-cypress-selectors.test.tsx`
Expected: FAIL because `SideBar` is not in the feature yet.

- [ ] **Step 2: Move files and rewrite imports**

```bash
mkdir -p Frontend/features/side-bar/ui/components Frontend/features/side-bar/ui/containers Frontend/features/side-bar/__tests__/ui
git mv Frontend/components/SideBar/SideBar.tsx Frontend/features/side-bar/ui/containers/side-bar.tsx
git mv Frontend/components/SideBar/ChatsList.tsx Frontend/features/side-bar/ui/containers/chats-list.tsx
git mv Frontend/components/SideBar/ChatsSearchBar.tsx Frontend/features/side-bar/ui/components/chats-search-bar.tsx
git mv Frontend/components/SideBar/NewChatButton.tsx Frontend/features/side-bar/ui/components/new-chat-button.tsx
git mv Frontend/tests/components/SideBar/SideBar.test.tsx Frontend/features/side-bar/__tests__/ui/side-bar.test.tsx
git mv Frontend/tests/components/SideBar/ChatsList.test.tsx Frontend/features/side-bar/__tests__/ui/chats-list.test.tsx
git mv Frontend/tests/components/SideBar/ChatsSearchBar.test.tsx Frontend/features/side-bar/__tests__/ui/chats-search-bar.test.tsx
git mv Frontend/tests/components/SideBar/NewChatButton.test.tsx Frontend/features/side-bar/__tests__/ui/new-chat-button.test.tsx
```

Apply these exact rewrites:
- `@/types/SideBar` → `@/shared/lib/shell-props` (already aliased by Task 1; verify).
- `./ChatsList` → `./chats-list`; `./ChatsSearchBar` → `../components/chats-search-bar`; `./NewChatButton` → `../components/new-chat-button`.
- `../Channels/ChannelDialog` → `@/features/channels`; `../Groups/GroupDialog` → `@/features/groups`.
- `./Avatar` → `@/shared/ui/generated-avatar` with identifier `GeneratedAvatar`.
- Convert default exports to named exports.

Create `Frontend/features/side-bar/index.ts`:

```ts
export { SideBar } from "./ui/containers/side-bar";
export { ChatsSearchBar } from "./ui/components/chats-search-bar";
export { ChatList } from "./ui/containers/chats-list";
export { NewChatButton } from "./ui/components/new-chat-button";
```

Update `Frontend/app/page.tsx`:

```ts
import { SideBar } from "@/features/side-bar";
```

In relocated tests, replace `jest.mock("../../../components/SideBar/ChatsSearchBar", ...)` with `jest.mock("../../ui/components/chats-search-bar", ...)`, and analogous paths for `ChatsList`/`NewChatButton`, so mocks resolve to the exact modules the container imports.

- [ ] **Step 3: Run gates and commit exact paths**

Run: `cd Frontend && npm test -- --runInBand --silent features/side-bar tests/auth/home-hydration.test.tsx` then all seven gates. Expected: PASS.

```bash
git add Frontend/features/side-bar/index.ts Frontend/features/side-bar/ui/containers/side-bar.tsx Frontend/features/side-bar/ui/containers/chats-list.tsx Frontend/features/side-bar/ui/components/chats-search-bar.tsx Frontend/features/side-bar/ui/components/new-chat-button.tsx
git add Frontend/features/side-bar/__tests__/ui/side-bar.test.tsx Frontend/features/side-bar/__tests__/ui/side-bar-cypress-selectors.test.tsx Frontend/features/side-bar/__tests__/ui/chats-list.test.tsx Frontend/features/side-bar/__tests__/ui/chats-search-bar.test.tsx Frontend/features/side-bar/__tests__/ui/new-chat-button.test.tsx
git add Frontend/components/SideBar/SideBar.tsx Frontend/components/SideBar/ChatsList.tsx Frontend/components/SideBar/ChatsSearchBar.tsx Frontend/components/SideBar/NewChatButton.tsx Frontend/app/page.tsx
git add Frontend/tests/components/SideBar/SideBar.test.tsx Frontend/tests/components/SideBar/ChatsList.test.tsx Frontend/tests/components/SideBar/ChatsSearchBar.test.tsx Frontend/tests/components/SideBar/NewChatButton.test.tsx
git commit -m "refactor(frontend): migrate side bar feature"
```

---

### Task 7: Migrate Contacts and GlobalSearch

**Files:**
- Create: `Frontend/features/contacts/**`, `Frontend/features/global-search/**`, `Frontend/features/global-search/domain/{second-user.ts,grouped-contacts.ts}`
- Move: `Frontend/components/Contacts/**`, `Frontend/components/GlobalSearch/**`, matching tests, `Frontend/tests/chat/legacy-removal.test.tsx`
- Modify: `Frontend/app/page.tsx`

**Interfaces:**
- Consumes: `GroupData` from `@/features/groups`; `ChannelData` from `@/features/channels`; shell prop types from `@/shared/lib/shell-props`.
- Produces: `ContactsSideBar`, `ContactsList`, `ContactsSearchBar` from `@/features/contacts`; `GlobalSearchSideBar`, `GlobalSearchContactsList`, `GlobalSearchContactsSearchBar` from `@/features/global-search`; `GroupedContacts` type.

- [ ] **Step 1: Move files with explicit commands**

```bash
mkdir -p Frontend/features/contacts/ui/components Frontend/features/contacts/__tests__/ui Frontend/features/global-search/ui/components Frontend/features/global-search/ui/containers Frontend/features/global-search/domain Frontend/features/global-search/__tests__/ui
git mv Frontend/components/Contacts/ContactsList.tsx Frontend/features/contacts/ui/components/contacts-list.tsx
git mv Frontend/components/Contacts/ContactsSearchBar.tsx Frontend/features/contacts/ui/components/contacts-search-bar.tsx
git mv Frontend/components/Contacts/ContactsSideBar.tsx Frontend/features/contacts/ui/containers/contacts-side-bar.tsx
git mv Frontend/components/GlobalSearch/ContactsList.tsx Frontend/features/global-search/ui/components/contacts-list.tsx
git mv Frontend/components/GlobalSearch/ContactsSearchBar.tsx Frontend/features/global-search/ui/components/contacts-search-bar.tsx
git mv Frontend/components/GlobalSearch/GlobalSearchSideBar.tsx Frontend/features/global-search/ui/containers/global-search-side-bar.tsx
git mv Frontend/tests/components/Contacts/ContactsList.test.tsx Frontend/features/contacts/__tests__/ui/contacts-list.test.tsx
git mv Frontend/tests/components/Contacts/ContactsSearchBar.test.tsx Frontend/features/contacts/__tests__/ui/contacts-search-bar.test.tsx
git mv Frontend/tests/components/Contacts/ContactsSideBar.test.tsx Frontend/features/contacts/__tests__/ui/contacts-side-bar.test.tsx
git mv Frontend/tests/components/GlobalSearch/ContactsList.test.tsx Frontend/features/global-search/__tests__/ui/contacts-list.test.tsx
git mv Frontend/tests/components/GlobalSearch/ContactsSearchBar.test.tsx Frontend/features/global-search/__tests__/ui/contacts-search-bar.test.tsx
git mv Frontend/tests/components/GlobalSearch/GlobalSearchSideBar.test.tsx Frontend/features/global-search/__tests__/ui/global-search-side-bar.test.tsx
git mv Frontend/tests/chat/legacy-removal.test.tsx Frontend/features/global-search/__tests__/legacy-removal.test.tsx
```

- [ ] **Step 2: Define search domain types and barrels**

```ts
// Frontend/features/global-search/domain/second-user.ts
export type SecondUser = {
  id: string;
  username: string;
  displayName: string;
  avatarKey?: string | null;
};
```

```ts
// Frontend/features/global-search/domain/grouped-contacts.ts
import type { ChannelData } from "@/features/channels";
import type { GroupData } from "@/features/groups";
import type { SecondUser } from "./second-user";

export type GroupedContacts = {
  users: SecondUser[];
  groups: GroupData[];
  channels: ChannelData[];
};
```

Replace legacy `@/types/channel`, `@/types/group`, and `@/types/user` imports in global-search files with `GroupedContacts` props and access `groupedContacts.users/groups/channels`.

```ts
// Frontend/features/contacts/index.ts
export { ContactsList } from "./ui/components/contacts-list";
export { ContactsSearchBar } from "./ui/components/contacts-search-bar";
export { ContactsSideBar } from "./ui/containers/contacts-side-bar";
```

```ts
// Frontend/features/global-search/index.ts
export { ContactsList, ContactsList as GlobalSearchContactsList } from "./ui/components/contacts-list";
export { ContactsSearchBar, ContactsSearchBar as GlobalSearchContactsSearchBar } from "./ui/components/contacts-search-bar";
export { GlobalSearchSideBar } from "./ui/containers/global-search-side-bar";
export type { GroupedContacts } from "./domain/grouped-contacts";
export type { SecondUser } from "./domain/second-user";
```

Update `Frontend/app/page.tsx`:

```ts
import { ContactsSideBar } from "@/features/contacts";
import { GlobalSearchSideBar } from "@/features/global-search";
```

In the relocated tests, change component imports to the barrels above and type imports to `@/shared/lib/shell-props`. In `legacy-removal.test.tsx`, replace its four component imports with `{ ChannelChats }`, `{ ContactsList }`, `{ GlobalSearchContactsList }`, `{ GroupChats }` from their feature barrels, keep the `data-testid="managed-chat-room"` assertions, and pin the chat mock to:

```ts
jest.mock("@/features/chat", () => ({
  ...jest.requireActual("@/features/chat"),
  ManagedChatRoom: ({ chatType }: { chatType: string }) => (
    <div data-testid="managed-chat-room">{chatType}</div>
  ),
}));
```

- [ ] **Step 3: Run gates and commit exact paths**

Run: `cd Frontend && npm test -- --runInBand --silent features/contacts features/global-search tests/auth/home-hydration.test.tsx` then all seven gates. Expected: PASS.

```bash
git add Frontend/features/contacts/index.ts Frontend/features/contacts/ui/components/contacts-list.tsx Frontend/features/contacts/ui/components/contacts-search-bar.tsx Frontend/features/contacts/ui/containers/contacts-side-bar.tsx Frontend/features/contacts/__tests__/ui/contacts-list.test.tsx Frontend/features/contacts/__tests__/ui/contacts-search-bar.test.tsx Frontend/features/contacts/__tests__/ui/contacts-side-bar.test.tsx
git add Frontend/features/global-search/index.ts Frontend/features/global-search/domain/second-user.ts Frontend/features/global-search/domain/grouped-contacts.ts Frontend/features/global-search/ui/components/contacts-list.tsx Frontend/features/global-search/ui/components/contacts-search-bar.tsx Frontend/features/global-search/ui/containers/global-search-side-bar.tsx Frontend/features/global-search/__tests__/ui/contacts-list.test.tsx Frontend/features/global-search/__tests__/ui/contacts-search-bar.test.tsx Frontend/features/global-search/__tests__/ui/global-search-side-bar.test.tsx Frontend/features/global-search/__tests__/legacy-removal.test.tsx
git add Frontend/app/page.tsx Frontend/components/Contacts/ContactsList.tsx Frontend/components/Contacts/ContactsSearchBar.tsx Frontend/components/Contacts/ContactsSideBar.tsx Frontend/components/GlobalSearch/ContactsList.tsx Frontend/components/GlobalSearch/ContactsSearchBar.tsx Frontend/components/GlobalSearch/GlobalSearchSideBar.tsx
git add Frontend/tests/components/Contacts/ContactsList.test.tsx Frontend/tests/components/Contacts/ContactsSearchBar.test.tsx Frontend/tests/components/Contacts/ContactsSideBar.test.tsx Frontend/tests/components/GlobalSearch/ContactsList.test.tsx Frontend/tests/components/GlobalSearch/ContactsSearchBar.test.tsx Frontend/tests/components/GlobalSearch/GlobalSearchSideBar.test.tsx Frontend/tests/chat/legacy-removal.test.tsx
git commit -m "refactor(frontend): migrate contacts and global search features"
```

---

### Task 8: Migrate AdminDashboard, Error, and auth shell tests

**Files:**
- Create: `Frontend/features/admin/**`, `Frontend/features/error/**`, `Frontend/features/auth/__tests__/ui/*`
- Move: `Frontend/components/AdminDashboard/AdminDashboard.tsx`, `Frontend/components/Error/ErrorPage.tsx`, `Frontend/services/AdminDashboard/index.ts`, `Frontend/tests/components/AdminDashboard/AdminDashboard.test.tsx`, `Frontend/tests/components/Auth/*.test.tsx`
- Modify: `Frontend/app/admin-dashboard/page.tsx`, `Frontend/app/Error/page.tsx`, `Frontend/app/error.tsx`, `Frontend/shared/config/env.ts`

**Interfaces:**
- Consumes: default `apiHandler` and `ApiRequest` from `@/shared/client/http`; response helpers from `@/shared/lib/api-response`.
- Produces: `AdminDashboard` from `@/features/admin`; `ErrorPage` from `@/features/error`; admin gateway functions from `@/features/admin`.

- [ ] **Step 1: Move files and create admin layers**

```bash
mkdir -p Frontend/features/admin/ui/containers Frontend/features/admin/client Frontend/features/admin/domain Frontend/features/admin/__tests__/ui Frontend/features/error/ui/components Frontend/features/error/__tests__/ui Frontend/features/auth/__tests__/ui
git mv Frontend/components/AdminDashboard/AdminDashboard.tsx Frontend/features/admin/ui/containers/admin-dashboard.tsx
git mv Frontend/services/AdminDashboard/index.ts Frontend/features/admin/client/gateway.ts
git mv Frontend/components/Error/ErrorPage.tsx Frontend/features/error/ui/components/error-page.tsx
git mv Frontend/tests/components/AdminDashboard/AdminDashboard.test.tsx Frontend/features/admin/__tests__/ui/admin-dashboard.test.tsx
git mv Frontend/tests/components/Auth/LoginForm.test.tsx Frontend/features/auth/__tests__/ui/login-form.test.tsx
git mv Frontend/tests/components/Auth/SignUpForm.test.tsx Frontend/features/auth/__tests__/ui/signup-form.test.tsx
git mv Frontend/tests/components/Auth/ForgetPasswordForm.test.tsx Frontend/features/auth/__tests__/ui/forget-password-form.test.tsx
git mv Frontend/tests/components/Auth/ResetPasswordForm.test.tsx Frontend/features/auth/__tests__/ui/reset-password-form.test.tsx
git mv Frontend/tests/components/Auth/Verification.test.tsx Frontend/features/auth/__tests__/ui/verification.test.tsx
```

- [ ] **Step 2: Rewrite admin imports without changing the gateway URL**

```bash
rg -l '@/services/AdminDashboard' Frontend/features/admin | xargs sed -i 's#@/services/AdminDashboard#../../client/gateway#g'
```

In `Frontend/features/admin/client/gateway.ts`, replace:
- `@/lib/apiHandler` → `@/shared/client/http`
- `@/types/request` → `{ type ApiRequest } from "@/shared/client/http"`
- `@/types/api` → `@/shared/lib/api-response`
- `import { Group, user } from "@/types/user";` → `import type { AdminGroup, AdminUser } from "../domain/admin";`

Append to the existing `Frontend/shared/config/env.ts` (which already exports `publicConfig`):

```ts
export const legacyServerApiPrefix = String(process.env.NEXT_SERVER_IP);
```

In the gateway, replace the inline env read with `const server = \`${legacyServerApiPrefix}api/v1\`;` and import `legacyServerApiPrefix` from `@/shared/config/env`. Do **not** use `publicConfig.apiBaseUrl` or `serverConfig.apiBaseUrl`; that would change behavior.

Pin the byte-for-byte URL with an exact assertion in `Frontend/features/admin/__tests__/ui/admin-dashboard.test.tsx`: mock only `@/shared/client/http`'s default export, keep `jest.requireActual("@/features/admin")` for the gateway, call `GetUsers()`, and assert the captured request's `endpoint` equals `` `${String(process.env.NEXT_SERVER_IP)}api/v1/admins/users` `` (which is `undefinedapi/v1/admins/users` when the variable is unset). Add this static check:

```bash
rg -n 'publicConfig|serverConfig|NEXT_SERVER_IP' Frontend/features/admin || true
```

Expected: no output. The admin slice must not reference either config module or the raw environment variable.

Create `Frontend/features/admin/domain/admin.ts` with `AdminUser` and `AdminGroup` copied verbatim from the current `Frontend/types/user.ts` shapes (`user` and `Group`). Update `admin-dashboard.tsx` to import those types and `@/shared/lib/api-response`, and convert default exports to named exports.

Create barrels:

```ts
// Frontend/features/admin/index.ts
export { AdminDashboard } from "./ui/containers/admin-dashboard";
export { GetUsers, GetGroups, BanandUnban, FilterandRemovefilter } from "./client/gateway";
export type { AdminUser, AdminGroup } from "./domain/admin";
```

```ts
// Frontend/features/error/index.ts
export { ErrorPage } from "./ui/components/error-page";
```

Update app imports:

```ts
import { AdminDashboard } from "@/features/admin";
import { ErrorPage } from "@/features/error";
```

In `admin-dashboard.test.tsx`, mock `../../client/gateway` instead of the deleted service path.

- [ ] **Step 3: Run gates and commit exact paths**

Run: `cd Frontend && npm test -- --runInBand --silent features/admin features/error features/auth/__tests__/ui` then all seven gates. Expected: PASS.

```bash
git add Frontend/features/admin/index.ts Frontend/features/admin/domain/admin.ts Frontend/features/admin/client/gateway.ts Frontend/features/admin/ui/containers/admin-dashboard.tsx Frontend/features/admin/__tests__/ui/admin-dashboard.test.tsx Frontend/features/error/index.ts Frontend/features/error/ui/components/error-page.tsx Frontend/shared/config/env.ts
git add Frontend/features/auth/__tests__/ui/login-form.test.tsx Frontend/features/auth/__tests__/ui/signup-form.test.tsx Frontend/features/auth/__tests__/ui/forget-password-form.test.tsx Frontend/features/auth/__tests__/ui/reset-password-form.test.tsx Frontend/features/auth/__tests__/ui/verification.test.tsx
git add Frontend/app/admin-dashboard/page.tsx Frontend/app/Error/page.tsx Frontend/app/error.tsx Frontend/components/AdminDashboard/AdminDashboard.tsx Frontend/components/Error/ErrorPage.tsx Frontend/services/AdminDashboard/index.ts
git add Frontend/tests/components/AdminDashboard/AdminDashboard.test.tsx Frontend/tests/components/Auth/LoginForm.test.tsx Frontend/tests/components/Auth/SignUpForm.test.tsx Frontend/tests/components/Auth/ForgetPasswordForm.test.tsx Frontend/tests/components/Auth/ResetPasswordForm.test.tsx Frontend/tests/components/Auth/Verification.test.tsx
git commit -m "refactor(frontend): migrate admin error and auth shell tests"
```

---

### Task 9: Final cleanup, config, docs, and whole-branch verification

**Files:**
- Modify: `Frontend/.eslintrc.cjs`, `Frontend/tailwind.config.ts`, `Frontend/components.json`, `Frontend/package.json`, `Frontend/tests/tsconfig.typecheck.json`, `Frontend/docs/superpowers/follow-ups.md`, `Frontend/docs/superpowers/remaining-audit-findings.md`
- Move: `Frontend/tests/components/Stories/*` → `Frontend/tests/app/stories/*`
- Delete: `Frontend/store/OTPContext.ts`, `Frontend/utils/settings.ts`, `Frontend/types/settings.ts`, `Frontend/types/auth.d.ts`, `Frontend/types/info.d.ts`, `Frontend/types/user.ts`, plus the empty legacy directories left after Tasks 1–8

**Interfaces:**
- Consumes: all feature barrels created in Tasks 2–8.
- Produces: zero `@/components/...` references; `components` removed from `LEGACY`; typecheck covers relocated tests.

- [ ] **Step 1: Move Stories tests and update typecheck include**

```bash
mkdir -p Frontend/tests/app/stories
git mv Frontend/tests/components/Stories/create.test.tsx Frontend/tests/app/stories/create.test.tsx
git mv Frontend/tests/components/Stories/photo.test.tsx Frontend/tests/app/stories/photo.test.tsx
git mv Frontend/tests/components/Stories/storiesmainpage.test.tsx Frontend/tests/app/stories/storiesmainpage.test.tsx
git mv Frontend/tests/components/Stories/view.test.tsx Frontend/tests/app/stories/view.test.tsx
git mv Frontend/tests/components/Stories/write.test.tsx Frontend/tests/app/stories/write.test.tsx
```

In `Frontend/tests/tsconfig.typecheck.json`, replace the include line with:

```json
"include": ["**/*.ts", "**/*.tsx", "../features/**/__tests__/**/*.ts", "../features/**/__tests__/**/*.tsx", "../types/assets.d.ts"],
```

- [ ] **Step 2: Prove zero component imports, then delete exact legacy paths**

```bash
rg -n '@/components/' Frontend/app Frontend/features Frontend/shared Frontend/tests Frontend/cypress || true
```

Expected: no output. Confirm the remaining tracked files with:

```bash
git ls-files Frontend/components Frontend/provider Frontend/store Frontend/utils Frontend/types Frontend/lib
```

After Tasks 1–8, the only files left in those directories should be the six deletion candidates listed in the Files section plus `Frontend/lib/cookiesActions.ts`, `Frontend/lib/utils.ts`, and `Frontend/types/assets.d.ts`. Verify each candidate has zero live callers with `rg -n '<path-or-symbol>' Frontend/app Frontend/features Frontend/services Frontend/shared Frontend/tests Frontend/cypress`, then delete with one exact-path command:

```bash
git rm Frontend/store/OTPContext.ts Frontend/utils/settings.ts Frontend/types/settings.ts Frontend/types/auth.d.ts Frontend/types/info.d.ts Frontend/types/user.ts
```

Do not delete `Frontend/services/Stories/**`, `Frontend/services/mocks/**`, `Frontend/lib/cookiesActions.ts`, `Frontend/lib/utils.ts`, or `Frontend/types/assets.d.ts`. If `git ls-files` reveals any other leftover file under `Frontend/components/`, `Frontend/provider/`, `Frontend/store/`, or `Frontend/utils/`, investigate it and add its exact path to the same `git rm` command only after confirming zero live callers.

- [ ] **Step 3: Update config**

In `Frontend/.eslintrc.cjs`, delete only the line `"components",` from `LEGACY`. Delete `"store",` and `"utils",` only if those directories are empty after Step 2; keep `"lib"`, `"services"`, and `"types"` if any files remain.

In `Frontend/tailwind.config.ts`, replace line 7 with:

```ts
    "./features/**/*.{js,ts,jsx,tsx,mdx}",
    "./shared/**/*.{js,ts,jsx,tsx,mdx}",
```

In `Frontend/components.json`, change both aliases: `"components": "@/components"` → `"components": "@/features"` and `"ui": "@/components/ui"` → `"ui": "@/shared/ui"`.

In `Frontend/package.json`, change `lint:full` to:

```json
"lint:full": "next lint --dir app --dir features --dir lib --dir shared --dir tests",
```

- [ ] **Step 4: Update docs status wording**

In `Frontend/docs/superpowers/follow-ups.md` and `Frontend/docs/superpowers/remaining-audit-findings.md`, record that component ownership, Settings shell, Admin, Error, Contacts, Groups, Channels, SideBar, Voicecalls, and PersonalChats are resolved. Keep the Cypress `/api/v1` helper gap and `it.only` note as open; do not claim Cypress runtime passed.

- [ ] **Step 5: Run full verification and static Cypress checks**

```bash
cd Frontend
npm test -- --runInBand --silent
npm run lint
npm run typecheck
npm run lint:full
npm run typecheck:full
npm run format:check
npm run build
npx prettier --check 'cypress/**/*.{ts,tsx}'
npx tsc --noEmit -p cypress/tsconfig.json
```

Expected: every command exits 0. Do not execute Cypress runtime.

- [ ] **Step 6: Commit exact paths**

Stage only the exact paths changed in Steps 1–4 and the six deleted paths from Step 2:

```bash
git add Frontend/tests/app/stories/create.test.tsx Frontend/tests/app/stories/photo.test.tsx Frontend/tests/app/stories/storiesmainpage.test.tsx Frontend/tests/app/stories/view.test.tsx Frontend/tests/app/stories/write.test.tsx
git add Frontend/tests/components/Stories/create.test.tsx Frontend/tests/components/Stories/photo.test.tsx Frontend/tests/components/Stories/storiesmainpage.test.tsx Frontend/tests/components/Stories/view.test.tsx Frontend/tests/components/Stories/write.test.tsx
git add Frontend/tests/tsconfig.typecheck.json Frontend/.eslintrc.cjs Frontend/tailwind.config.ts Frontend/components.json Frontend/package.json
git add Frontend/docs/superpowers/follow-ups.md Frontend/docs/superpowers/remaining-audit-findings.md
git add Frontend/store/OTPContext.ts Frontend/utils/settings.ts Frontend/types/settings.ts Frontend/types/auth.d.ts Frontend/types/info.d.ts Frontend/types/user.ts
git commit -m "refactor(frontend): complete component migration cleanup"
```

Confirm `git status --short` shows no protected dirty paths staged before committing.

---

## Whole-branch review handoff

After Task 9, run a fresh reviewer over the full branch from `5dff683` (spec commit) through the final cleanup commit. Supply the spec, this plan, the gate transcript, and `git status --short`. Confirm no push, PR, or merge occurred.
