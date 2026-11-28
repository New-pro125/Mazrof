import { NextResponse } from "next/server";

import { exchangeOAuthCodeAction } from "@/features/auth";
import { safeReturnTo } from "@/shared/client/return-to";

function redirectClearingInvite(url: URL) {
  const response = NextResponse.redirect(url);
  response.cookies.set("invite_next", "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}

function decodeInviteCookie(value: string | undefined) {
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return redirectClearingInvite(new URL("/login?error=oauth", url.origin));

  const result = await exchangeOAuthCodeAction(code);
  if (!result.ok) return redirectClearingInvite(new URL("/login?error=oauth", url.origin));

  const cookieValue = request.headers
    .get("cookie")
    ?.split("; ")
    .find((part) => part.startsWith("invite_next="))
    ?.slice("invite_next=".length);
  const destination = safeReturnTo(decodeInviteCookie(cookieValue));

  return redirectClearingInvite(
    new URL(
      "mfaRequired" in result.data
        ? `/verification?challenge=${encodeURIComponent(result.data.challengeToken)}&next=${encodeURIComponent(destination)}`
        : destination,
      url.origin,
    ),
  );
}
