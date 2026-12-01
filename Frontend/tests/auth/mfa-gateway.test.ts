import { mfaCodeInputSchema } from "@/features/auth/contract/mfa.inputs";
import {
  confirmMfaEnrollment,
  disableMfa,
  getMfaStatus,
  logoutAllSessions,
  regenerateRecoveryCodes,
  startMfaEnrollment,
} from "@/features/auth/server/gateway";
import { ContractError } from "@/shared/lib/errors";
import { getAccessToken } from "@/shared/server/auth";
import { backendFetch } from "@/shared/server/http";

jest.mock("server-only", () => ({}), { virtual: true });

jest.mock("@/shared/server/http", () => ({ backendFetch: jest.fn() }));
jest.mock("@/shared/server/auth", () => ({ getAccessToken: jest.fn(() => "access") }));

const status = {
  available: true,
  enabled: false,
  enrolledAt: null,
  recoveryCodesRemaining: 0,
};
const enrollment = {
  secret: "JBSWY3DPEHPK3PXP",
  otpauthUrl: "otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP",
  expiresAt: "2026-12-01T12:00:00.000Z",
};
const recoveryCodes = { recoveryCodes: ["abc-def", "ghi-jkl"] };

describe("MFA gateway", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getAccessToken as jest.Mock).mockReturnValue("access");
  });

  it("reads MFA status with the current access token", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(status);

    await expect(getMfaStatus()).resolves.toEqual(status);
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/mfa/status", {
      cache: "no-store",
      token: "access",
    });
  });

  it("rejects a malformed MFA status response", async () => {
    (backendFetch as jest.Mock).mockResolvedValue({ ...status, recoveryCodesRemaining: -1 });

    await expect(getMfaStatus()).rejects.toBeInstanceOf(ContractError);
  });

  it("starts enrollment without sending a generated secret", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(enrollment);

    await expect(startMfaEnrollment()).resolves.toEqual(enrollment);
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/mfa/enroll", {
      cache: "no-store",
      method: "POST",
      token: "access",
    });
  });

  it("confirms enrollment with the six-digit code", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(recoveryCodes);

    await expect(confirmMfaEnrollment("123456")).resolves.toEqual(recoveryCodes.recoveryCodes);
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/mfa/enroll/confirm", {
      cache: "no-store",
      method: "POST",
      token: "access",
      body: JSON.stringify({ code: "123456" }),
    });
  });

  it("disables MFA with the six-digit code", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(null);

    await expect(disableMfa("123456")).resolves.toBeUndefined();
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/mfa/disable", {
      cache: "no-store",
      method: "POST",
      token: "access",
      body: JSON.stringify({ code: "123456" }),
    });
  });

  it("regenerates recovery codes and returns the plain array", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(recoveryCodes);

    await expect(regenerateRecoveryCodes("123456")).resolves.toEqual(recoveryCodes.recoveryCodes);
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/mfa/recovery-codes/regenerate", {
      cache: "no-store",
      method: "POST",
      token: "access",
      body: JSON.stringify({ code: "123456" }),
    });
  });

  it("logs out every session without a request body", async () => {
    (backendFetch as jest.Mock).mockResolvedValue(null);

    await expect(logoutAllSessions()).resolves.toBeUndefined();
    expect(backendFetch).toHaveBeenCalledWith("/api/auth/logout-all", {
      cache: "no-store",
      method: "POST",
      token: "access",
    });
  });

  it("rejects authenticator codes that are not six digits", () => {
    expect(mfaCodeInputSchema.safeParse("12345").success).toBe(false);
    expect(mfaCodeInputSchema.safeParse("123456").success).toBe(true);
  });
});
