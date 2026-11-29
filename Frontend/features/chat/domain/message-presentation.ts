import type { Message } from "./chat";
import type { MessageType } from "./message";

export type ChatSearchStatus = "idle" | "loading" | "ready" | "error";

type PresentationalMessage = Pick<Message, "body" | "createdAt" | "media">;

export function presentationalFields(message: PresentationalMessage): MessageType {
  const base: MessageType = {
    text: message.body ?? "",
    createdAt: message.createdAt,
    type: "message",
  };
  const media = message.media;
  if (!media) return base;

  const name = media.caption ?? "file";
  const size = `${media.sizeBytes} bytes`;
  if (media.kind === "image" || media.kind === "sticker" || media.kind === "gif") {
    return { ...base, imageUrl: [media.downloadUrl], name, size };
  }
  if (media.kind === "video") return { ...base, videoUrl: [media.downloadUrl], name, size };
  if (media.kind === "voice_note") return { ...base, audioUrl: media.downloadUrl, name, size };
  return { ...base, documentUrl: media.downloadUrl, name, size };
}
