import { HttpError, UnauthorizedError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope, putToExternalUrl } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });

describe("backendFetch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
    process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:4000";
  });

  it("requires and applies a no-store policy with a bearer token", async () => {
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { id: "u1" } }),
    });

    const result = await backendFetch("/api/auth/me", { cache: "no-store", token: "access" });

    expect(result).toEqual({ id: "u1" });
    const [url, init] = (fetch as jest.Mock).mock.calls[0];
    expect(url).toBe("http://localhost:4000/api/auth/me");
    expect(init.cache).toBe("no-store");
    expect(init.headers.get("Authorization")).toBe("Bearer access");
  });

  it("applies tags and revalidate instead of cache for tagged policies", async () => {
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: 1 }),
    });

    await backendFetch("/api/chats", { cache: { revalidate: 60, tags: ["auth:me:u1"] } });
    const init = (fetch as jest.Mock).mock.calls[0][1];
    expect(init.next).toEqual({ revalidate: 60, tags: ["auth:me:u1"] });
    expect(init.cache).toBeUndefined();
  });

  it("exposes the envelope message for message-only responses", async () => {
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({ success: true, data: null, message: "If the email is registered..." }),
    });
    await expect(
      backendFetchEnvelope("/api/auth/password/forgot", {
        cache: "no-store",
        method: "POST",
        body: JSON.stringify({ email: "a@b.test" }),
      }),
    ).resolves.toEqual({ data: null, message: "If the email is registered..." });
  });

  it("returns null for 204 responses", async () => {
    (fetch as jest.Mock).mockResolvedValue({ ok: true, status: 204, json: jest.fn() });
    await expect(backendFetchEnvelope("/api/auth/logout", { cache: "no-store" })).resolves.toEqual({
      data: null,
    });
    await expect(backendFetch("/api/auth/logout", { cache: "no-store" })).resolves.toBeNull();
  });

  it("throws UnauthorizedError on 401 and HttpError on success:false", async () => {
    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "no" } }),
    });
    await expect(backendFetch("/api/auth/me", { cache: "no-store" })).rejects.toBeInstanceOf(
      UnauthorizedError,
    );

    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: false, error: { code: "VALIDATION_ERROR", message: "bad" } }),
    });
    await expect(backendFetch("/api/auth/me", { cache: "no-store" })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 200,
    });
    expect(HttpError).toBeDefined();
  });

  it("exposes pagination metadata from the envelope", async () => {
    (fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        success: true,
        data: [],
        meta: {
          requestId: "r1",
          pagination: { limit: 30, nextCursor: "018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b" },
        },
      }),
    });

    const result = await backendFetchEnvelope("/api/chats/abc/messages", { cache: "no-store" });

    expect(result.meta?.pagination?.nextCursor).toBe("018f4e5a-7c2b-7c3d-8a1b-2c3d4e5f6a7b");
  });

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
});

describe("putToExternalUrl", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  it("PUTs the buffer to the signed URL with the given headers and no cache", async () => {
    (fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200 });
    const body = new Uint8Array([1, 2, 3]).buffer;

    await putToExternalUrl("https://storage.example/upload?sig=abc", {
      headers: { "x-amz-meta-media": "m1" },
      body,
    });

    expect(fetch).toHaveBeenCalledWith("https://storage.example/upload?sig=abc", {
      headers: { "x-amz-meta-media": "m1" },
      body,
      method: "PUT",
      cache: "no-store",
    });
  });

  it("throws HttpError with the status when the signed upload fails", async () => {
    (fetch as jest.Mock).mockResolvedValue({ ok: false, status: 503, statusText: "Unavailable" });

    await expect(
      putToExternalUrl("https://storage.example/upload", { body: new ArrayBuffer(0) }),
    ).rejects.toMatchObject({
      name: "HttpError",
      code: "HTTP_ERROR",
      message: "Upload failed with status 503",
      status: 503,
    });
  });
});
