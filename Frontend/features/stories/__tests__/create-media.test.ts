import { HttpError } from "@/shared/lib/errors";
import { getAccessToken, requireSession } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope, putToExternalUrl } from "@/shared/server/http";

import { createMediaStoryAction } from "../actions/create";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn(),
  getAccessToken: jest.fn(),
}));
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
  putToExternalUrl: jest.fn(),
}));

const token = "access-token";
const uploadTicket = {
  mediaId: "media-1",
  objectKey: "stories/u1/media-1.png",
  uploadUrl: "https://storage.test/upload?sig=abc",
  headers: { "x-amz-signature": "sig" },
};
const story = {
  id: "story-1",
  userId: "u1",
  caption: "Hello",
  mediaKey: uploadTicket.objectKey,
  expiresAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-11-30T00:00:00.000Z",
};

let clientIdCounter = 0;
const nextClientId = () => `create-media-${++clientIdCounter}`;

function mediaFile(type = "image/png", size = 5): File {
  return {
    type,
    size,
    arrayBuffer: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3, 4, 5]).buffer),
  } as unknown as File;
}

describe("createMediaStoryAction", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (requireSession as jest.Mock).mockResolvedValue({ id: "u1" });
    (getAccessToken as jest.Mock).mockReturnValue(token);
    (backendFetch as jest.Mock).mockImplementation(async (path: string) => {
      if (path === "/api/media/uploads") return uploadTicket;
      if (path === "/api/stories") return story;
      throw new Error(`Unexpected backend path: ${path}`);
    });
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });
    (putToExternalUrl as jest.Mock).mockResolvedValue(undefined);
  });

  it("uploads an image, finalizes it, and creates a story with the returned object key", async () => {
    const file = mediaFile();
    const bytes = await file.arrayBuffer();

    const result = await createMediaStoryAction({
      file,
      caption: "Hello",
      clientId: nextClientId(),
    });

    expect(result).toEqual({ ok: true, data: story });
    expect(backendFetch).toHaveBeenNthCalledWith(1, "/api/media/uploads", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify({ contentType: "image/png", sizeBytes: 5 }),
    });
    expect(putToExternalUrl).toHaveBeenCalledWith(uploadTicket.uploadUrl, {
      headers: { ...uploadTicket.headers, "Content-Type": "image/png" },
      body: bytes,
    });
    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/media/media-1/finalize", {
      cache: "no-store",
      token,
      method: "POST",
    });
    expect(backendFetch).toHaveBeenNthCalledWith(2, "/api/stories", {
      cache: "no-store",
      token,
      method: "POST",
      body: JSON.stringify({ caption: "Hello", mediaKey: uploadTicket.objectKey }),
    });
  });

  it("accepts video media with a codec parameter in the file type", async () => {
    const file = mediaFile("video/webm; codecs=vp9");

    const result = await createMediaStoryAction({ file, clientId: nextClientId() });

    expect(result).toEqual({ ok: true, data: story });
    expect(backendFetch).toHaveBeenNthCalledWith(
      1,
      "/api/media/uploads",
      expect.objectContaining({
        body: JSON.stringify({ contentType: "video/webm", sizeBytes: 5 }),
      }),
    );
    expect(putToExternalUrl).toHaveBeenCalledWith(
      uploadTicket.uploadUrl,
      expect.objectContaining({
        headers: { ...uploadTicket.headers, "Content-Type": "video/webm" },
      }),
    );
  });

  it("omits a blank caption from the create story request", async () => {
    await createMediaStoryAction({ file: mediaFile(), caption: "   ", clientId: nextClientId() });

    expect(backendFetch).toHaveBeenNthCalledWith(
      2,
      "/api/stories",
      expect.objectContaining({ body: JSON.stringify({ mediaKey: uploadTicket.objectKey }) }),
    );
  });

  it("rejects an unsupported file type before requesting an upload ticket", async () => {
    const result = await createMediaStoryAction({
      file: mediaFile("application/pdf"),
      clientId: nextClientId(),
    });

    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("VALIDATION");
      expect(result.error.message).toMatch(/image|video/i);
    }
    expect(requireSession).not.toHaveBeenCalled();
    expect(backendFetch).not.toHaveBeenCalled();
    expect(putToExternalUrl).not.toHaveBeenCalled();
  });

  it("rejects an oversized file before requesting an upload ticket", async () => {
    const file = mediaFile();
    Object.defineProperty(file, "size", { value: 50 * 1024 * 1024 + 1 });

    const result = await createMediaStoryAction({ file, clientId: nextClientId() });

    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("VALIDATION");
      expect(result.error.message).toMatch(/size|large/i);
    }
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it("rejects an empty file before requesting an upload ticket", async () => {
    const result = await createMediaStoryAction({
      file: mediaFile("image/png", 0),
      clientId: nextClientId(),
    });

    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.code).toBe("VALIDATION");
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it("returns UNAUTHORIZED without uploading when the access token is missing", async () => {
    (getAccessToken as jest.Mock).mockReturnValue(null);

    const result = await createMediaStoryAction({ file: mediaFile(), clientId: nextClientId() });

    expect(result).toEqual({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Login again" },
    });
    expect(backendFetch).not.toHaveBeenCalled();
  });

  it("maps a failed PUT to a typed action error without finalizing or creating a story", async () => {
    (putToExternalUrl as jest.Mock).mockRejectedValueOnce(
      new HttpError("HTTP_ERROR", "Upload failed with status 503", 503),
    );

    const result = await createMediaStoryAction({ file: mediaFile(), clientId: nextClientId() });

    expect(result).toEqual({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Upload failed with status 503" },
    });
    expect(backendFetchEnvelope).not.toHaveBeenCalled();
    expect(backendFetch).toHaveBeenCalledTimes(1);
  });

  it("maps a failed finalize to a typed action error without creating a story", async () => {
    (backendFetchEnvelope as jest.Mock).mockRejectedValueOnce(
      new HttpError("CONFLICT", "Media is not ready", 409),
    );

    const result = await createMediaStoryAction({ file: mediaFile(), clientId: nextClientId() });

    expect(result).toEqual({
      ok: false,
      error: { code: "CONFLICT", message: "Media is not ready" },
    });
    expect(backendFetch).toHaveBeenCalledTimes(1);
  });

  it("reuses the completed result when the same client id is submitted twice", async () => {
    const clientId = nextClientId();
    const first = await createMediaStoryAction({ file: mediaFile(), clientId });
    const second = await createMediaStoryAction({ file: mediaFile(), clientId });

    expect(first).toEqual({ ok: true, data: story });
    expect(second).toEqual(first);
    expect(backendFetch).toHaveBeenCalledTimes(2);
    expect(putToExternalUrl).toHaveBeenCalledTimes(1);
  });

  it("shares one in-flight upload between concurrent submissions with the same client id", async () => {
    let putStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      putStarted = resolve;
    });
    let releaseUpload!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
    (putToExternalUrl as jest.Mock).mockImplementationOnce(async () => {
      putStarted();
      await gate;
    });
    const clientId = nextClientId();

    const first = createMediaStoryAction({ file: mediaFile(), clientId });
    await started;
    const second = createMediaStoryAction({ file: mediaFile(), clientId });
    releaseUpload();

    await expect(Promise.all([first, second])).resolves.toEqual([
      { ok: true, data: story },
      { ok: true, data: story },
    ]);
    expect(backendFetch).toHaveBeenCalledTimes(2);
    expect(putToExternalUrl).toHaveBeenCalledTimes(1);
  });

  it("does not reuse a cached story for a different user with the same client id", async () => {
    const clientId = nextClientId();
    (requireSession as jest.Mock).mockResolvedValueOnce({ id: "u1" });
    (getAccessToken as jest.Mock).mockReturnValueOnce("token-u1");
    await createMediaStoryAction({ file: mediaFile(), clientId });

    const secondStory = { ...story, id: "story-2", userId: "u2" };
    const secondTicket = { ...uploadTicket, objectKey: "stories/u2/media-2.png" };
    (requireSession as jest.Mock).mockResolvedValueOnce({ id: "u2" });
    (getAccessToken as jest.Mock).mockReturnValueOnce("token-u2");
    (backendFetch as jest.Mock).mockImplementation(async (path: string) => {
      if (path === "/api/media/uploads") return secondTicket;
      if (path === "/api/stories") return secondStory;
      throw new Error(`Unexpected backend path: ${path}`);
    });

    const second = await createMediaStoryAction({ file: mediaFile(), clientId });

    expect(second).toEqual({ ok: true, data: secondStory });
    expect(backendFetch).toHaveBeenCalledTimes(4);
    expect(backendFetch).toHaveBeenNthCalledWith(
      3,
      "/api/media/uploads",
      expect.objectContaining({ token: "token-u2" }),
    );
    expect(backendFetch).toHaveBeenNthCalledWith(
      4,
      "/api/stories",
      expect.objectContaining({ token: "token-u2" }),
    );
  });

  it("rechecks authentication before returning a cached submission", async () => {
    const clientId = nextClientId();
    await createMediaStoryAction({ file: mediaFile(), clientId });
    (getAccessToken as jest.Mock).mockReturnValue(null);

    const result = await createMediaStoryAction({ file: mediaFile(), clientId });

    expect(result).toEqual({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Login again" },
    });
  });

  it("allows a retry with the same client id after a failed upload", async () => {
    const clientId = nextClientId();
    (putToExternalUrl as jest.Mock).mockRejectedValueOnce(
      new HttpError("HTTP_ERROR", "Upload failed with status 503", 503),
    );

    const failed = await createMediaStoryAction({ file: mediaFile(), clientId });
    expect(failed.ok).toBe(false);
    const retried = await createMediaStoryAction({ file: mediaFile(), clientId });

    expect(retried).toEqual({ ok: true, data: story });
    expect(backendFetch).toHaveBeenCalledTimes(3);
    expect(putToExternalUrl).toHaveBeenCalledTimes(2);
  });

  it("reuses a completed result only within the dedupe TTL", async () => {
    const now = jest.spyOn(Date, "now");
    const startedAt = Date.parse("2026-12-02T00:00:00.000Z");
    now.mockReturnValue(startedAt);
    const clientId = nextClientId();

    const first = await createMediaStoryAction({ file: mediaFile(), clientId });
    now.mockReturnValue(startedAt + 6 * 60 * 1000);
    const second = await createMediaStoryAction({ file: mediaFile(), clientId });

    expect(second).toEqual(first);
    expect(backendFetch).toHaveBeenCalledTimes(4);
    expect(putToExternalUrl).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  it("keeps an in-flight submission when the guard's result cache fills up", async () => {
    let putStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      putStarted = resolve;
    });
    let releaseUpload!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseUpload = resolve;
    });
    (putToExternalUrl as jest.Mock).mockImplementationOnce(async () => {
      putStarted();
      await gate;
    });
    const clientId = nextClientId();

    const first = createMediaStoryAction({ file: mediaFile(), clientId });
    await started;
    for (let index = 0; index < 200; index += 1) {
      await createMediaStoryAction({ file: mediaFile(), clientId: `guard-fill-${index}` });
    }
    const second = createMediaStoryAction({ file: mediaFile(), clientId });
    releaseUpload();

    await expect(Promise.all([first, second])).resolves.toEqual([
      { ok: true, data: story },
      { ok: true, data: story },
    ]);
    expect(putToExternalUrl).toHaveBeenCalledTimes(201);
  });
});
