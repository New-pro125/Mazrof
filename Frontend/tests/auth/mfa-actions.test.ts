import {
  confirmMfaEnrollmentAction,
  disableMfaAction,
  logoutAllAction,
  mfaStatusAction,
  regenerateRecoveryCodesAction,
  startMfaEnrollmentAction,
} from "@/features/auth/actions/mfa";
import {
  confirmMfaEnrollment,
  disableMfa,
  getMfaStatus,
  logoutAllSessions,
  regenerateRecoveryCodes,
  startMfaEnrollment,
} from "@/features/auth/server/commands";
import { HttpError } from "@/shared/lib/errors";
import { clearSessionCookies } from "@/shared/server/auth";

jest.mock("server-only", () => ({}), { virtual: true });

jest.mock("@/features/auth/server/commands", () => ({
  getMfaStatus: jest.fn(),
  startMfaEnrollment: jest.fn(),
  confirmMfaEnrollment: jest.fn(),
  disableMfa: jest.fn(),
  regenerateRecoveryCodes: jest.fn(),
  logoutAllSessions: jest.fn(),
}));
jest.mock("@/shared/server/auth", () => ({ clearSessionCookies: jest.fn() }));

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

describe("MFA actions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getMfaStatus as jest.Mock).mockResolvedValue(status);
    (startMfaEnrollment as jest.Mock).mockResolvedValue(enrollment);
    (confirmMfaEnrollment as jest.Mock).mockResolvedValue(["abc-def", "ghi-jkl"]);
    (disableMfa as jest.Mock).mockResolvedValue(undefined);
    (regenerateRecoveryCodes as jest.Mock).mockResolvedValue(["new-code"]);
    (logoutAllSessions as jest.Mock).mockResolvedValue(undefined);
  });

  it("returns the current MFA status", async () => {
    await expect(mfaStatusAction()).resolves.toEqual({ ok: true, data: status });
  });

  it("starts enrollment and returns the generated secret", async () => {
    await expect(startMfaEnrollmentAction()).resolves.toEqual({ ok: true, data: enrollment });
  });

  it("confirms enrollment only for a six-digit code", async () => {
    await expect(confirmMfaEnrollmentAction({ code: "123456" })).resolves.toEqual({
      ok: true,
      data: ["abc-def", "ghi-jkl"],
    });
    expect(confirmMfaEnrollment).toHaveBeenCalledWith("123456");

    await expect(confirmMfaEnrollmentAction({ code: "123" })).resolves.toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
    expect(confirmMfaEnrollment).toHaveBeenCalledTimes(1);
  });

  it("maps a backend failure while disabling MFA", async () => {
    (disableMfa as jest.Mock).mockRejectedValueOnce(
      new HttpError("MFA_INVALID_CODE", "Invalid code", 400),
    );

    await expect(disableMfaAction({ code: "123456" })).resolves.toMatchObject({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Invalid code" },
    });
  });

  it("returns regenerated recovery codes", async () => {
    await expect(regenerateRecoveryCodesAction({ code: "123456" })).resolves.toEqual({
      ok: true,
      data: ["new-code"],
    });
  });

  it("clears session cookies even when logout-all fails", async () => {
    (logoutAllSessions as jest.Mock).mockRejectedValueOnce(
      new HttpError("HTTP_ERROR", "Backend unavailable", 503),
    );

    await expect(logoutAllAction()).resolves.toMatchObject({
      ok: false,
      error: { message: "Backend unavailable" },
    });
    expect(clearSessionCookies).toHaveBeenCalledTimes(1);
  });
});
