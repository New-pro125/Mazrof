import { loginAction } from "@/features/auth/actions/login";
import { exchangeOAuthCodeAction } from "@/features/auth/actions/oauth";
import {
  forgotPasswordAction,
  resetPasswordAction,
  verifyPasswordOtpAction,
} from "@/features/auth/actions/password";
import { registerAction } from "@/features/auth/actions/register";
import { getViewerAction, logoutAction } from "@/features/auth/actions/session";
import {
  resendVerificationAction,
  verifyEmailAction,
  verifyMfaAction,
} from "@/features/auth/actions/verification";
import { invalidateAuth } from "@/features/auth/server/cache";
import {
  confirmPasswordReset,
  login,
  logout,
  oauthExchange,
  register,
  requestPasswordReset,
  resendEmail,
  verifyEmail,
  verifyMfa,
  verifyPasswordResetOtp,
} from "@/features/auth/server/commands";
import { getViewer } from "@/features/auth/server/queries";
import { HttpError } from "@/shared/lib/errors";
import {
  clearSessionCookies,
  getAccessToken,
  getRefreshToken,
  setSessionCookies,
} from "@/shared/server/auth";

jest.mock("server-only", () => ({}), { virtual: true });

jest.mock("@/features/auth/server/commands", () => ({
  login: jest.fn(),
  register: jest.fn(),
  verifyEmail: jest.fn(),
  verifyMfa: jest.fn(),
  resendEmail: jest.fn(),
  requestPasswordReset: jest.fn(),
  verifyPasswordResetOtp: jest.fn(),
  confirmPasswordReset: jest.fn(),
  logout: jest.fn(),
  oauthExchange: jest.fn(),
}));
jest.mock("@/features/auth/server/queries", () => ({ getViewer: jest.fn() }));
jest.mock("@/shared/server/auth", () => ({
  setSessionCookies: jest.fn(),
  clearSessionCookies: jest.fn(),
  requireSession: jest.fn(async () => ({ id: "u1", email: "a@b.test" })),
  getAccessToken: jest.fn(() => "access"),
  getRefreshToken: jest.fn(() => "refresh-token-1234567890"),
}));
jest.mock("@/features/auth/server/cache", () => ({ invalidateAuth: jest.fn() }));

const tokens = {
  accessToken: "access",
  refreshToken: "refresh-token-1234567890",
  tokenType: "Bearer" as const,
  expiresIn: 900,
  refreshExpiresAt: "2026-12-01T00:00:00.000Z",
};
const user = {
  id: "u1",
  email: "a@b.test",
  displayName: "A",
  emailVerifiedAt: null,
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
};
const challenge = {
  mfaRequired: true as const,
  challengeToken: "challenge-token-1234567890",
  expiresAt: "2026-12-01T00:30:00.000Z",
};
const validLogin = { email: "a@b.test", password: "Valid@1234" };
const validRegister = {
  name: "Alice",
  username: "alice01",
  email: "a@b.test",
  phoneNumber: "+201090423433",
  password: "Valid@123456",
  repeatPassword: "Valid@123456",
  publicKey: "pub",
  privateKey: "priv",
};
const mfaInput = { challengeToken: "challenge-token-1234567890", code: "123456" };

describe("auth actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (login as jest.Mock).mockResolvedValue({ user, tokens });
    (register as jest.Mock).mockResolvedValue({ user, tokens });
    (verifyEmail as jest.Mock).mockResolvedValue(undefined);
    (verifyMfa as jest.Mock).mockResolvedValue({ user, tokens });
    (resendEmail as jest.Mock).mockResolvedValue("A new verification code has been sent.");
    (requestPasswordReset as jest.Mock).mockResolvedValue("Check your email for a reset link");
    (verifyPasswordResetOtp as jest.Mock).mockResolvedValue({
      resetToken: "reset-token-1234567890",
      expiresAt: "2026-12-01T00:30:00.000Z",
    });
    (confirmPasswordReset as jest.Mock).mockResolvedValue(undefined);
    (logout as jest.Mock).mockResolvedValue(undefined);
    (oauthExchange as jest.Mock).mockResolvedValue({ user, tokens });
    (getViewer as jest.Mock).mockResolvedValue(user);
  });

  it("returns fieldErrors for invalid login input", async () => {
    const result = await loginAction({ email: "bad", password: "x" });
    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.fieldErrors?.email).toHaveLength(1);
    expect(setSessionCookies).not.toHaveBeenCalled();
  });

  it("sets cookies and invalidates the tag on successful login", async () => {
    const result = await loginAction(validLogin);
    expect(result).toEqual({ ok: true, data: user });
    expect(setSessionCookies).toHaveBeenCalledWith(tokens);
    expect(invalidateAuth).toHaveBeenCalledWith("u1");
  });

  it("surfaces backend field validation for register (Review Focus #3)", async () => {
    (register as jest.Mock).mockRejectedValueOnce(
      new HttpError("VALIDATION_ERROR", "Invalid request", 400, [
        {
          path: "username",
          message:
            "Username must be 5-32 lowercase letters, numbers or underscores and start with a letter",
        },
      ]),
    );
    const result = await registerAction(validRegister);
    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.message).toBe("Invalid request");
      expect(result.error.code).toBe("VALIDATION");
      expect(result.error.fieldErrors?.username).toHaveLength(1);
    }
  });

  it("returns a typed error result for failed login", async () => {
    (login as jest.Mock).mockRejectedValueOnce(
      new HttpError("INVALID_CREDENTIALS", "Email or password is incorrect", 401),
    );
    const result = await loginAction(validLogin);
    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.message).toBe("Email or password is incorrect");
    expect(setSessionCookies).not.toHaveBeenCalled();
  });

  it("returns the MFA challenge unchanged without establishing a session", async () => {
    (login as jest.Mock).mockResolvedValueOnce(challenge);
    await expect(loginAction(validLogin)).resolves.toEqual({ ok: true, data: challenge });
    expect(setSessionCookies).not.toHaveBeenCalled();
    expect(invalidateAuth).not.toHaveBeenCalled();
  });

  it("returns an OAuth MFA challenge without cookies or tokens (Review Focus #2)", async () => {
    (oauthExchange as jest.Mock).mockResolvedValueOnce(challenge);
    const result = await exchangeOAuthCodeAction("oauth-code-1234567890");
    expect(result).toEqual({ ok: true, data: challenge });
    expect(setSessionCookies).not.toHaveBeenCalled();
    expect(invalidateAuth).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain(tokens.accessToken);
    expect(JSON.stringify(result)).not.toContain(tokens.refreshToken);
  });

  it("never exposes auth tokens in successful action results", async () => {
    const results = [
      await loginAction(validLogin),
      await registerAction(validRegister),
      await verifyMfaAction(mfaInput),
      await exchangeOAuthCodeAction("oauth-code-1234567890"),
    ];
    for (const result of results) {
      expect(result).toEqual({ ok: true, data: user });
      expect(JSON.stringify(result)).not.toContain(tokens.accessToken);
      expect(JSON.stringify(result)).not.toContain(tokens.refreshToken);
    }
  });

  it("invalidates the viewer tag after email verification", async () => {
    await expect(verifyEmailAction({ code: "123456" })).resolves.toEqual({ ok: true, data: null });
    expect(verifyEmail).toHaveBeenCalledWith({ code: "123456" }, "access");
    expect(invalidateAuth).toHaveBeenCalledWith("u1");
  });

  it("preserves the backend message for verification resend", async () => {
    await expect(resendVerificationAction()).resolves.toEqual({
      ok: true,
      data: "A new verification code has been sent.",
    });
  });

  it("returns the reset token from a verified password OTP", async () => {
    await expect(verifyPasswordOtpAction({ email: "a@b.test", otp: "123456" })).resolves.toEqual({
      ok: true,
      data: "reset-token-1234567890",
    });
    expect(verifyPasswordResetOtp).toHaveBeenCalledWith({ email: "a@b.test", otp: "123456" });
  });

  it("returns field errors for an invalid password reset OTP", async () => {
    const result = await verifyPasswordOtpAction({ email: "bad", otp: "12" });
    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("VALIDATION");
      expect(result.error.fieldErrors?.email).toHaveLength(1);
      expect(result.error.fieldErrors?.otp).toHaveLength(1);
    }
    expect(verifyPasswordResetOtp).not.toHaveBeenCalled();
  });

  it("converts a password OTP command rejection into a typed error result", async () => {
    (verifyPasswordResetOtp as jest.Mock).mockRejectedValueOnce(
      new HttpError("UNAUTHORIZED", "Invalid or expired code", 401),
    );
    const result = await verifyPasswordOtpAction({ email: "a@b.test", otp: "123456" });
    expect(result.ok).toBe(false);
    if ("error" in result) {
      expect(result.error.code).toBe("UNAUTHORIZED");
      expect(result.error.message).toBe("Invalid or expired code");
    }
  });

  it("reads the viewer through the server query", async () => {
    await expect(getViewerAction()).resolves.toEqual({ ok: true, data: user });
    expect(getViewer).toHaveBeenCalledTimes(1);
  });

  it("revokes tokens and clears cookies on logout", async () => {
    await expect(logoutAction()).resolves.toEqual({ ok: true, data: null });
    expect(logout).toHaveBeenCalledWith("access", "refresh-token-1234567890");
    expect(clearSessionCookies).toHaveBeenCalledTimes(1);
  });

  it("clears cookies and returns a typed error when revoke fails", async () => {
    (logout as jest.Mock).mockRejectedValueOnce(new HttpError("HTTP_ERROR", "Revoke failed", 500));
    const result = await logoutAction();
    expect(result.ok).toBe(false);
    if ("error" in result) expect(result.error.message).toBe("Revoke failed");
    expect(clearSessionCookies).toHaveBeenCalledTimes(1);
  });

  it("converts every command rejection into a typed ActionResult", async () => {
    const failure = new HttpError("UNAUTHORIZED", "Authentication required", 401);
    (verifyEmail as jest.Mock).mockRejectedValueOnce(failure);
    (verifyMfa as jest.Mock).mockRejectedValueOnce(failure);
    (resendEmail as jest.Mock).mockRejectedValueOnce(failure);
    (requestPasswordReset as jest.Mock).mockRejectedValueOnce(failure);
    (verifyPasswordResetOtp as jest.Mock).mockRejectedValueOnce(failure);
    (confirmPasswordReset as jest.Mock).mockRejectedValueOnce(failure);
    (oauthExchange as jest.Mock).mockRejectedValueOnce(failure);
    (getViewer as jest.Mock).mockRejectedValueOnce(failure);

    const results = [
      await verifyEmailAction({ code: "123456" }),
      await verifyMfaAction(mfaInput),
      await resendVerificationAction(),
      await forgotPasswordAction({ email: "a@b.test" }),
      await verifyPasswordOtpAction({ email: "a@b.test", otp: "123456" }),
      await resetPasswordAction({
        resetToken: "reset-token-1234567890",
        newPassword: "Valid@123456",
      }),
      await exchangeOAuthCodeAction("oauth-code-1234567890"),
      await getViewerAction(),
    ];
    for (const result of results) {
      expect(result.ok).toBe(false);
      if ("error" in result) expect(result.error.code).toBe("UNAUTHORIZED");
    }
    expect(setSessionCookies).not.toHaveBeenCalled();
  });
});
