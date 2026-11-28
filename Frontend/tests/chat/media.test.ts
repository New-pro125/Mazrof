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
