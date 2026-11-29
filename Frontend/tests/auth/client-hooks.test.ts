import { act, renderHook } from "@testing-library/react";

import { loginAction } from "@/features/auth/actions/login";
import {
  forgotPasswordAction,
  resetPasswordAction,
  verifyPasswordOtpAction,
} from "@/features/auth/actions/password";
import { registerAction } from "@/features/auth/actions/register";
import {
  resendVerificationAction,
  verifyEmailAction,
  verifyMfaAction,
} from "@/features/auth/actions/verification";
import {
  forgetResolver,
  loginResolver,
  registerResolver,
  resetResolver,
} from "@/features/auth/client/forms";
import { useOtpStore } from "@/features/auth/client/otp-store";
import { useLogin } from "@/features/auth/client/use-login";
import { usePasswordReset } from "@/features/auth/client/use-password-reset";
import { useRegister } from "@/features/auth/client/use-register";
import { useVerification } from "@/features/auth/client/use-verification";
import { verifyEmailChangeAction } from "@/features/settings";

jest.mock("@/features/auth/actions/login", () => ({ loginAction: jest.fn() }));
jest.mock("@/features/auth/actions/password", () => ({
  forgotPasswordAction: jest.fn(),
  resetPasswordAction: jest.fn(),
  verifyPasswordOtpAction: jest.fn(),
}));
jest.mock("@/features/auth/actions/register", () => ({ registerAction: jest.fn() }));
jest.mock("@/features/auth/actions/verification", () => ({
  resendVerificationAction: jest.fn(),
  verifyEmailAction: jest.fn(),
  verifyMfaAction: jest.fn(),
}));
jest.mock("@/features/settings", () => ({ verifyEmailChangeAction: jest.fn() }));
jest.mock("@/shared/client/keys", () => ({
  generateKeyPair: jest.fn(async () => ({ publicKey: "pub", privateKey: "priv" })),
}));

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
  expiresAt: "2026-01-01T00:30:00.000Z",
};
const validLogin = { email: "a@b.test", password: "Valid@1234" };
const validRegister = {
  name: "Alice",
  username: "alice01",
  email: "a@b.test",
  phoneNumber: "+201090423433",
  password: "Valid@123456",
  repeatPassword: "Valid@123456",
};
const resolverOptions = { fields: {}, shouldUseNativeValidation: false };

describe("auth client hooks", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    useOtpStore.getState().cleanOTPContext();
  });

  it("stores an MFA challenge instead of setting a session (Review Focus #2)", async () => {
    (loginAction as jest.Mock).mockResolvedValue({ ok: true, data: challenge });
    const { result } = renderHook(() => useLogin());
    let response: Awaited<ReturnType<ReturnType<typeof useLogin>>> | undefined;
    await act(async () => {
      response = await result.current(validLogin);
    });
    if (!response || "error" in response) throw new Error("expected a successful login");
    expect("mfaRequired" in response.data).toBe(true);
    expect(useOtpStore.getState().OTPContext).toBe("mfa");
    expect(useOtpStore.getState().challengeToken).toBe(challenge.challengeToken);
  });

  it("returns the domain user on a successful login without touching the OTP context", async () => {
    (loginAction as jest.Mock).mockResolvedValue({ ok: true, data: user });
    const { result } = renderHook(() => useLogin());
    let response: Awaited<ReturnType<ReturnType<typeof useLogin>>> | undefined;
    await act(async () => {
      response = await result.current(validLogin);
    });
    expect(response).toEqual({ ok: true, data: user });
    expect(useOtpStore.getState().OTPContext).toBe("");
  });

  it("routes OTP submission to mfa verify for an MFA challenge", async () => {
    (verifyMfaAction as jest.Mock).mockResolvedValue({ ok: true, data: user });
    useOtpStore.getState().setOTPContext("mfa", "a@b.test", challenge.challengeToken);
    const { result } = renderHook(() => useVerification());
    await act(async () => {
      await result.current.submit("123456");
    });
    expect(verifyMfaAction).toHaveBeenCalledWith({
      challengeToken: challenge.challengeToken,
      code: "123456",
    });
  });

  it("forwards a reset OTP with the stored email to verifyPasswordOtpAction", async () => {
    (verifyPasswordOtpAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: "reset-token-1234567890",
    });
    useOtpStore.getState().setOTPContext("resetPassword", "a@b.test");
    const { result } = renderHook(() => useVerification());
    let forwarded:
      Awaited<ReturnType<ReturnType<typeof useVerification>["submitResetOtp"]>> | undefined;
    await act(async () => {
      forwarded = await result.current.submitResetOtp("123456");
    });
    expect(verifyPasswordOtpAction).toHaveBeenCalledWith({ email: "a@b.test", otp: "123456" });
    expect(forwarded).toEqual({ ok: true, data: "reset-token-1234567890" });
  });

  it("routes OTP submission to email verification outside an MFA challenge", async () => {
    (verifyEmailAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    useOtpStore.getState().setOTPContext("verifyAccount", "a@b.test");
    const { result } = renderHook(() => useVerification());
    await act(async () => {
      await result.current.submit("123456");
    });
    expect(verifyEmailAction).toHaveBeenCalledWith({ code: "123456" });
    expect(verifyMfaAction).not.toHaveBeenCalled();
  });

  it("routes a changeEmail code to verifyEmailChangeAction from the settings barrel", async () => {
    (verifyEmailChangeAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    useOtpStore.getState().setOTPContext("changeEmail", "new@b.test");
    const { result } = renderHook(() => useVerification());
    let forwarded:
      Awaited<ReturnType<ReturnType<typeof useVerification>["submitEmailChange"]>> | undefined;

    await act(async () => {
      forwarded = await result.current.submitEmailChange("123456");
    });

    expect(verifyEmailChangeAction).toHaveBeenCalledWith({ code: "123456" });
    expect(forwarded).toEqual({ ok: true, data: null });
  });

  it("forwards resend to the right action for verifyAccount and resetPassword", async () => {
    const message = "A new verification code has been sent.";
    (resendVerificationAction as jest.Mock).mockResolvedValue({ ok: true, data: message });
    useOtpStore.getState().setOTPContext("verifyAccount", "a@b.test");
    const { result } = renderHook(() => useVerification());
    let forwarded: Awaited<ReturnType<ReturnType<typeof useVerification>["resend"]>> | undefined;
    await act(async () => {
      forwarded = await result.current.resend();
    });
    expect(resendVerificationAction).toHaveBeenCalledTimes(1);
    expect(forwarded).toEqual({ ok: true, data: message });

    const resetMessage = "If the email is registered, a reset code has been sent.";
    (forgotPasswordAction as jest.Mock).mockResolvedValue({ ok: true, data: resetMessage });
    act(() => {
      useOtpStore.getState().setOTPContext("resetPassword", "a@b.test");
    });
    let resentReset: Awaited<ReturnType<ReturnType<typeof useVerification>["resend"]>> | undefined;
    await act(async () => {
      resentReset = await result.current.resend();
    });
    expect(forgotPasswordAction).toHaveBeenCalledWith({ email: "a@b.test" });
    expect(resentReset).toEqual({ ok: true, data: resetMessage });

    act(() => {
      useOtpStore.getState().setOTPContext("", "");
    });
    let noop: Awaited<ReturnType<ReturnType<typeof useVerification>["resend"]>> | undefined;
    await act(async () => {
      noop = await result.current.resend();
    });
    expect(noop).toEqual({ ok: true, data: null });
    expect(resendVerificationAction).toHaveBeenCalledTimes(1);
    expect(forgotPasswordAction).toHaveBeenCalledTimes(1);
  });

  it("generates keys in the browser and sends them with signup values", async () => {
    (registerAction as jest.Mock).mockResolvedValue({ ok: true, data: user });
    const { result } = renderHook(() => useRegister());
    await act(async () => {
      await result.current(validRegister);
    });
    expect(registerAction).toHaveBeenCalledWith({
      ...validRegister,
      publicKey: "pub",
      privateKey: "priv",
    });
    expect(sessionStorage.getItem("key")).toBe("priv");
    expect(useOtpStore.getState().OTPContext).toBe("verifyAccount");
  });

  it("forwards password reset form values to their actions", async () => {
    (forgotPasswordAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: "Check your email for a reset link",
    });
    (resetPasswordAction as jest.Mock).mockResolvedValue({ ok: true, data: "Password updated" });
    (verifyPasswordOtpAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: "reset-token-1234567890",
    });
    const { result } = renderHook(() => usePasswordReset());
    await act(async () => {
      await result.current.forgot("a@b.test");
      await result.current.verifyOtp("a@b.test", "123456");
      await result.current.reset("reset-token-1234567890", "Valid@123456");
    });
    expect(forgotPasswordAction).toHaveBeenCalledWith({ email: "a@b.test" });
    expect(verifyPasswordOtpAction).toHaveBeenCalledWith({ email: "a@b.test", otp: "123456" });
    expect(resetPasswordAction).toHaveBeenCalledWith({
      resetToken: "reset-token-1234567890",
      newPassword: "Valid@123456",
    });
  });

  it("exports resolvers that validate the shared auth form values", async () => {
    const loginResult = await loginResolver(validLogin, undefined, resolverOptions);
    const registerResult = await registerResolver(validRegister, undefined, resolverOptions);
    const forgetResult = await forgetResolver({ email: "bad" }, undefined, resolverOptions);
    const resetResult = await resetResolver(
      { password: "Valid@123456", confirmPassword: "mismatch" },
      undefined,
      resolverOptions,
    );
    expect(loginResult.errors).toEqual({});
    expect(registerResult.errors).toEqual({});
    expect("email" in forgetResult.errors).toBe(true);
    expect("confirmPassword" in resetResult.errors).toBe(true);
  });
});
