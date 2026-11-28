jest.mock("server-only", () => ({}), { virtual: true });

const mockCookies = jest.fn();
jest.mock("next/headers", () => ({ cookies: (...args: unknown[]) => mockCookies(...args) }));

const meResponse = {
  success: true,
  data: {
    id: "11111111-1111-4111-8111-111111111111",
    email: "a@b.test",
    displayName: "A",
    createdAt: "2026-01-01T00:00:00.000Z",
    sessionVersion: 1,
    mfaEnabled: false,
    mfaEnrolledAt: null,
    emailVerifiedAt: "2026-01-02T00:00:00.000Z",
    username: "alice",
    bio: null,
    phone: null,
    avatarKey: null,
  },
};

function cookieJar() {
  const jar = new Map<string, string>();
  mockCookies.mockImplementation(() => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
    delete: (name: string) => jar.delete(name),
  }));
  return jar;
}

describe("shared/server/auth", () => {
  beforeEach(() => {
    jest.resetModules();
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  it("exposes access and refresh tokens for authenticated actions", async () => {
    const jar = cookieJar();
    jar.set("access_token", "access");
    jar.set("refresh_token", "refresh-token-1234567890");
    const auth = require("@/shared/server/auth");
    expect(auth.getAccessToken()).toBe("access");
    expect(auth.getRefreshToken()).toBe("refresh-token-1234567890");
  });

  it("reads the user from /api/auth/me with the access token", async () => {
    const jar = cookieJar();
    jar.set("access_token", "access");
    (fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => meResponse });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toMatchObject({ id: meResponse.data.id });
    const init = (fetch as jest.Mock).mock.calls[0][1];
    expect(init.headers.get("Authorization")).toBe("Bearer access");
  });

  it("refreshes once on 401 and retries /me (Review Focus #1)", async () => {
    const jar = cookieJar();
    jar.set("access_token", "old");
    jar.set("refresh_token", "refresh-token-1234567890");
    (fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "expired" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            user: meResponse.data,
            tokens: {
              accessToken: "new",
              refreshToken: "refresh-token-new-123",
              tokenType: "Bearer",
              expiresIn: 900,
              refreshExpiresAt: "2026-12-01T00:00:00.000Z",
            },
          },
        }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => meResponse });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toMatchObject({ id: meResponse.data.id });

    const urls = (fetch as jest.Mock).mock.calls.map((call) => call[0]);
    expect(urls).toEqual([
      "http://localhost:4000/api/auth/me",
      "http://localhost:4000/api/auth/token/refresh",
      "http://localhost:4000/api/auth/me",
    ]);
    expect(jar.get("access_token")).toBe("new");
  });

  it("propagates an initial 500 without clearing cookies", async () => {
    const jar = cookieJar();
    jar.set("access_token", "access");
    jar.set("refresh_token", "refresh-token-1234567890");
    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({
        success: false,
        error: { code: "INTERNAL_SERVER_ERROR", message: "backend down" },
      }),
    });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      status: 500,
    });
    expect(jar.get("access_token")).toBe("access");
    expect(jar.get("refresh_token")).toBe("refresh-token-1234567890");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("propagates a retry 500 without clearing rotated cookies", async () => {
    const jar = cookieJar();
    jar.set("access_token", "old");
    jar.set("refresh_token", "refresh-token-1234567890");
    (fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "expired" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          data: {
            user: meResponse.data,
            tokens: {
              accessToken: "new",
              refreshToken: "refresh-token-new-123",
              tokenType: "Bearer",
              expiresIn: 900,
              refreshExpiresAt: "2026-12-01T00:00:00.000Z",
            },
          },
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({
          success: false,
          error: { code: "INTERNAL_SERVER_ERROR", message: "backend down" },
        }),
      });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      status: 500,
    });
    expect(jar.get("access_token")).toBe("new");
    expect(jar.get("refresh_token")).toBe("refresh-token-new-123");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("clears cookies when refresh fails (Review Focus #1)", async () => {
    const jar = cookieJar();
    jar.set("access_token", "expired");
    jar.set("refresh_token", "refresh-token-1234567890");
    (fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "expired" } }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "revoked" } }),
      });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toBeNull();
    expect(jar.has("access_token")).toBe(false);
    expect(jar.has("refresh_token")).toBe(false);
  });

  it("clears the stale access token when the refresh cookie is missing", async () => {
    const jar = cookieJar();
    jar.set("access_token", "expired");
    (fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ success: false, error: { code: "UNAUTHORIZED", message: "expired" } }),
    });

    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toBeNull();
    expect(jar.has("access_token")).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("returns null and clears cookies when no session exists", async () => {
    cookieJar();
    const { getSession } = require("@/shared/server/auth");
    await expect(getSession()).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
