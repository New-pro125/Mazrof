import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import type { LoginInput } from "../contract/login.inputs";
import type { VerifyMfaInput } from "../contract/otp.inputs";
import { verifiedResetTokenDtoSchema } from "../contract/password.inputs";
import type { RegisterInput } from "../contract/register.inputs";
import { toProfilePatchBody, toRegisterBody } from "../contract/register.inputs";
import {
  authenticationResultDtoSchema,
  authenticatedUserDtoSchema,
  issuedTokensDtoSchema,
  mfaChallengeDtoSchema,
} from "../contract/session.dto";
import { toDomainUser } from "../contract/session.mapper";
import type { AuthResult, IssuedTokens, MfaChallenge } from "../domain/session";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid auth response", error);
  }
}

function toIssuedTokens(tokens: ReturnType<typeof issuedTokensDtoSchema.parse>): IssuedTokens {
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    tokenType: tokens.tokenType,
    expiresIn: tokens.expiresIn,
    refreshExpiresAt: tokens.refreshExpiresAt,
  };
}

function toDomainResult(
  result: ReturnType<typeof authenticationResultDtoSchema.parse>,
): AuthResult {
  return { user: toDomainUser(result.user), tokens: toIssuedTokens(result.tokens) };
}

function toDomainChallenge(
  challenge: ReturnType<typeof mfaChallengeDtoSchema.parse>,
): MfaChallenge {
  return {
    mfaRequired: challenge.mfaRequired,
    challengeToken: challenge.challengeToken,
    expiresAt: challenge.expiresAt,
  };
}

export async function registerUser(input: RegisterInput): Promise<AuthResult> {
  const raw = await backendFetch<unknown>("/api/auth/register", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify(toRegisterBody(input)),
  });
  const parsed = parse(authenticationResultDtoSchema, raw);

  const profile = parse(
    authenticatedUserDtoSchema,
    await backendFetch<unknown>("/api/auth/me", {
      cache: "no-store",
      method: "PATCH",
      token: parsed.tokens.accessToken,
      body: JSON.stringify(toProfilePatchBody(input)),
    }),
  );
  return {
    user: toDomainUser(profile),
    tokens: toIssuedTokens(parsed.tokens),
  };
}

export async function loginWithPassword(input: LoginInput): Promise<AuthResult | MfaChallenge> {
  const raw = await backendFetch<unknown>("/api/auth/login", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify(input),
  });
  if (typeof raw === "object" && raw !== null && "mfaRequired" in raw && raw.mfaRequired === true) {
    return toDomainChallenge(parse(mfaChallengeDtoSchema, raw));
  }
  return toDomainResult(parse(authenticationResultDtoSchema, raw));
}

export async function verifyEmailCode(code: string, token: string): Promise<void> {
  await backendFetch<void>("/api/auth/email/verify", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ code }),
    token,
  });
}

export async function resendVerificationEmail(token: string): Promise<string | undefined> {
  const { message } = await backendFetchEnvelope<null>("/api/auth/email/resend", {
    cache: "no-store",
    method: "POST",
    token,
  });
  return message;
}

export async function verifyMfaCode(input: VerifyMfaInput): Promise<AuthResult> {
  const raw = await backendFetch<unknown>("/api/auth/mfa/verify", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify(input),
  });
  return toDomainResult(parse(authenticationResultDtoSchema, raw));
}

export async function forgotPassword(email: string): Promise<string | undefined> {
  const { message } = await backendFetchEnvelope<null>("/api/auth/password/forgot", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ email }),
  });
  return message;
}

export async function verifyPasswordOtp(
  email: string,
  otp: string,
): Promise<{ resetToken: string; expiresAt: string }> {
  const raw = await backendFetch<unknown>("/api/auth/password/verify-otp", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ email, otp }),
  });
  const verified = parse(verifiedResetTokenDtoSchema, raw);
  return { resetToken: verified.resetToken, expiresAt: verified.expiresAt };
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await backendFetch<null>("/api/auth/password/reset", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ resetToken: token, newPassword }),
  });
}

export async function logoutUser(token: string, refreshToken: string): Promise<void> {
  await backendFetch<null>("/api/auth/logout", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ refreshToken }),
  });
}

export async function exchangeOAuthCode(code: string): Promise<AuthResult | MfaChallenge> {
  const raw = await backendFetch<unknown>("/api/auth/token/grant", {
    cache: "no-store",
    method: "POST",
    body: JSON.stringify({ code }),
  });
  if (typeof raw === "object" && raw !== null && "mfaRequired" in raw && raw.mfaRequired === true) {
    return toDomainChallenge(parse(mfaChallengeDtoSchema, raw));
  }
  return toDomainResult(parse(authenticationResultDtoSchema, raw));
}
