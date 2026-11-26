# Temporary typecheck shims

`tests/tsconfig.typecheck.json` redirects the following production modules to declaration-only shims so the scoped test typecheck gate is green. These shims are temporary: remove the `paths` entry and its `.d.ts` file when the owning feature slice migrates, or when full-repo typecheck becomes clean. They are not used by Jest or runtime code.

| Shimmed module | Shim file | Reason |
| --- | --- | --- |
| `@/components/Auth/SignUpForm` | `shims/SignUpForm.d.ts` | `components/Auth/SignUpForm.tsx:112` fails with `{}` missing `Keys.publicKey` / `Keys.privateKey`. |
| `@/components/SideBar/ChatsList` | `shims/ChatsList.d.ts` | `components/SideBar/ChatsList.tsx:73-106` fails because `ChannelData` / `GroupData` lack `image` and `name`. |
| `@/components/SideBar/SideBar` | `shims/SideBar.d.ts` | `components/SideBar/SideBar.tsx:13` imports `./ChatsList` relatively; shimming `@/components/SideBar/ChatsList` alone would still pull the failing production file into the typecheck graph. |
| `@/hooks/useUsers` | `shims/useUsers.d.ts` | `hooks/useUsers.ts:24` compares `string` with `number`. |
| `@/lib/encryption` | `shims/encryption.d.ts` | `lib/encryption.ts:89` passes `Uint8Array<ArrayBufferLike>` where `BufferSource` is required. |

`tests/types/compat.d.ts` contains related ambient declarations for `*.jpg`, `@/types/channel`, `@/types/group`, `@/hooks/useUsers`, and `@/lib/encryption`. They exist for the same baseline type errors and should be removed together with the corresponding shims.

Full-repo gates are exposed explicitly as `npm run lint:full` (`next lint`) and `npm run typecheck:full` (`tsc --noEmit`). Both were red before Task 1 and remain outside the scoped green gate.
