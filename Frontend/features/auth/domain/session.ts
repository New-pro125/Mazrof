import type { SessionUser } from "@/shared/lib/session";

export type { SessionUser } from "@/shared/lib/session";

export type IssuedTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  refreshExpiresAt: string;
};

export type AuthResult = { user: SessionUser; tokens: IssuedTokens };

export type MfaChallenge = {
  mfaRequired: true;
  challengeToken: string;
  expiresAt: string;
};

export function isEmailVerified(user: { emailVerifiedAt: string | null }): boolean {
  return user.emailVerifiedAt !== null;
}
