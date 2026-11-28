/** @jest-environment node */

import { GET } from "@/app/api/auth/oauth/callback/route";
import { exchangeOAuthCodeAction } from "@/features/auth";

jest.mock("@/features/auth", () => ({ exchangeOAuthCodeAction: jest.fn() }));
jest.mock("next/server", () => ({
  NextResponse: { redirect: jest.fn((url: URL) => ({ url })) },
}));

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

function callbackRequest(query = "?code=oauth-code-1234567890") {
  return new Request(`http://localhost:3000/api/auth/oauth/callback${query}`);
}

describe("OAuth callback route", () => {
  beforeEach(() => jest.clearAllMocks());

  it("redirects to the login page when the code is missing", async () => {
    const response = await GET(callbackRequest(""));
    expect(exchangeOAuthCodeAction).not.toHaveBeenCalled();
    expect(String(response.url)).toBe("http://localhost:3000/login?error=oauth");
  });

  it("redirects a normal session to / without exposing tokens", async () => {
    (exchangeOAuthCodeAction as jest.Mock).mockResolvedValue({ ok: true, data: user });
    const response = await GET(callbackRequest());
    expect(String(response.url)).toBe("http://localhost:3000/");
  });

  it("seeds the OTP screen for an MFA challenge (Review Focus #2)", async () => {
    (exchangeOAuthCodeAction as jest.Mock).mockResolvedValue({ ok: true, data: challenge });
    const response = await GET(callbackRequest());
    expect(String(response.url)).toBe(
      "http://localhost:3000/verification?challenge=challenge-token-1234567890",
    );
  });

  it("redirects failures back to login", async () => {
    (exchangeOAuthCodeAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "failed" },
    });
    const response = await GET(callbackRequest());
    expect(String(response.url)).toBe("http://localhost:3000/login?error=oauth");
  });
});
