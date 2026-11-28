import { NextResponse } from "next/server";

import { exchangeOAuthCodeAction } from "@/features/auth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (!code) return NextResponse.redirect(new URL("/login?error=oauth", url.origin));

  const result = await exchangeOAuthCodeAction(code);
  if (!result.ok) return NextResponse.redirect(new URL("/login?error=oauth", url.origin));

  const destination =
    "mfaRequired" in result.data
      ? `/verification?challenge=${encodeURIComponent(result.data.challengeToken)}`
      : "/";
  return NextResponse.redirect(new URL(destination, url.origin));
}
