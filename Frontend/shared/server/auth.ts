import "server-only";

import { cookies } from "next/headers";

import { UnauthorizedError } from "@/shared/lib/errors";
import type { SessionUser } from "@/shared/lib/session";

import { serverEnv } from "./env";
import { backendFetch } from "./http";

export const SESSION_COOKIES = { access: "access_token", refresh: "refresh_token" } as const;

export type IssuedTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  refreshExpiresAt: string;
};

type AuthResult = { user: SessionUser; tokens: IssuedTokens };

const cookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: serverEnv.nodeEnv === "production",
  path: "/",
};

export function setSessionCookies(tokens: IssuedTokens): void {
  cookies().set(SESSION_COOKIES.access, tokens.accessToken, cookieOptions);
  cookies().set(SESSION_COOKIES.refresh, tokens.refreshToken, cookieOptions);
}

export function clearSessionCookies(): void {
  cookies().delete(SESSION_COOKIES.access);
  cookies().delete(SESSION_COOKIES.refresh);
}

export function getAccessToken(): string | null {
  return cookies().get(SESSION_COOKIES.access)?.value ?? null;
}

export function requireAccessToken(): string {
  const token = getAccessToken();
  if (!token) throw new UnauthorizedError();
  return token;
}

export function getRefreshToken(): string | null {
  return cookies().get(SESSION_COOKIES.refresh)?.value ?? null;
}

async function refreshSession(): Promise<IssuedTokens | null> {
  const refreshToken = cookies().get(SESSION_COOKIES.refresh)?.value;
  if (!refreshToken) {
    clearSessionCookies();
    return null;
  }

  try {
    const result = await backendFetch<AuthResult>("/api/auth/token/refresh", {
      cache: "no-store",
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
    setSessionCookies(result.tokens);
    return result.tokens;
  } catch {
    clearSessionCookies();
    return null;
  }
}

function isAuthFailure(error: unknown): boolean {
  return error instanceof UnauthorizedError || (error as { status?: number }).status === 401;
}

export async function getSession(): Promise<SessionUser | null> {
  const accessToken = cookies().get(SESSION_COOKIES.access)?.value;
  if (!accessToken) return null;

  try {
    return await backendFetch<SessionUser>("/api/auth/me", {
      cache: "no-store",
      token: accessToken,
    });
  } catch (error) {
    if (!isAuthFailure(error)) throw error;

    const tokens = await refreshSession();
    if (!tokens) return null;

    try {
      return await backendFetch<SessionUser>("/api/auth/me", {
        cache: "no-store",
        token: tokens.accessToken,
      });
    } catch (retryError) {
      if (!isAuthFailure(retryError)) throw retryError;
      clearSessionCookies();
      return null;
    }
  }
}

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new UnauthorizedError();
  return session;
}
