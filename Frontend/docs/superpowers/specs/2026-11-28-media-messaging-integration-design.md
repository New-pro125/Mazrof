# Frontend Media Messaging Integration Design Spec

**Date:** 2026-11-28
**Status:** Approved for planning (design approved 2026-11-28)
**Scope:** `Frontend/` only. Backend media/chat code is consumed as-is; no backend source, configuration, migrations, or package manifests are changed.

## 1. Intent and success criteria

The core 1:1 backend chat slice migrated direct-chat text flows to `/api/chats` and left local media controls as explicit “Unavailable” placeholders. The backend already implements scanned media messages and already returns a signed download URL inside each message view. This slice wires the existing frontend file and voice inputs to that backend contract.

Success looks like:

1. In a selected direct chat, a user can send a local image, video, document, or recorded voice note. The message appears optimistically with the local preview, then is replaced by the backend message without duplicates.
2. Incoming or refreshed media messages render through the existing `ChatLayout` presenters using the backend-provided signed `downloadUrl`; no client-side object key, version, hash, or token is exposed.
3. All media writes call `POST /api/chats/:chatId/messages/media/upload` through a server action, with the httpOnly-cookie access token and an explicit `cache: "no-store"` policy. No browser code calls the media backend directly.
4. The existing polling transport remains the only owner of send, reconcile, rollback, and notification for chat writes. Media reuses that transport; it does not introduce Socket.IO, a proxy route handler, or a second transport instance.
5. Upload validation is shared: the client maps MIME types to backend `kind` values and rejects GIF/sticker picker sends early, while the backend remains authoritative for content type, size, kind match, malware scan, and storage results.
6. Backend errors, including malware (422) and scanner outage (503), surface as destructive toasts with the action error message. A `401` reuses the existing session-expiry logout/redirect path. Failed sends remove the optimistic message.
7. Stickers/GIF picker, ready-`mediaId` attachment, groups/channels, and deferred chat features remain untouched.
8. Approved gates pass from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, and `npm run typecheck`. No boundary-rule suppressions are added.

This spec extends `2026-11-28-backend-chat-design.md`. Where that spec defers media, this slice defines the upload-and-send integration only.

## 2. Current state (evidence)

- `features/chat/domain/chat.ts` already defines `MessageMedia` with `mediaId`, `kind`, `contentType`, `sizeBytes`, `caption`, `durationMs`, `width`, `height`, `downloadUrl`, and `expiresAt`; `Message.media` is `MessageMedia | null`.
- `features/chat/contract/chat.dto.ts` already parses `media` from backend message views, and `features/chat/contract/chat.mapper.ts` already maps it into the domain value without renaming or shimming.
- `components/Chats/ChatLayout.tsx` already maps `image`/`sticker`/`gif` to `MessageImage`, `video` to `MessageVideo`, `voice_note` to `VoiceMessage`, and other kinds to `MessageFile`. A media caption is displayed as the attachment name; `body` remains the text line.
- `features/chat/client/polling-transport.ts` already owns text send, success reconciliation, failure rollback, unauthorized handling, polling, and `message:receive` notification. `features/chat/client/hooks.ts` emits `message:sent` through `getSocket()`.
- `features/chat/server/gateway.ts` contains the only chat backend calls; every call uses `backendFetch` with `cache: "no-store"` and `requireAccessToken()`. `shared/server/http.ts` currently injects `Content-Type: application/json` for every non-empty body, so it cannot forward multipart `FormData` yet.
- `components/Chats/InputMessage/UploadingAlert.tsx` calls `toast({ title: "Unavailable", description: "File messages are not available yet." })`. `VoiceNoteHandler.tsx` produces an `audio/ogg; codecs=opus` blob but resets its timer before send and currently toasts “Unavailable”. `StickersGifs.tsx` and its tests stay as-is.
- `utils/inputMessage.ts` detects only `image`/`video`/`file`; `UploadFileOptions.tsx` stores the chosen `File` and a local preview URL in `store/inputMessage.ts`.
- Backend `POST /api/chats/:chatId/messages/media/upload` accepts multipart fields `kind`, `sizeBytes`, optional `caption`, `durationMs`, `width`, `height`, `replyToMessageId`, followed by one `file` part. It returns the standard message envelope with `media.downloadUrl` and `media.expiresAt`.
- Backend `MediaKindPolicy` accepts `image/jpeg|png|webp`, `video/mp4|webm`, `audio/mpeg|ogg|wav|webm|mp4` for voice notes, and any configured content type for documents. GIF is a separate backend kind but is deferred in this slice.

## 3. Decisions

| Decision      | Choice                                                                                                                                                                 |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope         | Frontend-only direct-chat media send/read using the combined multipart endpoint                                                                                        |
| Write owner   | Keep `polling-transport.ts` as the sole send/reconcile/rollback/notifier; expose a typed media method on `PollingTransport` rather than a function-valued socket event |
| Upload mode   | One request: `FormData` from UI → server action → backend `messages/uploadMedia`                                                                                       |
| Kind mapping  | `image/jpeg                                                                                                                                                            | png | webp → image`, `video/mp4 | webm → video`, allowed audio → `voice_note`, other types → `document`; `image/gif` is rejected with “GIFs are not available yet.” |
| Validation    | Client does MIME/kind and size UX checks; backend remains authoritative for final validation and scanning                                                              |
| Optimistic UI | Insert a media `Message` with a client id and local preview; replace on success, remove on failure                                                                     |
| Errors        | Non-401 failures show destructive toasts; 401 uses `handleChatUnauthorized()`                                                                                          |
| Deferred      | Sticker/GIF picker, ready-`mediaId` attachment, dimension extraction, signed-URL refresh outside selected-chat polling                                                 |

The typed transport method is a refinement of the approved client write flow: it preserves the approved ownership boundary while avoiding a callback in a socket event payload.

## 4. Architecture

### 4.1 File responsibilities

```text
shared/server/http.ts              multipart-safe backendFetch header handling
features/chat/contract/chat.inputs.ts  media FormData validation schema/helper
features/chat/client/media.ts       pure MIME mapping, FormData builder, optimistic message factory
features/chat/server/gateway.ts     postUploadedMedia backend call
features/chat/server/commands.ts    sendUploadedMedia command
features/chat/actions/chats.ts      sendMediaMessageAction ActionResult adapter
features/chat/client/polling-transport.ts  sendMedia method plus shared settle helper
features/chat/client/hooks.ts       useChatActions().sendMediaMessage
components/Chats/InputMessage/UploadingAlert.tsx  file/caption send UI
components/Chats/InputMessage/VoiceNoteHandler.tsx  voice note send UI
```

`features/shared` naming rules remain: kebab-case filenames, named exports only, no `export *`, no boundary-rule suppressions. New tests live under existing `Frontend/tests/` directories.

### 4.2 Contract and validation

- `contract/chat.inputs.ts` exports `sendMediaInputSchema` and `mediaInputFromFormData`.
- `sendMediaInputSchema` validates `chatId` with the existing UUID regex; `kind` as `image | video | document | voice_note`; `sizeBytes` as a positive integer; optional `caption` (1–1000 trimmed characters), `durationMs` (1–86,400,000), `width`/`height` (1–16,384), and `replyToMessageId`; and `file` as a `File` instance.
- `mediaInputFromFormData` returns only the recognized string fields plus the file. Missing/blank fields are omitted; a missing `file` produces a Zod validation failure.
- The action rebuilds a clean `FormData` from the parsed values, setting text fields before `file`, so unexpected client fields never reach the backend parser.

### 4.3 Client media helpers

- `client/media.ts` exports `MediaUploadMetadata`, `mediaKindForMime`, `buildMediaFormData`, `createClientId`, and `optimisticMediaMessage`.
- `mediaKindForMime` lowercases and strips codec parameters (`audio/ogg; codecs=opus` → `audio/ogg`). It returns `null` only for `image/gif`; all other MIME values become `document`, and the backend rejects unconfigured types.
- `buildMediaFormData` throws `Error("GIFs are not available yet.")` when `mediaKindForMime` returns `null`; otherwise it sets `kind`, `sizeBytes: String(file.size)`, optional trimmed `caption`, optional clamped `durationMs`, and a normalized `File` whose `type` has no codec parameters.
- `optimisticMediaMessage` builds a `Message` with `type: "media"`, `body: null`, `clientId`, `senderId`, local `downloadUrl`, and `expiresAt` one hour ahead.

### 4.4 Server and actions

- `postUploadedMedia(chatId, formData)` calls `/api/chats/${chatId}/messages/media/upload` with `{ cache: "no-store", token: requireAccessToken(), method: "POST", body: formData }` and maps the returned view through `messageListDtoSchema`/`toMessage`.
- `sendUploadedMedia(chatId, formData)` is the command wrapper; it contains no HTTP details.
- `sendMediaMessageAction(chatId, formData)` validates with `mediaInputFromFormData` + `sendMediaInputSchema`, rebuilds the clean `FormData`, calls `sendUploadedMedia`, and returns `ActionResult<Message>`. Zod errors become `{ code: "VALIDATION", message: "Invalid input" }`; other errors use `toActionError`.
- `shared/server/http.ts` changes one condition: when `init.body instanceof FormData`, it does not set `Content-Type`; Fetch/undici supplies the multipart boundary. All other JSON-body behavior is unchanged.

### 4.5 Transport and hooks

- `PollingTransport` gains `sendMedia(input): Promise<void>` with fields `chatId`, `senderId`, `file`, `previewUrl?`, and `metadata?: MediaUploadMetadata`.
- A local `settleSend(chatId, clientId, result, previewUrl?)` helper is used by both text and media paths: on failure remove the optimistic message, call `handleChatUnauthorized()` for `UNAUTHORIZED`, and show a destructive toast for media failures; on success upsert `{ ...result.data, clientId }` and notify `message:receive`.
- `useChatActions().sendMediaMessage(chatId, file, metadata?, previewUrl?)` obtains the viewer id from `useSession`, creates an optimistic message in the store, then calls `getChatSocket().sendMedia(...)`. If the installed transport lacks `sendMedia`, it removes the optimistic message and shows a destructive “Chat sync unavailable” toast.
- Polling continues to exclude optimistic client ids from mark-read, so an in-flight upload never advances the watermark.

### 4.6 UI wiring

- `UploadingAlert.sendFile()` calls `sendMediaMessage` with `uploadedFile`, `caption`, and the existing preview `url`; it clears `url`, `fileType`, `uploadedFile`, `caption`, `textMessage`, alert state, and max-size error after invoking the send.
- `VoiceNoteHandler` stores the elapsed duration when recording stops, normalizes the blob through `buildMediaFormData`, sends with `kind: "voice_note"` and `durationMs: Math.max(1, elapsedSeconds * 1000)`, then clears the audio blob/URL and timer.
- `StickersGifs.tsx` keeps its existing “Unavailable” toast and tests.
- `ChatLayout.tsx` needs no behavioral change; the existing media mapping is reused as-is.

## 5. Data flow

```text
UI file/voice input
  -> useChatActions().sendMediaMessage
  -> optimistic Message in chat store
  -> PollingTransport.sendMedia
  -> buildMediaFormData
  -> sendMediaMessageAction(chatId, FormData)
  -> validate + rebuild clean FormData
  -> sendUploadedMedia
  -> postUploadedMedia
  -> backendFetch (bearer token, no-store, multipart)
  -> message DTO -> domain Message
  -> store replace + message:receive notification
```

Polling of the selected chat continues every ~5s and refreshes the signed download URL for messages in that page. Expired URLs in older pages are not proactively refreshed in this slice.

## 6. Error handling

- `UNAUTHORIZED`: transport removes the optimistic message and calls `handleChatUnauthorized()`, which logs out and redirects to `/login`.
- `VALIDATION`: action returns a sanitized validation error; transport shows a destructive toast with “Invalid input”.
- Other backend errors (`NOT_CHAT_MEMBER`, `EMAIL_NOT_VERIFIED`, `RATE_LIMITED`, `CONFLICT`, malware `422`, scanner outage `503`, etc.): `toActionError` supplies the user-visible message; transport shows it in a destructive toast and rolls back.
- Invalid backend response shape becomes `ContractError` in the gateway and follows the same toast/rollback path.
- GIF/unsupported local input fails before the action with the explicit “GIFs are not available yet.” toast from the transport hook.

## 7. Testing and verification

1. `tests/shared/server-http.test.ts`: `FormData` body keeps bearer token and `no-store`, and does not get `Content-Type: application/json`.
2. `tests/chat/media.test.ts`: MIME mapping (including codec stripping and GIF null), clean FormData field order/content, normalized audio File type, and optimistic media message fields.
3. `tests/chat/contract.test.ts`: `mediaInputFromFormData` + schema accept valid fields, omit blanks, and reject missing file / bad chat id / bad kind.
4. `tests/chat/server.test.ts`: `postUploadedMedia` sends the exact path and options and maps the response.
5. `tests/chat/actions.test.ts`: action validates, rebuilds clean FormData without extra fields, returns domain message, and handles validation errors.
6. `tests/chat/write-flows.test.tsx`: optimistic insert, emit through transport, success replace, failure rollback/toast, unauthorized logout/redirect, and no mark-read on optimistic ids.
7. Component tests: `UploadingAlert` sends caption/file and clears state; `VoiceNoteHandler` sends voice with duration and normalized MIME.
8. Final gates from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`.

## 8. Risks and mitigations

| Risk                                                | Mitigation                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Multipart boundary lost by helper                   | Omit `Content-Type` only for `FormData`; assert in test                              |
| Backend field order limit                           | Rebuild `FormData` in the action with text fields before `file`                      |
| GIF silently rejected by backend kind policy        | Map `image/gif` to `null` and show a local toast before sending                      |
| Recorder MIME contains codecs                       | Strip parameters and construct a normalized `File` before upload                     |
| Zero-length recording violates `durationMs` minimum | Clamp to at least 1 ms and keep it as an integer                                     |
| Optimistic media duplicates or lingers              | `clientId` replacement/removal shared with text send; polling ignores optimistic ids |
| No transport installed in a test or partial mount   | Guard `sendMedia` availability, roll back, and show “Chat sync unavailable”          |
| Signed URL expiration in older pages                | Selected-chat polling refreshes page 1; explicit refresh for older pages is deferred |

## 9. Out of scope

- Backend changes, database migrations, or new dependencies.
- Ready-`mediaId` attach flow and standalone media upload/finalize UI.
- Sticker/GIF picker sends and dimension extraction.
- Groups, channels, secret chats, mentions, pins, drafts, mute, self-destruct, search, and notifications.
- Visual redesign, new Tailwind tokens, or removal of existing test selectors.
- Credential rotation and auth deferred minors tracked separately.

## 10. Planning constraints

- Commit only `Frontend/` paths for implementation. Do not stage or commit dirty root/backend files, pre-existing untracked frontend files (`lib/utils.ts`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`), or `.superpowers/`.
- Keep `backend/` read-only; do not run backend gates as frontend acceptance.
- Raw `fetch` remains only in `shared/server/http.ts` and `shared/client/http.ts`. Every `backendFetch` chat call passes explicit `cache: "no-store"`.
- No new top-level folders, no default exports in `features/`/`shared/`, and no boundary-rule suppressions.
