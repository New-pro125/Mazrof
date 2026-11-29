import { revalidateTag } from "next/cache";

import { settingsCache } from "@/features/settings/server/cache";
import {
  blockUserCommand,
  requestEmailChangeCommand,
  setAvatarCommand,
  unblockUserCommand,
  updateProfileCommand,
  verifyEmailChangeCommand,
} from "@/features/settings/server/commands";
import { fetchMe } from "@/features/settings/server/gateway";
import { getSettingsSnapshot } from "@/features/settings/server/queries";
import { ContractError, UnauthorizedError } from "@/shared/lib/errors";
import { clearSessionCookies, getAccessToken, requireSession } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn().mockResolvedValue({ id: "u1" }),
  getAccessToken: jest.fn().mockReturnValue("access-token"),
  clearSessionCookies: jest.fn(),
}));
jest.mock("next/cache", () => ({ revalidateTag: jest.fn() }));

const me = {
  id: "a3f4f3f2-9c3d-4b0f-9b0e-1e6a9f4a7d11",
  email: "user@example.com",
  displayName: "User",
  createdAt: "2026-01-01T00:00:00.000Z",
  sessionVersion: 1,
  mfaEnabled: false,
  mfaEnrolledAt: null,
  emailVerifiedAt: null,
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
  avatarUrl: null,
  avatarUrlExpiresAt: null,
  pendingEmail: null,
};

const privacy = {
  profilePhotoVisibility: "everyone",
  lastSeenVisibility: "everyone",
  storiesVisibility: "everyone",
  readReceiptsEnabled: true,
};

const storage = { autoDownloadSizeLimit: 50, maxLimitFileSize: 50 };

function backendByPath(path: string): unknown {
  if (path === "/api/auth/me") return me;
  if (path === "/api/auth/me/privacy") return privacy;
  if (path === "/api/auth/me/storage-preferences") return storage;
  return [];
}

const ctx = { userId: "u1", accessToken: "access-token" };

describe("settings queries", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAccessToken as jest.Mock).mockReturnValue("access-token");
    (backendFetch as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(backendByPath(path)),
    );
  });

  it("loads all snapshot data with no-store", async () => {
    const snapshot = await getSettingsSnapshot();
    expect(snapshot.viewer.displayName).toBe("User");
    expect(backendFetch).toHaveBeenCalledWith(
      "/api/auth/me",
      expect.objectContaining({ cache: "no-store", token: "access-token" }),
    );
  });

  it("reads all five resources with an explicit no-store policy and the current token", async () => {
    const snapshot = await getSettingsSnapshot();

    expect(requireSession).toHaveBeenCalledTimes(1);
    expect((backendFetch as jest.Mock).mock.calls).toEqual([
      ["/api/auth/me", { cache: "no-store", token: "access-token" }],
      ["/api/auth/me/privacy", { cache: "no-store", token: "access-token" }],
      ["/api/auth/me/blocks", { cache: "no-store", token: "access-token" }],
      ["/api/auth/sessions", { cache: "no-store", token: "access-token" }],
      ["/api/auth/me/storage-preferences", { cache: "no-store", token: "access-token" }],
    ]);
    expect(snapshot.storage).toEqual(storage);
    expect(snapshot.blockedUsers).toEqual([]);
    expect(snapshot.sessions).toEqual([]);
  });

  it("throws a ContractError for a malformed response", async () => {
    (backendFetch as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(path === "/api/auth/me" ? { ...me, id: "bad" } : backendByPath(path)),
    );
    await expect(getSettingsSnapshot()).rejects.toBeInstanceOf(ContractError);
  });

  it("rejects a missing access token", async () => {
    (getAccessToken as jest.Mock).mockReturnValueOnce(null);
    await expect(getSettingsSnapshot()).rejects.toBeInstanceOf(UnauthorizedError);
  });
});

describe("settings gateway", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (backendFetch as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(backendByPath(path)),
    );
  });

  it("wraps DTO parse failures in a ContractError", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ ...me, email: "not-an-email" });
    await expect(fetchMe("access-token")).rejects.toBeInstanceOf(ContractError);
  });

  it("uses the user-scoped tag for invalidation", () => {
    settingsCache.invalidate("u1");
    expect(revalidateTag).toHaveBeenCalledWith("settings:u1");
  });
});

describe("settings commands", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (backendFetch as jest.Mock).mockImplementation((path: string) =>
      Promise.resolve(backendByPath(path)),
    );
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({
      data: null,
      message: "Verification code sent to the new email address.",
    });
  });

  it("maps a profile update to the viewer shape and invalidates the tag", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ ...me, displayName: "Updated" });

    const result = await updateProfileCommand(ctx, { displayName: "Updated" });

    expect(result).toMatchObject({ id: me.id, displayName: "Updated" });
    expect(result).not.toHaveProperty("sessionVersion");
    expect(backendFetch).toHaveBeenCalledWith(
      "/api/auth/me",
      expect.objectContaining({
        cache: "no-store",
        method: "PATCH",
        token: "access-token",
        body: JSON.stringify({ displayName: "Updated" }),
      }),
    );
    expect(revalidateTag).toHaveBeenCalledWith("settings:u1");
  });

  it("maps an avatar response to the viewer shape", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(me);

    const result = await setAvatarCommand(ctx, me.id);

    expect(result).toMatchObject({ id: me.id, displayName: "User" });
    expect(result).not.toHaveProperty("sessionVersion");
    expect(backendFetch).toHaveBeenCalledWith(
      "/api/auth/me/avatar",
      expect.objectContaining({
        cache: "no-store",
        method: "POST",
        token: "access-token",
        body: JSON.stringify({ mediaId: me.id }),
      }),
    );
  });

  it("clears session cookies after email verification and invalidates the tag", async () => {
    await verifyEmailChangeCommand(ctx, "123456");

    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/auth/me/email-change/verify", {
      cache: "no-store",
      method: "POST",
      token: "access-token",
      body: JSON.stringify({ code: "123456" }),
    });
    expect(clearSessionCookies).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith("settings:u1");
  });

  it("returns the backend message for an email-change request", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });
    await expect(requestEmailChangeCommand(ctx, "new@example.com")).resolves.toBe(
      "Verification code sent to the new email address.",
    );
    expect(revalidateTag).toHaveBeenCalledWith("settings:u1");
  });

  it("invalidates the tag after block and unblock", async () => {
    await blockUserCommand(ctx, me.id);
    await unblockUserCommand(ctx, me.id);

    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/auth/me/blocks", {
      cache: "no-store",
      method: "POST",
      token: "access-token",
      body: JSON.stringify({ userId: me.id }),
    });
    expect(backendFetchEnvelope).toHaveBeenCalledWith(`/api/auth/me/blocks/${me.id}`, {
      cache: "no-store",
      method: "DELETE",
      token: "access-token",
    });
    expect(revalidateTag).toHaveBeenCalledTimes(2);
  });
});
