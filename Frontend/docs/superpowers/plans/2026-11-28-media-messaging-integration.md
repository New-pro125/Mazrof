# Frontend Media Messaging Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire direct-chat file and voice inputs to the existing backend combined multipart media upload route while preserving the polling transport as the only chat write owner.

**Architecture:** Add multipart support to the shared server HTTP helper, validate and rebuild a clean `FormData` in a new chat server action, and extend the existing polling transport with a `sendMedia` method that owns optimistic insert, reconciliation, rollback, notifications, and error toasts. UI components only collect a file/caption or recording and call `useChatActions().sendMediaMessage`.

**Tech Stack:** Next.js 14 App Router server actions, React 18, TypeScript 5 via `tests/tsconfig.typecheck.json`, Zod 3, Zustand 5, Jest + Testing Library, existing `backendFetch` seam.

**Spec:** `Frontend/docs/superpowers/specs/2026-11-28-media-messaging-integration-design.md`

## Global Constraints

- Work only in `Frontend/` implementation paths; keep `backend/` and dirty root files read-only.
- Do not stage or commit dirty root/backend files, pre-existing untracked frontend files (`lib/utils.ts`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`), or `.superpowers/`.
- No new dependencies, no new top-level folders, no package manifest changes.
- Named exports only in `features/` and `shared/`; kebab-case filenames; no `export *`; no boundary-rule suppressions.
- Raw `fetch` lives only in `shared/server/http.ts` and `shared/client/http.ts`.
- Every `backendFetch` chat call passes `cache: "no-store"` and the httpOnly-cookie bearer token.
- Multipart text fields must be set before the `file` part; the action rebuilds `FormData` so client extras never reach the backend parser.
- MIME mapping: `image/jpeg|png|webp → image`, `video/mp4|webm → video`, `audio/mpeg|ogg|wav|webm|mp4 → voice_note`, other MIME values → `document`, `image/gif → null` with “GIFs are not available yet.”
- Backend remains authoritative for size, content type, kind match, malware scan, and storage failures.
- Gates from `Frontend/`: `npm test -- --runInBand --silent`, `npm run lint`, `npm run typecheck`.

## Review Focus

- **FormData boundary:** a multipart body must keep its generated boundary and bearer token — pinned in Task 1 Step 1.
- **Field order and unexpected fields:** backend parser requires text fields before `file` and allows at most seven fields — pinned in Task 2 Step 1 and Task 3 Step 1.
- **GIF and audio codecs:** `image/gif` must fail locally and `audio/ogg; codecs=opus` must normalize to `audio/ogg` — pinned in Task 2 Step 1.
- **Optimistic lifecycle:** success replaces by `clientId`, failure removes, 401 logs out without a duplicate toast, and polling never marks optimistic ids read — pinned in Task 4 Step 1.
- **UI payload correctness:** file/voice components must send the selected bytes, caption/duration, and local preview, then clear state — pinned in Task 5 Step 1.

Run all shell commands from the repository root unless a command explicitly changes to `Frontend/`.

---

### Task 1: Multipart-safe backendFetch

**Files:**
- Modify: `Frontend/shared/server/http.ts:33-36`
- Test: `Frontend/tests/shared/server-http.test.ts`

**Interfaces:**
- Consumes: existing `backendFetch(path, options)` API.
- Produces: `backendFetch` preserves a `FormData` body without injecting `Content-Type: application/json`; all other callers unchanged.

- [ ] **Step 1: Write the failing test**

Append this test inside the `describe("backendFetch", ...)` block in `Frontend/tests/shared/server-http.test.ts`:

```ts
  it("leaves multipart boundaries to fetch for FormData bodies", async () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("file", new File(["bytes"], "photo.png", { type: "image/png" }));
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ success: true, data: { id: "m1" } }),
    });

    await backendFetch("/api/chats/c1/messages/media/upload", {
      cache: "no-store",
      token: "access",
      method: "POST",
      body: form,
    });

    const init = (fetch as jest.Mock).mock.calls[0][1];
    expect(init.body).toBe(form);
    expect(init.headers.get("Content-Type")).toBeNull();
    expect(init.headers.get("Authorization")).toBe("Bearer access");
    expect(init.cache).toBe("no-store");
  });
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd Frontend && npm test -- tests/shared/server-http.test.ts --runInBand
```

Expected: FAIL because `Content-Type` is currently `application/json`.

- [ ] **Step 3: Write the minimal implementation**

Replace the header block in `Frontend/shared/server/http.ts` with:

```ts
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
cd Frontend && npm test -- tests/shared/server-http.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/shared/server/http.ts Frontend/tests/shared/server-http.test.ts
git commit -m "fix(chat): preserve multipart boundaries in backendFetch"
```

---

### Task 2: Media contract and client helpers

**Files:**
- Create: `Frontend/features/chat/client/media.ts`
- Modify: `Frontend/features/chat/contract/chat.inputs.ts`
- Test: `Frontend/tests/chat/media.test.ts`
- Test: `Frontend/tests/chat/contract.test.ts`

**Interfaces:**
- Consumes: `Message` from `features/chat/domain/chat.ts`; existing `uuid` regex in `contract/chat.inputs.ts`.
- Produces: `MediaUploadMetadata`, `mediaKindForMime(mime)`, `buildMediaFormData(file, metadata?)`, `createClientId()`, `optimisticMediaMessage(input)`, `sendMediaInputSchema`, `mediaInputFromFormData(formData)`, `SendMediaInput`.

- [ ] **Step 1: Write the failing tests**

Create `Frontend/tests/chat/media.test.ts` with:

```ts
import {
  buildMediaFormData,
  createClientId,
  mediaKindForMime,
  optimisticMediaMessage,
} from "@/features/chat/client/media";

describe("chat media helpers", () => {
  it("maps MIME types and strips codec parameters", () => {
    expect(mediaKindForMime("image/png")).toBe("image");
    expect(mediaKindForMime("video/webm")).toBe("video");
    expect(mediaKindForMime("audio/ogg; codecs=opus")).toBe("voice_note");
    expect(mediaKindForMime("application/pdf")).toBe("document");
    expect(mediaKindForMime("image/gif")).toBeNull();
  });

  it("builds ordered multipart fields and normalizes audio MIME", () => {
    const file = new File(["audio"], "voice.ogg", { type: "audio/ogg; codecs=opus" });
    const form = buildMediaFormData(file, { caption: "  hello  ", durationMs: 0 });

    expect([...form.keys()]).toEqual(["kind", "sizeBytes", "caption", "durationMs", "file"]);
    expect(form.get("kind")).toBe("voice_note");
    expect(form.get("durationMs")).toBe("1");
    expect((form.get("file") as File).type).toBe("audio/ogg");
  });

  it("rejects GIF files before building a request", () => {
    const file = new File(["gif"], "anim.gif", { type: "image/gif" });
    expect(() => buildMediaFormData(file)).toThrow("GIFs are not available yet.");
  });

  it("builds an optimistic media message with a client id and preview", () => {
    const file = new File(["png"], "photo.png", { type: "image/png" });
    const message = optimisticMediaMessage({
      chatId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b",
      senderId: "viewer-1",
      file,
      previewUrl: "data:image/png;base64,AAA",
      metadata: { caption: "caption" },
    });

    expect(message.id).toBe(message.clientId);
    expect(message.type).toBe("media");
    expect(message.body).toBeNull();
    expect(message.media).toMatchObject({
      kind: "image",
      caption: "caption",
      downloadUrl: "data:image/png;base64,AAA",
    });
    expect(createClientId()).toMatch(/^client-/);
  });
});
```

Append to `Frontend/tests/chat/contract.test.ts` and extend its first import from `@/features/chat/contract/chat.inputs`:

```ts
import {
  mediaInputFromFormData,
  sendMediaInputSchema,
} from "@/features/chat/contract/chat.inputs";

describe("chat media input contract", () => {
  const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

  it("parses recognized media fields and ignores blank extras", () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("sizeBytes", "12");
    form.set("caption", "hello");
    form.set("extra", "ignored");
    form.set("file", new File(["bytes"], "photo.png", { type: "image/png" }));

    const parsed = sendMediaInputSchema.parse({
      ...mediaInputFromFormData(form),
      chatId: CHAT_ID,
    });

    expect(parsed).toMatchObject({ chatId: CHAT_ID, kind: "image", sizeBytes: 12, caption: "hello" });
    expect(parsed).not.toHaveProperty("extra");
  });

  it("rejects a missing file and an invalid chat id", () => {
    const form = new FormData();
    form.set("kind", "document");
    form.set("sizeBytes", "12");

    expect(() => sendMediaInputSchema.parse({ ...mediaInputFromFormData(form), chatId: CHAT_ID })).toThrow();
    form.set("file", new File(["x"], "x.pdf", { type: "application/pdf" }));
    expect(() => sendMediaInputSchema.parse({ ...mediaInputFromFormData(form), chatId: "not-a-uuid" })).toThrow();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd Frontend && npm test -- tests/chat/media.test.ts tests/chat/contract.test.ts --runInBand
```

Expected: FAIL because `media.ts` and the input schema do not exist yet.

- [ ] **Step 3: Write the minimal implementation**

Create `Frontend/features/chat/client/media.ts` with:

```ts
import type { Message } from "../domain/chat";

export type MediaUploadMetadata = {
  caption?: string;
  durationMs?: number;
};

const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const VIDEO_MIME_TYPES = new Set(["video/mp4", "video/webm"]);
const VOICE_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/mp4",
]);

export function createClientId(): string {
  return `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function mediaKindForMime(
  mime: string,
): "image" | "video" | "document" | "voice_note" | null {
  const normalized = mime.split(";", 1)[0].trim().toLowerCase();
  if (normalized === "image/gif") return null;
  if (IMAGE_MIME_TYPES.has(normalized)) return "image";
  if (VIDEO_MIME_TYPES.has(normalized)) return "video";
  if (VOICE_MIME_TYPES.has(normalized)) return "voice_note";
  return "document";
}

function normalizedFile(file: File): File {
  const type = file.type.split(";", 1)[0].trim().toLowerCase() || "application/octet-stream";
  return new File([file], file.name || "upload", { type });
}

export function buildMediaFormData(file: File, metadata: MediaUploadMetadata = {}): FormData {
  const kind = mediaKindForMime(file.type);
  if (kind === null) throw new Error("GIFs are not available yet.");

  const form = new FormData();
  form.set("kind", kind);
  form.set("sizeBytes", String(file.size));
  const caption = metadata.caption?.trim();
  if (caption) form.set("caption", caption);
  if (metadata.durationMs !== undefined) {
    form.set("durationMs", String(Math.max(1, Math.floor(metadata.durationMs))));
  }
  form.set("file", normalizedFile(file), file.name || "upload");
  return form;
}

export function optimisticMediaMessage(input: {
  chatId: string;
  senderId: string;
  file: File;
  previewUrl?: string;
  metadata?: MediaUploadMetadata;
}): Message {
  const clientId = createClientId();
  const kind = mediaKindForMime(input.file.type) ?? "document";

  return {
    id: clientId,
    clientId,
    chatId: input.chatId,
    senderId: input.senderId,
    type: "media",
    body: null,
    replyToMessageId: null,
    forwardedFromChatId: null,
    forwardedFromMessageId: null,
    forwardedFromTitle: null,
    editedAt: null,
    deletedAt: null,
    createdAt: new Date().toISOString(),
    readAt: null,
    pinnedAt: null,
    pinExpiresAt: null,
    media: {
      mediaId: clientId,
      kind,
      contentType: input.file.type || "application/octet-stream",
      sizeBytes: input.file.size,
      caption: input.metadata?.caption?.trim() ?? null,
      durationMs: input.metadata?.durationMs ?? null,
      width: null,
      height: null,
      downloadUrl: input.previewUrl ?? "",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    },
    mentions: [],
  };
}
```

Append to `Frontend/features/chat/contract/chat.inputs.ts`:

```ts
const mediaKind = z.enum(["image", "video", "document", "voice_note"]);

export const sendMediaInputSchema = z.object({
  chatId: uuid,
  kind: mediaKind,
  sizeBytes: z.coerce.number().int().positive(),
  caption: z.string().trim().min(1).max(1000).optional(),
  durationMs: z.coerce.number().int().min(1).max(86_400_000).optional(),
  width: z.coerce.number().int().min(1).max(16_384).optional(),
  height: z.coerce.number().int().min(1).max(16_384).optional(),
  replyToMessageId: uuid.optional(),
  file: z.instanceof(File),
});

export function mediaInputFromFormData(formData: FormData): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  const fields = [
    "kind",
    "sizeBytes",
    "caption",
    "durationMs",
    "width",
    "height",
    "replyToMessageId",
  ] as const;

  for (const key of fields) {
    const value = formData.get(key);
    if (typeof value === "string" && value.length > 0) input[key] = value;
  }
  const file = formData.get("file");
  if (file instanceof File) input.file = file;
  return input;
}

export type SendMediaInput = z.infer<typeof sendMediaInputSchema>;
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd Frontend && npm test -- tests/chat/media.test.ts tests/chat/contract.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/client/media.ts Frontend/features/chat/contract/chat.inputs.ts Frontend/tests/chat/media.test.ts Frontend/tests/chat/contract.test.ts
git commit -m "feat(chat): add media upload helpers and contract"
```

---

### Task 3: Media server gateway, command, and action

**Files:**
- Modify: `Frontend/features/chat/server/gateway.ts`
- Modify: `Frontend/features/chat/server/commands.ts`
- Modify: `Frontend/features/chat/actions/chats.ts`
- Test: `Frontend/tests/chat/server.test.ts`
- Test: `Frontend/tests/chat/actions.test.ts`

**Interfaces:**
- Consumes: `sendMediaInputSchema`, `mediaInputFromFormData` from Task 2; `backendFetch`, `requireAccessToken`, `messageListDtoSchema`, `toMessage` from existing code.
- Produces: `postUploadedMedia(chatId, formData)`, `sendUploadedMedia(chatId, formData)`, `sendMediaMessageAction(chatId, formData)`.

- [ ] **Step 1: Write the failing tests**

In `Frontend/tests/chat/server.test.ts`, add `postUploadedMedia` to the gateway import list, then append this test inside `describe("chat gateway", ...)`:

```ts
  it("uploads media with multipart body, bearer token, and no-store", async () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("file", new File(["png"], "photo.png", { type: "image/png" }));
    (backendFetch as jest.Mock).mockResolvedValueOnce({
      ...messageDto,
      type: "media",
      media: {
        mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
        kind: "image",
        contentType: "image/png",
        sizeBytes: 3,
        caption: null,
        durationMs: null,
        width: null,
        height: null,
        downloadUrl: "https://cdn.test/photo.png",
        expiresAt: "2026-11-29T10:05:00.000Z",
      },
    });

    await expect(postUploadedMedia(CHAT_ID, form)).resolves.toMatchObject({
      type: "media",
      media: { kind: "image" },
    });

    expect(backendFetch).toHaveBeenCalledWith(
      `/api/chats/${CHAT_ID}/messages/media/upload`,
      {
        cache: "no-store",
        token: "access",
        method: "POST",
        body: form,
      },
    );
  });
```

In `Frontend/tests/chat/actions.test.ts`:
1. Add `sendMediaMessageAction` to the import from `@/features/chat/actions/chats`.
2. Add `sendUploadedMedia` to the import from `@/features/chat/server/commands`.
3. Add `sendUploadedMedia: jest.fn()` to the `jest.mock("@/features/chat/server/commands", ...)` factory.
4. Append these tests inside `describe("chat actions", ...)`:

```ts
  it("validates and forwards a clean multipart payload", async () => {
    const form = new FormData();
    form.set("kind", "image");
    form.set("sizeBytes", "12");
    form.set("caption", " hello ");
    form.set("extra", "must-not-forward");
    form.set("file", new File(["bytes"], "photo.png", { type: "image/png" }));
    (sendUploadedMedia as jest.Mock).mockResolvedValue({ ...message, type: "media" });

    const result = await sendMediaMessageAction(CHAT_ID, form);

    expect(result).toEqual({ ok: true, data: { ...message, type: "media" } });
    const [chatId, upload] = (sendUploadedMedia as jest.Mock).mock.calls[0];
    expect(chatId).toBe(CHAT_ID);
    expect([...upload.keys()]).toEqual(["kind", "sizeBytes", "caption", "file"]);
    expect(upload.get("caption")).toBe("hello");
    expect(upload.get("extra")).toBeNull();
  });

  it("returns VALIDATION when the upload has no file", async () => {
    const form = new FormData();
    form.set("kind", "document");
    form.set("sizeBytes", "12");

    const result = await sendMediaMessageAction(CHAT_ID, form);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("VALIDATION");
    expect(sendUploadedMedia).not.toHaveBeenCalled();
  });
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd Frontend && npm test -- tests/chat/server.test.ts tests/chat/actions.test.ts --runInBand
```

Expected: FAIL because the gateway function and action do not exist yet.

- [ ] **Step 3: Write the minimal implementation**

Append to `Frontend/features/chat/server/gateway.ts`:

```ts
export async function postUploadedMedia(chatId: string, formData: FormData): Promise<Message> {
  const raw = await backendFetch<unknown>(
    `/api/chats/${chatId}/messages/media/upload`,
    {
      cache: "no-store" as const,
      token: requireAccessToken(),
      method: "POST",
      body: formData,
    },
  );
  return toMessage(parse(messageListDtoSchema, [raw])[0]);
}
```

In `Frontend/features/chat/server/commands.ts`, add `postUploadedMedia` to the gateway import and append:

```ts
export async function sendUploadedMedia(chatId: string, formData: FormData) {
  return postUploadedMedia(chatId, formData);
}
```

In `Frontend/features/chat/actions/chats.ts`:
1. Add `mediaInputFromFormData` and `sendMediaInputSchema` to the `../contract/chat.inputs` import.
2. Add `sendUploadedMedia` to the `../server/commands` import.
3. Append:

```ts
export async function sendMediaMessageAction(
  chatId: string,
  formData: FormData,
): Promise<ActionResult<Message>> {
  try {
    const parsed = sendMediaInputSchema.parse({
      ...mediaInputFromFormData(formData),
      chatId,
    });
    const upload = new FormData();
    upload.set("kind", parsed.kind);
    upload.set("sizeBytes", String(parsed.sizeBytes));
    if (parsed.caption) upload.set("caption", parsed.caption);
    if (parsed.durationMs !== undefined) upload.set("durationMs", String(parsed.durationMs));
    if (parsed.width !== undefined) upload.set("width", String(parsed.width));
    if (parsed.height !== undefined) upload.set("height", String(parsed.height));
    if (parsed.replyToMessageId) upload.set("replyToMessageId", parsed.replyToMessageId);
    upload.set("file", parsed.file);

    return { ok: true, data: await sendUploadedMedia(parsed.chatId, upload) };
  } catch (error) {
    return { ok: false, error: toActionFailure(error) };
  }
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd Frontend && npm test -- tests/chat/server.test.ts tests/chat/actions.test.ts --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/server/gateway.ts Frontend/features/chat/server/commands.ts Frontend/features/chat/actions/chats.ts Frontend/tests/chat/server.test.ts Frontend/tests/chat/actions.test.ts
git commit -m "feat(chat): add media upload server action"
```

---

### Task 4: Polling transport and chat hook media writes

**Files:**
- Modify: `Frontend/features/chat/client/polling-transport.ts`
- Modify: `Frontend/features/chat/client/hooks.ts`
- Test: `Frontend/tests/chat/write-flows.test.tsx`

**Interfaces:**
- Consumes: `sendMediaMessageAction` from Task 3; `buildMediaFormData`, `optimisticMediaMessage`, `MediaUploadMetadata` from Task 2; `isUnauthorizedResult`, `handleChatUnauthorized` from existing code.
- Produces: `PollingTransport.sendMedia(input)`, `useChatActions().sendMediaMessage(chatId, file, metadata?, previewUrl?)`.

- [ ] **Step 1: Write the failing tests**

In `Frontend/tests/chat/write-flows.test.tsx`:
1. Add `sendMediaMessageAction` to the mocked actions import and mock factory.
2. Add `import { toast } from "@/shared/ui/use-toast";` and `jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));`.
3. Add a media fixture after `MESSAGE_ID`:

```ts
const MEDIA_MESSAGE = {
  id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a90",
  chatId: CHAT_ID,
  senderId: "viewer-1",
  type: "media" as const,
  body: null,
  replyToMessageId: null,
  forwardedFromChatId: null,
  forwardedFromMessageId: null,
  forwardedFromTitle: null,
  editedAt: null,
  deletedAt: null,
  createdAt: "2026-11-28T10:20:00.000Z",
  readAt: null,
  pinnedAt: null,
  pinExpiresAt: null,
  media: {
    mediaId: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a91",
    kind: "image",
    contentType: "image/png",
    sizeBytes: 5,
    caption: "hello",
    durationMs: null,
    width: null,
    height: null,
    downloadUrl: "https://cdn.test/photo.png",
    expiresAt: "2026-11-29T10:20:00.000Z",
  },
  mentions: [],
};
```

4. Append these tests inside `describe("chat write flows", ...)`:

```ts
  it("replaces an optimistic media message with the backend message", async () => {
    (sendMediaMessageAction as jest.Mock).mockResolvedValue({ ok: true, data: MEDIA_MESSAGE });
    const { result } = renderHook(() => useChatActions(null));
    const file = new File(["bytes"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current.sendMediaMessage(
        CHAT_ID,
        file,
        { caption: "hello" },
        "data:image/png;base64,AAA",
      );
    });

    const messages = useChatStore.getState().getMessages(CHAT_ID);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      id: MEDIA_MESSAGE.id,
      clientId: expect.any(String),
      type: "media",
      media: { caption: "hello", downloadUrl: "https://cdn.test/photo.png" },
    });
    expect(sendMediaMessageAction).toHaveBeenCalledTimes(1);
  });

  it("rolls back a failed media send and shows a destructive toast", async () => {
    (sendMediaMessageAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "scan failed" },
    });
    const { result } = renderHook(() => useChatActions(null));
    const file = new File(["bytes"], "photo.png", { type: "image/png" });

    await act(async () => {
      await result.current.sendMediaMessage(CHAT_ID, file);
    });

    expect(useChatStore.getState().getMessages(CHAT_ID)).toEqual([]);
    expect(toast).toHaveBeenCalledWith({
      title: "Upload failed",
      description: "scan failed",
      variant: "destructive",
    });
  });

  it("logs out on unauthorized media send without showing an upload toast", async () => {
    const originalLocation = Object.getOwnPropertyDescriptor(window, "location");
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: jest.fn() },
    });
    const assignSpy = jest.spyOn(window.location, "assign");
    try {
      (logoutAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
      const error = { code: "UNAUTHORIZED" as const, message: "Login again" };
      (sendMediaMessageAction as jest.Mock).mockResolvedValue({ ok: false, error });
      const { result } = renderHook(() => useChatActions(null));

      await act(async () => {
        await result.current.sendMediaMessage(
          CHAT_ID,
          new File(["bytes"], "photo.png", { type: "image/png" }),
        );
      });

      await waitFor(() => expect(logoutAction).toHaveBeenCalled());
      expect(assignSpy).toHaveBeenCalledWith("/login");
      expect(toast).not.toHaveBeenCalledWith(
        expect.objectContaining({ title: "Upload failed" }),
      );
    } finally {
      assignSpy.mockRestore();
      if (originalLocation) Object.defineProperty(window, "location", originalLocation);
    }
  });
```

No new mark-read test is needed here: `Frontend/tests/chat/client.test.ts` already covers “marks a backend message read instead of a trailing optimistic message”, which protects the `lastSynced` filter in `polling-transport.ts` that also excludes in-flight media messages.

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd Frontend && npm test -- tests/chat/write-flows.test.tsx --runInBand
```

Expected: FAIL because `sendMediaMessage` is not exported by `useChatActions`.

- [ ] **Step 3: Write the minimal implementation**

In `Frontend/features/chat/client/polling-transport.ts`:
1. Add imports:

```ts
import type { ActionResult } from "@/shared/lib/action-result";
import { toast } from "@/shared/ui/use-toast";

import {
  listChatsAction,
  listMessagesAction,
  markReadAction,
  sendMediaMessageAction,
  sendMessageAction,
} from "../actions/chats";
import { buildMediaFormData, optimisticMediaMessage, type MediaUploadMetadata } from "./media";
```

2. Replace the `PollingTransport` type with:

```ts
export type MediaSendInput = {
  chatId: string;
  senderId: string;
  file: File;
  previewUrl?: string;
  metadata?: MediaUploadMetadata;
};

export type PollingTransport = SocketTransport & {
  pollNow: () => Promise<void>;
  pollChatNow: () => Promise<void>;
  pollListNow: () => Promise<void>;
  sendMedia: (input: MediaSendInput) => Promise<void>;
};
```

3. Add this helper immediately after `const notify = ...`:

```ts
  const settleSend = (
    chatId: string,
    clientId: string,
    result: ActionResult<Message>,
    toastOnFailure = false,
  ) => {
    if (!result.ok) {
      for (const message of useChatStore.getState().getMessages(chatId)) {
        if (message.clientId === clientId) {
          useChatStore.getState().removeMessage(chatId, message.id);
        }
      }
      if (isUnauthorizedResult(result)) void handleChatUnauthorized();
      else if (toastOnFailure) {
        toast({
          title: "Upload failed",
          description: result.error.message,
          variant: "destructive",
        });
      }
      return;
    }

    const message: Message = { ...result.data, clientId };
    useChatStore.getState().upsertMessage(chatId, message);
    notify(message);
  };
```

4. Replace the existing `emit` block with:

```ts
    emit: (event, payload) => {
      if (event !== "message:sent") return;
      const sent = payload as ChatSocketEvents["message:sent"];
      void sendMessageAction({ chatId: sent.chatId, body: sent.body }).then((result) => {
        settleSend(sent.chatId, sent.clientId, result);
      });
    },
```

5. Add the `sendMedia` method before `on:` in the returned object:

```ts
    sendMedia: async (input) => {
      const optimistic = optimisticMediaMessage({
        chatId: input.chatId,
        senderId: input.senderId,
        file: input.file,
        previewUrl: input.previewUrl,
        metadata: input.metadata,
      });
      useChatStore.getState().upsertMessage(input.chatId, optimistic);

      let result: ActionResult<Message>;
      try {
        const formData = buildMediaFormData(input.file, input.metadata);
        result = await sendMediaMessageAction(input.chatId, formData);
      } catch (error) {
        result = {
          ok: false,
          error: {
            code: "VALIDATION",
            message: error instanceof Error ? error.message : "Upload failed",
          },
        };
      }
      settleSend(input.chatId, optimistic.clientId as string, result, true);
    },
```

In `Frontend/features/chat/client/hooks.ts`:
1. Replace `import { getSocket } from "@/shared/client/socket";` with:

```ts
import { toast } from "@/shared/ui/use-toast";
```

2. Add these imports:

```ts
import type { MediaUploadMetadata } from "./media";
import { getChatSocket, type PollingTransport } from "./polling-transport";
```

3. Replace `getSocket().emit("message:sent", {` with `getChatSocket().emit("message:sent", {` inside `sendMessage`, so every chat socket access in the hook goes through the chat transport accessor.

4. Add this callback before `const loadOlder = ...`:

```ts
  const sendMediaMessage = useCallback(
    async (
      chatId: string,
      file: File,
      metadata?: MediaUploadMetadata,
      previewUrl?: string,
    ): Promise<void> => {
      const transport = getChatSocket() as Partial<PollingTransport>;
      if (typeof transport.sendMedia !== "function") {
        toast({
          title: "Upload failed",
          description: "Chat sync unavailable. Please reload and try again.",
          variant: "destructive",
        });
        return;
      }
      await transport.sendMedia({
        chatId,
        senderId: viewer?.id ?? "",
        file,
        previewUrl,
        metadata,
      });
    },
    [viewer?.id],
  );
```

5. Add `sendMediaMessage` to the returned object in `useChatActions`.

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd Frontend && npm test -- tests/chat/write-flows.test.tsx --runInBand
```

Expected: PASS, including the existing text send/edit/delete/forward tests.

- [ ] **Step 5: Commit**

```bash
git add Frontend/features/chat/client/polling-transport.ts Frontend/features/chat/client/hooks.ts Frontend/tests/chat/write-flows.test.tsx
git commit -m "feat(chat): route media sends through polling transport"
```

---

### Task 5: File and voice input wiring

**Files:**
- Modify: `Frontend/components/Chats/InputMessage/UploadingAlert.tsx`
- Modify: `Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx`
- Test: `Frontend/tests/components/InputMessage/UploadingAlert.test.tsx`
- Test: `Frontend/tests/components/InputMessage/VoiceNoteHandler.test.tsx`

**Interfaces:**
- Consumes: `useChatActions().sendMediaMessage(chatId, file, metadata?, previewUrl?)` from Task 4; `uploadedFile`, `caption`, `url`, `audioURL`, `recordingTime` from existing component state.
- Produces: user-triggered media sends with caption/file and voice note duration.

- [ ] **Step 1: Write the failing tests**

Create `Frontend/tests/components/InputMessage/UploadingAlert.test.tsx`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { UploadingAlert } from "@/components/Chats/InputMessage/UploadingAlert";
import { toast } from "@/shared/ui/use-toast";
import { useFileInfo, useFileInput, useIsMaxSizeError, useOpenAlert } from "@/store/inputMessage";

const sendMediaMessage = jest.fn();
const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));
jest.mock("@/features/chat", () => ({
  useChatActions: () => ({ sendMediaMessage }),
  useChatStore: (selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: { id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" } }),
}));
jest.mock("@/components/Chats/InputMessage/ShowUploadedFiles", () => () => <div>preview</div>);

describe("UploadingAlert", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useFileInput.setState({ uploadedFile: null, caption: "" });
    useFileInfo.setState({ url: "", fileType: "" });
    useOpenAlert.setState({ isOpenAlert: false });
    useIsMaxSizeError.setState({ isMaxSize: false });
  });

  it("sends the chosen file with caption and clears the input state", async () => {
    const file = new File(["png"], "photo.png", { type: "image/png" });
    useFileInput.setState({ uploadedFile: file, caption: "hello" });
    useFileInfo.setState({ url: "data:image/png;base64,AAA", fileType: "image" });
    useOpenAlert.setState({ isOpenAlert: true });

    render(<UploadingAlert />);
    await userEvent.click(screen.getByRole("button", { name: "SEND" }));

    await waitFor(() =>
      expect(sendMediaMessage).toHaveBeenCalledWith(
        CHAT_ID,
        file,
        { caption: "hello" },
        "data:image/png;base64,AAA",
      ),
    );
    expect(useFileInput.getState().uploadedFile).toBeNull();
    expect(useFileInput.getState().caption).toBe("");
    expect(useFileInfo.getState().url).toBe("");
    expect(toast).not.toHaveBeenCalled();
  });
});
```

Create `Frontend/tests/components/InputMessage/VoiceNoteHandler.test.tsx`:

```tsx
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import VoiceNoteHandler from "@/components/Chats/InputMessage/VoiceNoteHandler";
import { useIsRecording } from "@/store/inputMessage";

const sendMediaMessage = jest.fn();
const CHAT_ID = "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b";

jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));
jest.mock("@/features/chat", () => ({
  useChatActions: () => ({ sendMediaMessage }),
  useChatStore: (selector: (state: unknown) => unknown) =>
    selector({ selectedChatRoom: { id: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" } }),
}));

class MockMediaRecorder {
  static instances: MockMediaRecorder[] = [];
  readonly stream = { getTracks: () => [{ stop: jest.fn() }] };
  ondataavailable?: (event: { data: BlobPart[] }) => void;
  onstop?: () => void;
  readonly start = jest.fn();
  readonly stop = jest.fn(() => {
    this.ondataavailable?.({ data: [new Blob(["audio"], { type: "audio/ogg; codecs=opus" })] });
    this.onstop?.();
  });

  constructor() {
    MockMediaRecorder.instances.push(this);
  }
}

describe("VoiceNoteHandler", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    MockMediaRecorder.instances.length = 0;
    useIsRecording.setState({ isRecording: false });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => [] }) },
    });
    (global as unknown as { MediaRecorder: unknown }).MediaRecorder = MockMediaRecorder;
  });

  afterEach(() => jest.useRealTimers());

  it("sends a recording with elapsed duration and clears the preview", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(<VoiceNoteHandler />);

    await user.click(screen.getByTestId("start-recording"));
    await waitFor(() => expect(MockMediaRecorder.instances).toHaveLength(1));
    act(() => jest.advanceTimersByTime(2000));
    await user.click(screen.getByTestId("stop-recording"));
    await waitFor(() => expect(screen.getByTestId("send-voice-note")).toBeInTheDocument());
    await user.click(screen.getByTestId("send-voice-note"));

    await waitFor(() => expect(sendMediaMessage).toHaveBeenCalledTimes(1));
    const [chatId, file, metadata] = sendMediaMessage.mock.calls[0];
    expect(chatId).toBe(CHAT_ID);
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("voice-note.ogg");
    expect(metadata).toEqual({ durationMs: 2000 });
    expect(screen.getByTestId("start-recording")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
cd Frontend && npm test -- tests/components/InputMessage/UploadingAlert.test.tsx tests/components/InputMessage/VoiceNoteHandler.test.tsx --runInBand
```

Expected: FAIL because the components still show “Unavailable” and lack the new test ids.

- [ ] **Step 3: Write the minimal implementation**

In `Frontend/components/Chats/InputMessage/UploadingAlert.tsx`:
1. Change `import { useEffect } from "react";` to `import { useEffect, useState } from "react";`.
2. Add `import { useChatActions, useChatStore } from "@/features/chat";`.
3. Inside `UploadingAlert`, add after `const { settings } = useSettings();`:

```tsx
    const { sendMediaMessage } = useChatActions();
    const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
    const [isSending, setIsSending] = useState(false);
```

4. Replace `sendFile` with:

```tsx
    async function sendFile() {
        if (isSending) return;
        setIsSending(true);
        try {
            if (!selectedChatRoom || !uploadedFile) {
                toast({
                    title: "Upload failed",
                    description: "No file selected.",
                    variant: "destructive",
                });
                return;
            }
            await sendMediaMessage(
                selectedChatRoom.id,
                uploadedFile,
                { caption: caption || undefined },
                url || undefined,
            );
        } finally {
            unSetVariables();
            setIsSending(false);
        }
    }
```

5. Change the send button to:

```tsx
                    <AlertDialogAction
                        className={`bg-blue-700 hover:bg-blue-500 dark:bg-purple-700 dark:hover:bg-purple-500 ${type === "" ? "hidden" : ""}`}
                        disabled={isSending}
                        onClick={() => void sendFile()}
                    >
                        SEND
                    </AlertDialogAction>
```

In `Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx`:
1. Add imports:

```tsx
import { useChatActions, useChatStore } from "@/features/chat";
```

2. Inside `VoiceNoteHandler`, add after the existing state declarations:

```tsx
    const [recordedDurationMs, setRecordedDurationMs] = useState<number | null>(null);
    const [isSending, setIsSending] = useState(false);
    const { sendMediaMessage } = useChatActions();
    const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
```

3. In `handleStopRecording`, replace `setRecordingTime(0); setIsRecording(false);` with:

```tsx
            setRecordedDurationMs(Math.max(1, recordingTime * 1000));
            setRecordingTime(0);
            setIsRecording(false);
```

4. Replace `handleSendRecording` with:

```tsx
    const handleSendRecording = async (event: React.MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        if (isSending || !audioBlob) return;
        if (!selectedChatRoom) {
            toast({
                title: "Upload failed",
                description: "No chat selected.",
                variant: "destructive",
            });
            return;
        }
        setIsSending(true);
        try {
            const file = new File([audioBlob], "voice-note.ogg", {
                type: audioBlob.type || "audio/ogg",
            });
            await sendMediaMessage(
                selectedChatRoom.id,
                file,
                { durationMs: recordedDurationMs ?? 1 },
                audioURL ?? undefined,
            );
        } finally {
            setAudioBlob(null);
            setAudioURL(null);
            setRecordedDurationMs(null);
            setRecordingTime(0);
            setIsSending(false);
        }
    };
```

5. Add test ids to the three buttons so the component test has stable selectors:

Start button in `StartRecordingButton`:

```tsx
                    <button
                        data-testid="start-recording"
                        className="rounded-full bg-blue-700 p-3 text-white transition-colors duration-200 hover:bg-blue-800"
                        onClick={handleStartRecording}
                    >
```

Stop button in `RecordingUI`:

```tsx
                            <button
                                data-testid="stop-recording"
                                className="rounded-full bg-red-500 p-3 text-white transition-colors duration-200 hover:bg-red-600"
                                onClick={handleStopRecording}
                            >
```

Send button in `AudioPreviewUI`:

```tsx
                                <button
                                    data-testid="send-voice-note"
                                    disabled={isSending}
                                    className="rounded-full bg-blue-500 p-2 text-white transition-colors duration-200 hover:bg-blue-600"
                                    onClick={handleSendRecording}
                                >
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
cd Frontend && npm test -- tests/components/InputMessage/UploadingAlert.test.tsx tests/components/InputMessage/VoiceNoteHandler.test.tsx --runInBand
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add Frontend/components/Chats/InputMessage/UploadingAlert.tsx Frontend/components/Chats/InputMessage/VoiceNoteHandler.tsx Frontend/tests/components/InputMessage/UploadingAlert.test.tsx Frontend/tests/components/InputMessage/VoiceNoteHandler.test.tsx
git commit -m "feat(chat): wire file and voice uploads"
```

---

### Task 6: Full verification and handoff

**Files:**
- No new files. Fix any failures inline in the owning task's files.

**Interfaces:**
- Consumes: all tasks above.
- Produces: verified frontend tree ready for review.

- [ ] **Step 1: Run all gates**

```bash
cd Frontend && npm test -- --runInBand --silent
```

Expected: all suites pass.

```bash
cd Frontend && npm run lint
```

Expected: clean.

```bash
cd Frontend && npm run typecheck
```

Expected: clean.

- [ ] **Step 2: Confirm staging hygiene**

```bash
git status --short
```

Expected: only intended `Frontend/` implementation/doc paths are modified or newly committed; dirty root/backend files, untracked frontend lockfiles, and `.superpowers/` remain untouched and unstaged.

- [ ] **Step 3: Commit only inline fixes, if any**

```bash
git add Frontend/<exact-fixed-file>
git commit -m "fix(chat): address final media integration verification"
```

Expected: no commit needed when all gates pass on the first run.
