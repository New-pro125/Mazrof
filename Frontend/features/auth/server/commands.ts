import "server-only";

import type { LoginInput } from "../contract/login.inputs";
import type { OtpInput, VerifyMfaInput } from "../contract/otp.inputs";
import type {
  ForgotPasswordInput,
  ResetPasswordInput,
  VerifyPasswordOtpInput,
} from "../contract/password.inputs";
import type { RegisterActionInput } from "../contract/register.inputs";
import type { MfaEnrollment, MfaStatus } from "../domain/mfa";
import type { AuthResult, MfaChallenge } from "../domain/session";

import {
  confirmMfaEnrollment as confirmMfaEnrollmentInGateway,
  disableMfa as disableMfaInGateway,
  exchangeOAuthCode,
  forgotPassword,
  getMfaStatus as getMfaStatusInGateway,
  loginWithPassword,
  logoutAllSessions as logoutAllSessionsInGateway,
  logoutUser,
  registerUser,
  regenerateRecoveryCodes as regenerateRecoveryCodesInGateway,
  resetPassword,
  resendVerificationEmail,
  startMfaEnrollment as startMfaEnrollmentInGateway,
  verifyEmailCode,
  verifyMfaCode,
  verifyPasswordOtp,
} from "./gateway";

export function register(input: RegisterActionInput): Promise<AuthResult> {
  const { publicKey: _publicKey, privateKey: _privateKey, ...values } = input;
  return registerUser(values);
}

export function login(input: LoginInput): Promise<AuthResult | MfaChallenge> {
  return loginWithPassword(input);
}

export function verifyEmail(input: OtpInput, token: string): Promise<void> {
  return verifyEmailCode(input.code, token);
}

export function verifyMfa(input: VerifyMfaInput): Promise<AuthResult> {
  return verifyMfaCode(input);
}

export function resendEmail(token: string): Promise<string | undefined> {
  return resendVerificationEmail(token);
}

export function requestPasswordReset(input: ForgotPasswordInput): Promise<string | undefined> {
  return forgotPassword(input.email);
}

export function verifyPasswordResetOtp(
  input: VerifyPasswordOtpInput,
): Promise<{ resetToken: string; expiresAt: string }> {
  return verifyPasswordOtp(input.email, input.otp);
}

export function confirmPasswordReset(input: ResetPasswordInput): Promise<void> {
  return resetPassword(input.resetToken, input.newPassword);
}

export function logout(token: string, refreshToken: string): Promise<void> {
  return logoutUser(token, refreshToken);
}

export function oauthExchange(code: string): Promise<AuthResult | MfaChallenge> {
  return exchangeOAuthCode(code);
}

export function getMfaStatus(): Promise<MfaStatus> {
  return getMfaStatusInGateway();
}

export function startMfaEnrollment(): Promise<MfaEnrollment> {
  return startMfaEnrollmentInGateway();
}

export function confirmMfaEnrollment(code: string): Promise<string[]> {
  return confirmMfaEnrollmentInGateway(code);
}

export function disableMfa(code: string): Promise<void> {
  return disableMfaInGateway(code);
}

export function regenerateRecoveryCodes(code: string): Promise<string[]> {
  return regenerateRecoveryCodesInGateway(code);
}

export function logoutAllSessions(): Promise<void> {
  return logoutAllSessionsInGateway();
}
