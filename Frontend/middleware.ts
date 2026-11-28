import { NextRequest, NextResponse } from "next/server";

const PUBLIC_ROUTES = new Set([
  "/login",
  "/signup",
  "/verification",
  "/forget-password",
  "/reset-password",
]);

function isRouteMatched(pathname: string, routes: Set<string>): boolean {
  return routes.has(pathname);
}

export function middleware(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get("access_token")?.value);
  if (!hasSession) {
    if (isRouteMatched(request.nextUrl.pathname, PUBLIC_ROUTES)) return NextResponse.next();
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
