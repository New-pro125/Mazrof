/** @jest-environment node */

import { NextRequest } from "next/server";

import { middleware } from "@/middleware";
import { safeReturnTo } from "@/shared/client/return-to";

function requestWithoutSession(url: string) {
  return new NextRequest(url);
}

describe("login return-to", () => {
  it("redirects signed-out invite links to login with a validated next", () => {
    const response = middleware(requestWithoutSession("http://localhost/invite/tok"));
    expect(response.headers.get("location")).toBe("http://localhost/login?next=%2Finvite%2Ftok");
    expect(decodeURIComponent(response.cookies.get("invite_next")?.value ?? "")).toBe(
      "/invite/tok",
    );
  });

  it("rejects off-origin next values", () => {
    expect(safeReturnTo("https://evil.example")).toBe("/");
    expect(safeReturnTo("//evil.example/invite/tok")).toBe("/");
    expect(safeReturnTo("/\\evil.example")).toBe("/");
    expect(safeReturnTo("/invite/tok")).toBe("/invite/tok");
  });
});
