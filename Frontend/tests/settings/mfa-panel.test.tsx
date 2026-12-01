import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  confirmMfaEnrollmentAction,
  disableMfaAction,
  logoutAllAction,
  mfaStatusAction,
  regenerateRecoveryCodesAction,
  startMfaEnrollmentAction,
} from "@/features/auth/actions/mfa";
import { MfaPanel } from "@/features/settings/ui/components/mfa-panel";

jest.mock("@/features/auth/actions/mfa", () => ({
  mfaStatusAction: jest.fn(),
  startMfaEnrollmentAction: jest.fn(),
  confirmMfaEnrollmentAction: jest.fn(),
  disableMfaAction: jest.fn(),
  regenerateRecoveryCodesAction: jest.fn(),
  logoutAllAction: jest.fn(),
}));

const disabled = {
  available: true,
  enabled: false,
  enrolledAt: null,
  recoveryCodesRemaining: 0,
};
const enabled = {
  available: true,
  enabled: true,
  enrolledAt: "2026-11-30T10:00:00.000Z",
  recoveryCodesRemaining: 4,
};
const enrollment = {
  secret: "JBSWY3DPEHPK3PXP",
  otpauthUrl: "otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP",
  expiresAt: "2026-12-01T12:00:00.000Z",
};

describe("MfaPanel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (mfaStatusAction as jest.Mock).mockResolvedValue({ ok: true, data: disabled });
    (startMfaEnrollmentAction as jest.Mock).mockResolvedValue({ ok: true, data: enrollment });
    (confirmMfaEnrollmentAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: ["abc-def", "ghi-jkl"],
    });
    (disableMfaAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
    (regenerateRecoveryCodesAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: ["new-code"],
    });
    (logoutAllAction as jest.Mock).mockResolvedValue({ ok: true, data: null });
  });

  it("shows the current status from the status action", async () => {
    render(<MfaPanel />);

    expect(await screen.findByTestId("mfa-status")).toHaveTextContent(
      "Two-factor authentication is off",
    );
    expect(screen.getByRole("button", { name: /set up two-factor authentication/i })).toBeEnabled();
  });

  it("hides MFA controls when the backend reports MFA unavailable", async () => {
    (mfaStatusAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { ...disabled, available: false },
    });

    render(<MfaPanel />);

    expect(await screen.findByTestId("mfa-status")).toHaveTextContent(
      "Two-factor authentication is unavailable",
    );
    expect(
      screen.queryByRole("button", { name: /set up two-factor authentication/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the generated secret after starting enrollment", async () => {
    const user = userEvent.setup();
    render(<MfaPanel />);
    await screen.findByTestId("mfa-status");

    await user.click(screen.getByRole("button", { name: /set up two-factor authentication/i }));

    expect(await screen.findByTestId("mfa-secret")).toHaveTextContent(enrollment.secret);
    expect(screen.getByTestId("mfa-otpauth")).toHaveTextContent(enrollment.otpauthUrl);
    expect(screen.getByTestId("mfa-code")).toBeInTheDocument();
  });

  it("confirms enrollment with a six-digit code and shows recovery codes once", async () => {
    const user = userEvent.setup();
    render(<MfaPanel />);
    await screen.findByTestId("mfa-status");
    await user.click(screen.getByRole("button", { name: /set up two-factor authentication/i }));
    await screen.findByTestId("mfa-code");

    await user.type(screen.getByTestId("mfa-code"), "123456");
    await user.click(screen.getByRole("button", { name: /confirm enrollment/i }));

    expect(confirmMfaEnrollmentAction).toHaveBeenCalledWith({ code: "123456" });
    expect(await screen.findByTestId("mfa-recovery-codes")).toHaveTextContent("abc-def");
    expect(screen.getByTestId("mfa-recovery-codes")).toHaveTextContent("ghi-jkl");
    expect(mfaStatusAction).toHaveBeenCalledTimes(2);
  });

  it("shows a validation error and hides recovery codes for an invalid code", async () => {
    (confirmMfaEnrollmentAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "VALIDATION", message: "Code must be 6 digits." },
    });
    const user = userEvent.setup();
    render(<MfaPanel />);
    await screen.findByTestId("mfa-status");
    await user.click(screen.getByRole("button", { name: /set up two-factor authentication/i }));
    await screen.findByTestId("mfa-code");

    await user.type(screen.getByTestId("mfa-code"), "123");
    await user.click(screen.getByRole("button", { name: /confirm enrollment/i }));

    expect(await screen.findByTestId("mfa-error")).toHaveTextContent("Code must be 6 digits.");
    expect(screen.queryByTestId("mfa-recovery-codes")).not.toBeInTheDocument();
    expect(confirmMfaEnrollmentAction).toHaveBeenCalledWith({ code: "123" });
  });

  it("disables MFA after verifying a code", async () => {
    (mfaStatusAction as jest.Mock).mockResolvedValue({ ok: true, data: enabled });
    const user = userEvent.setup();
    render(<MfaPanel />);
    await screen.findByTestId("mfa-status");

    await user.click(screen.getByRole("button", { name: /^disable$/i }));
    await user.type(await screen.findByTestId("mfa-code"), "654321");
    await user.click(screen.getByRole("button", { name: /confirm disable/i }));

    expect(disableMfaAction).toHaveBeenCalledWith({ code: "654321" });
    expect(mfaStatusAction).toHaveBeenCalledTimes(2);
  });

  it("regenerates recovery codes after verifying a code", async () => {
    (mfaStatusAction as jest.Mock).mockResolvedValue({ ok: true, data: enabled });
    const user = userEvent.setup();
    render(<MfaPanel />);
    await screen.findByTestId("mfa-status");

    await user.click(screen.getByRole("button", { name: /regenerate recovery codes/i }));
    await user.type(await screen.findByTestId("mfa-code"), "654321");
    await user.click(screen.getByRole("button", { name: /generate new codes/i }));

    expect(regenerateRecoveryCodesAction).toHaveBeenCalledWith({ code: "654321" });
    expect(await screen.findByTestId("mfa-recovery-codes")).toHaveTextContent("new-code");
  });

  it("logs out all devices only after a second confirmation", async () => {
    const user = userEvent.setup();
    render(<MfaPanel />);
    await screen.findByTestId("mfa-status");

    await user.click(screen.getByRole("button", { name: /log out all devices/i }));
    expect(logoutAllAction).not.toHaveBeenCalled();

    await user.click(screen.getByTestId("logout-all-confirm"));
    expect(logoutAllAction).toHaveBeenCalledTimes(1);
  });
});
