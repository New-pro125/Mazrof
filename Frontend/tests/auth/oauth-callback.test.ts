/** @jest-environment node */

import { GET } from "@/app/api/auth/oauth/callback/route";
import { exchangeOAuthCodeAction } from "@/features/auth";

jest.mock("@/features/auth", () => ({ exchangeOAuthCodeAction: jest.fn() }));
jest.mock("next/server", () => {
  const set = jest.fn();
  return {
    __mockCookiesSet: set,
    NextResponse: {
      redirect: jest.fn((url: URL) => ({ url, cookies: { set } })),
    },
  };
});

const { __mockCookiesSet: mockCookiesSet } = jest.requireMock("next/server");

const user = {
  id: "u1",
  email: "a@b.test",
  displayName: "A",
  emailVerifiedAt: null,
  username: null,
  bio: null,
  phone: null,
  avatarKey: null,
};
const challenge = {
  mfaRequired: true as const,
  challengeToken: "challenge-token-1234567890",
  expiresAt: "2026-12-01T00:30:00.000Z",
};

function callbackRequest(query = "?code=oauth-code-1234567890", headers?: Record<string, string>) {
  return new Request(`http://localhost:3000/api/auth/oauth/callback${query}`, { headers });
}

describe("OAuth callback route", () => {
  beforeEach(() => jest.clearAllMocks());

  it("redirects to the login page when the code is missing", async () => {
    const response = await GET(callbackRequest(""));
    expect(exchangeOAuthCodeAction).not.toHaveBeenCalled();
    expect(String(response.url)).toBe("http://localhost:3000/login?error=oauth");
    expect(mockCookiesSet).toHaveBeenCalledWith(
      "invite_next",
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });

  it("redirects a normal session to / without exposing tokens", async () => {
    (exchangeOAuthCodeAction as jest.Mock).mockResolvedValue({ ok: true, data: user });
    const response = await GET(callbackRequest());
    expect(String(response.url)).toBe("http://localhost:3000/");
    expect(mockCookiesSet).toHaveBeenCalledWith(
      "invite_next",
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });

  it("seeds the OTP screen for an MFA challenge (Review Focus #2)", async () => {
    (exchangeOAuthCodeAction as jest.Mock).mockResolvedValue({ ok: true, data: challenge });
    const response = await GET(callbackRequest());
    expect(String(response.url)).toBe(
      "http://localhost:3000/verification?challenge=challenge-token-1234567890&next=%2F",
    );
    expect(mockCookiesSet).toHaveBeenCalledWith(
      "invite_next",
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });

  it("returns to the validated invite destination and clears the cookie", async () => {
    (exchangeOAuthCodeAction as jest.Mock).mockResolvedValue({ ok: true, data: user });
    const response = await GET(
      callbackRequest(undefined, { cookie: "invite_next=%2Finvite%2Ftok" }),
    );
    expect(String(response.url)).toBe("http://localhost:3000/invite/tok");
    expect(mockCookiesSet).toHaveBeenCalledWith(
      "invite_next",
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });

  it("redirects failures back to login", async () => {
    (exchangeOAuthCodeAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "failed" },
    });
    const response = await GET(callbackRequest());
    expect(String(response.url)).toBe("http://localhost:3000/login?error=oauth");
    expect(mockCookiesSet).toHaveBeenCalledWith(
      "invite_next",
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });
});
