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
