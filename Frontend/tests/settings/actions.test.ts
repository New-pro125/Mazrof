import {
  clearAvatarAction,
  setAvatarAction,
  uploadAvatarAction,
} from "@/features/settings/actions/avatar";
import { blockUserAction, unblockUserAction } from "@/features/settings/actions/blocks";
import {
  requestEmailChangeAction,
  verifyEmailChangeAction,
} from "@/features/settings/actions/email-change";
import { updatePrivacyAction } from "@/features/settings/actions/privacy";
import { updateProfileAction } from "@/features/settings/actions/profile";
import { revokeSessionAction } from "@/features/settings/actions/sessions";
import { updateStorageAction } from "@/features/settings/actions/storage";
import {
  blockUserCommand,
  clearAvatarCommand,
  requestEmailChangeCommand,
  revokeSessionCommand,
  setAvatarCommand,
  unblockUserCommand,
  updatePrivacyCommand,
  updateProfileCommand,
  updateStorageCommand,
  verifyEmailChangeCommand,
} from "@/features/settings/server/commands";
import { HttpError } from "@/shared/lib/errors";
import { getAccessToken, requireSession } from "@/shared/server/auth";
import { backendFetch, backendFetchEnvelope, putToExternalUrl } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("@/features/settings/server/commands", () => ({
  updateProfileCommand: jest.fn(),
  updatePrivacyCommand: jest.fn(),
  blockUserCommand: jest.fn(),
  unblockUserCommand: jest.fn(),
  revokeSessionCommand: jest.fn(),
  setAvatarCommand: jest.fn(),
  clearAvatarCommand: jest.fn(),
  requestEmailChangeCommand: jest.fn(),
  updateStorageCommand: jest.fn(),
  verifyEmailChangeCommand: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn().mockResolvedValue({ id: "u1" }),
  getAccessToken: jest.fn().mockReturnValue("access-token"),
}));
jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
  putToExternalUrl: jest.fn(),
}));

const id = "a3f4f3f2-9c3d-4b0f-9b0e-1e6a9f4a7d11";
const ctx = { userId: "u1", accessToken: "access-token" };
const uploadTicket = {
  mediaId: id,
  uploadUrl: "https://storage.example/upload?sig=abc",
  headers: { "x-amz-meta-media": id },
};
const imageFile = (type = "image/png") =>
  ({
    type,
    size: 5,
    arrayBuffer: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer),
  }) as unknown as File;

const viewer = {
  id,
  email: "user@example.com",
  displayName: "Updated",
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
  avatarUrl: null,
  avatarUrlExpiresAt: null,
  pendingEmail: null,
  emailVerifiedAt: null,
};

describe("settings actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAccessToken as jest.Mock).mockReturnValue("access-token");
    (updateProfileCommand as jest.Mock).mockResolvedValue(viewer);
    (updatePrivacyCommand as jest.Mock).mockResolvedValue({ readReceiptsEnabled: false });
    (blockUserCommand as jest.Mock).mockResolvedValue(undefined);
    (unblockUserCommand as jest.Mock).mockResolvedValue(undefined);
    (revokeSessionCommand as jest.Mock).mockResolvedValue(undefined);
    (setAvatarCommand as jest.Mock).mockResolvedValue(viewer);
    (clearAvatarCommand as jest.Mock).mockResolvedValue(viewer);
    (requestEmailChangeCommand as jest.Mock).mockResolvedValue("Code sent");
    (updateStorageCommand as jest.Mock).mockResolvedValue({ autoDownloadSizeLimit: 120 });
    (verifyEmailChangeCommand as jest.Mock).mockResolvedValue(undefined);
    (backendFetch as jest.Mock).mockResolvedValue(uploadTicket);
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({ data: null });
    (putToExternalUrl as jest.Mock).mockResolvedValue(undefined);
  });

  it("rejects invalid profile fields before calling the command", async () => {
    const result = await updateProfileAction({ displayName: "" });
    expect(result.ok).toBe(false);
    expect(updateProfileCommand).not.toHaveBeenCalled();
  });

  it("returns the updated viewer on success", async () => {
    (updateProfileCommand as jest.Mock).mockResolvedValue(viewer);

    const result = await updateProfileAction({ displayName: "Updated" });

    expect(result).toEqual({ ok: true, data: viewer });
    expect(updateProfileCommand).toHaveBeenCalledWith(ctx, { displayName: "Updated" });
  });

  it("validates every action input before reaching a command", async () => {
    expect((await updatePrivacyAction({})).ok).toBe(false);
    expect((await blockUserAction("bad")).ok).toBe(false);
    expect((await unblockUserAction("bad")).ok).toBe(false);
    expect((await revokeSessionAction("bad")).ok).toBe(false);
    expect((await setAvatarAction("bad")).ok).toBe(false);
    expect((await requestEmailChangeAction({ email: "bad" })).ok).toBe(false);
    expect((await verifyEmailChangeAction({ code: "123" })).ok).toBe(false);
    expect((await updateStorageAction({ autoDownloadSizeLimit: 0 })).ok).toBe(false);

    expect(updatePrivacyCommand).not.toHaveBeenCalled();
    expect(blockUserCommand).not.toHaveBeenCalled();
    expect(unblockUserCommand).not.toHaveBeenCalled();
    expect(revokeSessionCommand).not.toHaveBeenCalled();
    expect(setAvatarCommand).not.toHaveBeenCalled();
    expect(requestEmailChangeCommand).not.toHaveBeenCalled();
    expect(verifyEmailChangeCommand).not.toHaveBeenCalled();
    expect(updateStorageCommand).not.toHaveBeenCalled();
  });

  it("passes the session context and parsed input to each command", async () => {
    expect(await updatePrivacyAction({ readReceiptsEnabled: false })).toEqual({
      ok: true,
      data: { readReceiptsEnabled: false },
    });
    expect(updatePrivacyCommand).toHaveBeenCalledWith(ctx, { readReceiptsEnabled: false });

    await blockUserAction(id);
    expect(blockUserCommand).toHaveBeenCalledWith(ctx, id);
    await unblockUserAction(id);
    expect(unblockUserCommand).toHaveBeenCalledWith(ctx, id);
    await revokeSessionAction(id);
    expect(revokeSessionCommand).toHaveBeenCalledWith(ctx, id);
    await setAvatarAction(id);
    expect(setAvatarCommand).toHaveBeenCalledWith(ctx, id);
    await clearAvatarAction();
    expect(clearAvatarCommand).toHaveBeenCalledWith(ctx);
    await requestEmailChangeAction({ email: " NEW@Example.com " });
    expect(requestEmailChangeCommand).toHaveBeenCalledWith(ctx, "new@example.com");
    await verifyEmailChangeAction({ code: "123456" });
    expect(verifyEmailChangeCommand).toHaveBeenCalledWith(ctx, "123456");
    await updateStorageAction({ autoDownloadSizeLimit: 120 });
    expect(updateStorageCommand).toHaveBeenCalledWith(ctx, { autoDownloadSizeLimit: 120 });
  });

  it("returns UNAUTHORIZED without calling a command when the token is missing", async () => {
    (getAccessToken as jest.Mock).mockReturnValueOnce(null);

    const result = await updateProfileAction({ displayName: "Updated" });

    expect(result).toEqual({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Login again" },
    });
    expect(updateProfileCommand).not.toHaveBeenCalled();
  });

  it("maps command failures to a typed ActionResult", async () => {
    (updateProfileCommand as jest.Mock).mockRejectedValueOnce(
      new HttpError("CONFLICT", "Username is already taken", 409),
    );

    const result = await updateProfileAction({ username: "user_1" });

    expect(result).toEqual({
      ok: false,
      error: { code: "CONFLICT", message: "Username is already taken" },
    });
    expect(requireSession).toHaveBeenCalled();
  });

  it("uploads an image to the signed URL, finalizes it, and returns the viewer", async () => {
    const file = imageFile();
    const body = await file.arrayBuffer();

    const result = await uploadAvatarAction(file);

    expect(backendFetch).toHaveBeenCalledWith("/api/media/uploads", {
      cache: "no-store",
      token: "access-token",
      method: "POST",
      body: JSON.stringify({ contentType: "image/png", sizeBytes: 5 }),
    });
    expect(putToExternalUrl).toHaveBeenCalledWith(uploadTicket.uploadUrl, {
      headers: { ...uploadTicket.headers, "Content-Type": "image/png" },
      body,
    });
    expect(backendFetchEnvelope).toHaveBeenCalledWith(
      `/api/media/${id}/finalize`,
      expect.objectContaining({ cache: "no-store", token: "access-token", method: "POST" }),
    );
    expect(setAvatarCommand).toHaveBeenCalledWith(ctx, id);
    expect(result).toEqual({ ok: true, data: viewer });
  });

  it("rejects a non-image upload before requesting an upload ticket", async () => {
    const result = await uploadAvatarAction(imageFile("text/plain"));

    expect(result).toEqual({
      ok: false,
      error: { code: "VALIDATION", message: "Avatar must be an image." },
    });
    expect(backendFetch).not.toHaveBeenCalled();
    expect(putToExternalUrl).not.toHaveBeenCalled();
  });

  it("maps a failed presigned upload to a typed action error without setting the avatar", async () => {
    (putToExternalUrl as jest.Mock).mockRejectedValueOnce(
      new HttpError("HTTP_ERROR", "Upload failed with status 503", 503),
    );

    const result = await uploadAvatarAction(imageFile());

    expect(result).toEqual({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Upload failed with status 503" },
    });
    expect(backendFetchEnvelope).not.toHaveBeenCalled();
    expect(setAvatarCommand).not.toHaveBeenCalled();
  });
});
