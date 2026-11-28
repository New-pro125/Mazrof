import { NextRequest, NextResponse } from "next/server";

const PUBLIC_ROUTES = new Set([
  "/login",
  "/signup",
  "/verification",
  "/forget-password",
  "/reset-password",
]);

// The OTP screen is needed after signup and for OAuth MFA, both of which already
// carry an access_token cookie. Session presence must not lock users out of it.
const ALWAYS_PUBLIC_ROUTES = new Set(["/verification"]);

function isRouteMatched(pathname: string, routes: Set<string>): boolean {
  return routes.has(pathname);
}

export function middleware(request: NextRequest) {
  if (isRouteMatched(request.nextUrl.pathname, ALWAYS_PUBLIC_ROUTES)) return NextResponse.next();

  const hasSession = Boolean(request.cookies.get("access_token")?.value);
  if (!hasSession) {
    if (isRouteMatched(request.nextUrl.pathname, PUBLIC_ROUTES)) return NextResponse.next();
    const pathname = request.nextUrl.pathname;
    if (pathname.startsWith("/invite/") && !pathname.includes("\\")) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      const response = NextResponse.redirect(loginUrl);
      response.cookies.set("invite_next", pathname, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 600,
      });
      return response;
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (isRouteMatched(request.nextUrl.pathname, PUBLIC_ROUTES)) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
