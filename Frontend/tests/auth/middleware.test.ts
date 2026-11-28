/** @jest-environment node */

import { NextRequest } from "next/server";

import { middleware } from "@/middleware";

function request(path: string, cookies: Record<string, string> = {}) {
  const req = new NextRequest(new URL(path, "http://localhost:3000"));
  for (const [name, value] of Object.entries(cookies)) req.cookies.set(name, value);
  return req;
}

describe("middleware", () => {
  it("redirects anonymous users to /login", () => {
    expect(middleware(request("/"))?.headers.get("location")).toBe("http://localhost:3000/login");
  });

  it("allows public routes without a cookie", () => {
    expect(middleware(request("/login"))?.headers.get("location")).toBeNull();
  });

  it("redirects authenticated users away from /login", () => {
    expect(middleware(request("/login", { access_token: "access" }))?.headers.get("location")).toBe(
      "http://localhost:3000/",
    );
  });

  it("allows authenticated users to reach /verification (post-signup and MFA)", () => {
    expect(
      middleware(request("/verification", { access_token: "access" }))?.headers.get("location"),
    ).toBeNull();
  });

  it("does not treat /login-extra as a public route", () => {
    expect(middleware(request("/login-extra"))?.headers.get("location")).toBe(
      "http://localhost:3000/login",
    );
  });

  it("ignores a client-written user_type cookie", () => {
    expect(
      middleware(request("/admin-dashboard", { user_type: "user" }))?.headers.get("location"),
    ).toBe("http://localhost:3000/login");
  });
});
