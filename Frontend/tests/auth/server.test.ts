import { invalidateAuth } from "@/features/auth/server/cache";
import {
  exchangeOAuthCode,
  forgotPassword,
  loginWithPassword,
  logoutUser,
  registerUser,
  resendVerificationEmail,
  verifyPasswordOtp,
} from "@/features/auth/server/gateway";
import { getViewer } from "@/features/auth/server/queries";
import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });

jest.mock("@/shared/server/http", () => ({
  backendFetch: jest.fn(),
  backendFetchEnvelope: jest.fn(),
}));
jest.mock("next/cache", () => ({ revalidateTag: jest.fn() }));
jest.mock("@/shared/server/auth", () => ({
  requireSession: jest.fn(async () => ({
    id: "11111111-1111-4111-8111-111111111111",
    email: "a@b.test",
    displayName: "A",
    emailVerifiedAt: null,
    username: "alice",
    bio: null,
    phone: null,
    avatarKey: null,
  })),
}));

const userDto = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "a@b.test",
  displayName: "A",
  createdAt: "2026-01-01T00:00:00.000Z",
  sessionVersion: 1,
  mfaEnabled: false,
  mfaEnrolledAt: null,
  emailVerifiedAt: null,
  username: "alice",
  bio: null,
  phone: null,
  avatarKey: null,
};

const tokens = {
  accessToken: "access",
  refreshToken: "refresh-token-1234567890",
  tokenType: "Bearer" as const,
  expiresIn: 900,
  refreshExpiresAt: "2026-12-01T00:00:00.000Z",
};

describe("auth gateway", () => {
  beforeEach(() => jest.clearAllMocks());

  it("parses and maps a login response with an explicit no-store policy", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ user: userDto, tokens });

    const result = await loginWithPassword({ email: "a@b.test", password: "Valid@123456" });

    expect("tokens" in result && result.tokens.accessToken).toBe("access");
    expect("user" in result && result.user.id).toBe(userDto.id);
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/login", {
      cache: "no-store",
      method: "POST",
      body: JSON.stringify({ email: "a@b.test", password: "Valid@123456" }),
    });
  });

  it("registers then patches username and phone with the returned token", async () => {
    (backendFetch as jest.Mock)
      .mockResolvedValueOnce({ user: userDto, tokens })
      .mockResolvedValueOnce(userDto);

    const result = await registerUser({
      name: "Alice",
      username: "alice01",
      email: "a@b.test",
      phoneNumber: "+201090423433",
      password: "Valid@123456",
      repeatPassword: "Valid@123456",
    });

    expect("tokens" in result && result.tokens.accessToken).toBe("access");
    const calls = (backendFetch as jest.Mock).mock.calls;
    expect(calls[0][0]).toBe("/api/auth/register");
    expect(calls[0][1].body).not.toContain("username");
    expect(calls[1][0]).toBe("/api/auth/me");
    expect(calls[1][1].method).toBe("PATCH");
    expect(calls[1][1].token).toBe("access");
  });

  it("maps an MFA challenge without tokens", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({
      mfaRequired: true,
      challengeToken: "challenge-token-1234567890",
      expiresAt: "2026-01-01T00:30:00.000Z",
    });

    const result = await loginWithPassword({ email: "a@b.test", password: "Valid@123456" });
    expect("mfaRequired" in result && result.mfaRequired).toBe(true);
  });

  it("maps an OAuth MFA challenge without tokens (Review Focus #2)", async () => {
    const challenge = {
      mfaRequired: true,
      challengeToken: "challenge-token-1234567890",
      expiresAt: "2026-01-01T00:30:00.000Z",
    };
    (backendFetch as jest.Mock).mockResolvedValue(challenge);

    const result = await exchangeOAuthCode("oauth-code-1234567890");

    expect(result).toEqual(challenge);
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/token/grant", {
      cache: "no-store",
      method: "POST",
      body: JSON.stringify({ code: "oauth-code-1234567890" }),
    });
  });

  it("rejects a malformed OAuth MFA challenge with ContractError", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({
      mfaRequired: true,
      challengeToken: "short",
      expiresAt: "2026-01-01T00:30:00.000Z",
    });
    await expect(exchangeOAuthCode("oauth-code-1234567890")).rejects.toBeInstanceOf(ContractError);
  });

  it("throws ContractError for malformed responses", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ user: { id: 1 }, tokens });
    await expect(
      loginWithPassword({ email: "a@b.test", password: "Valid@123456" }),
    ).rejects.toBeInstanceOf(ContractError);
  });

  it("invalidates the current-user tag with the user id", async () => {
    const { revalidateTag } = require("next/cache");
    invalidateAuth(userDto.id);
    expect(revalidateTag).toHaveBeenCalledWith("auth:me:" + userDto.id);
  });

  it("maps the session user to a domain user", async () => {
    const { requireSession } = require("@/shared/server/auth");
    (requireSession as jest.Mock).mockResolvedValue({
      ...userDto,
      emailVerifiedAt: null,
      username: null,
      bio: null,
      phone: null,
      avatarKey: null,
    });
    await expect(getViewer()).resolves.toMatchObject({ id: userDto.id });
  });

  it("preserves the backend message for password reset requests", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({
      data: null,
      message: "If the email is registered, a reset code has been sent.",
    });
    await expect(forgotPassword("a@b.test")).resolves.toBe(
      "If the email is registered, a reset code has been sent.",
    );
  });

  it("exchanges a reset OTP for a domain-shaped token with an explicit no-store policy", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({
      resetToken: "reset-token-1234567890",
      expiresAt: "2026-12-01T00:30:00.000Z",
      extra: "ignored",
    });

    await expect(verifyPasswordOtp("a@b.test", "123456")).resolves.toEqual({
      resetToken: "reset-token-1234567890",
      expiresAt: "2026-12-01T00:30:00.000Z",
    });
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/password/verify-otp", {
      cache: "no-store",
      method: "POST",
      body: JSON.stringify({ email: "a@b.test", otp: "123456" }),
    });
  });

  it("rejects a malformed verified reset token with ContractError", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({
      resetToken: "short",
      expiresAt: "2026-12-01T00:30:00.000Z",
    });
    await expect(verifyPasswordOtp("a@b.test", "123456")).rejects.toBeInstanceOf(ContractError);
  });

  it("preserves the backend message for verification resend requests", async () => {
    (backendFetchEnvelope as jest.Mock).mockResolvedValue({
      data: null,
      message: "A new verification code has been sent.",
    });

    await expect(resendVerificationEmail("access")).resolves.toBe(
      "A new verification code has been sent.",
    );
    expect(backendFetchEnvelope).toHaveBeenCalledWith("/api/auth/email/resend", {
      cache: "no-store",
      method: "POST",
      token: "access",
    });
  });

  it("sends the refresh token when logging out", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(null);
    await logoutUser("access", "refresh-token-1234567890");
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/logout", {
      cache: "no-store",
      method: "POST",
      token: "access",
      body: JSON.stringify({ refreshToken: "refresh-token-1234567890" }),
    });
  });
});
