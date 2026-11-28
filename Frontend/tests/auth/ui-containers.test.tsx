import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter, useSearchParams } from "next/navigation";

import { useOtpStore } from "@/features/auth/client/otp-store";
import { useLogin } from "@/features/auth/client/use-login";
import { usePasswordReset } from "@/features/auth/client/use-password-reset";
import { useVerification } from "@/features/auth/client/use-verification";
import { ForgetPasswordContainer } from "@/features/auth/ui/containers/forget-password-container";
import { LoginFormContainer } from "@/features/auth/ui/containers/login-form-container";
import { VerificationContainer } from "@/features/auth/ui/containers/verification-container";
import { toast } from "@/shared/ui/use-toast";

jest.mock("@/features/auth/client/use-login", () => ({ useLogin: jest.fn() }));
jest.mock("@/features/auth/client/use-password-reset", () => ({ usePasswordReset: jest.fn() }));
jest.mock("@/features/auth/client/use-register", () => ({ useRegister: jest.fn() }));
jest.mock("@/features/auth/client/use-verification", () => ({ useVerification: jest.fn() }));
jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}));

const INVITE_NEXT = "/invite/tok";

describe("auth containers", () => {
  const push = jest.fn();
  const submitResetOtp = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push });
    useOtpStore.getState().cleanOTPContext();
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams(`next=${encodeURIComponent(INVITE_NEXT)}`),
    );
    (usePasswordReset as jest.Mock).mockReturnValue({
      forgot: jest.fn(async () => ({
        ok: true,
        data: "If the email is registered, a reset code has been sent.",
      })),
    });
    // jsdom lacks the password-manager badge probe used by input-otp on focus.
    document.elementFromPoint = jest.fn(() => null);
    submitResetOtp.mockResolvedValue({ ok: true, data: "reset-token-1234567890" });
    (useVerification as jest.Mock).mockReturnValue({
      submit: jest.fn(async () => ({ ok: true, data: null })),
      submitResetOtp,
      resend: jest.fn(async () => ({ ok: true, data: null })),
    });
  });

  it("routes to verification with a safe next on an MFA challenge", async () => {
    (useLogin as jest.Mock).mockReturnValue(
      jest.fn(async () => ({
        ok: true,
        data: { mfaRequired: true, challengeToken: "c", expiresAt: "e" },
      })),
    );
    render(
      <LoginFormContainer>
        <div data-testid="oauth-child" />
      </LoginFormContainer>,
    );
    expect(screen.getByTestId("email")).toBeInTheDocument();
    await userEvent.type(screen.getByTestId("email"), "a@b.test");
    await userEvent.type(screen.getByTestId("password"), "Valid@1234");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByTestId("oauth-child")).toBeInTheDocument();
    expect(push).toHaveBeenCalledWith(
      `/verification?challenge=c&next=${encodeURIComponent(INVITE_NEXT)}`,
    );
  });

  it("routes a successful login to the safe next", async () => {
    (useLogin as jest.Mock).mockReturnValue(
      jest.fn(async () => ({ ok: true, data: { id: "u1" } })),
    );
    render(
      <LoginFormContainer>
        <span />
      </LoginFormContainer>,
    );
    await userEvent.type(screen.getByTestId("email"), "a@b.test");
    await userEvent.type(screen.getByTestId("password"), "Valid@1234");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(push).toHaveBeenCalledWith(INVITE_NEXT);
  });

  it("renders the same root error element on failed login", async () => {
    (useLogin as jest.Mock).mockReturnValue(
      jest.fn(async () => ({
        ok: false,
        error: { code: "HTTP_ERROR", message: "Bad credentials" },
      })),
    );
    render(
      <LoginFormContainer>
        <span />
      </LoginFormContainer>,
    );
    await userEvent.type(screen.getByTestId("email"), "a@b.test");
    await userEvent.type(screen.getByTestId("password"), "Valid@1234");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByTestId("root-error")).toHaveTextContent("Bad credentials");
  });

  it("seeds an OAuth MFA challenge from ?challenge= (Review Focus #2)", async () => {
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams("challenge=challenge-token-1234567890"),
    );
    render(<VerificationContainer />);
    expect(useOtpStore.getState().OTPContext).toBe("mfa");
    expect(useOtpStore.getState().challengeToken).toBe("challenge-token-1234567890");
    expect(screen.getByRole("button", { name: "Verify" })).toBeInTheDocument();
  });

  it("routes a successful MFA verification to the safe next", async () => {
    (useSearchParams as jest.Mock).mockReturnValue(
      new URLSearchParams(`challenge=c&next=${encodeURIComponent(INVITE_NEXT)}`),
    );
    render(<VerificationContainer />);

    await userEvent.type(screen.getByRole("textbox"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith(INVITE_NEXT));
  });

  it("keeps OTP validation feedback in the root-error element", async () => {
    render(<VerificationContainer />);
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByTestId("root-error")).toHaveTextContent("OTP must be 6 digits.");
  });

  it("sets the reset OTP context and routes to /verification after a forgot request", async () => {
    render(<ForgetPasswordContainer />);
    await userEvent.type(screen.getByLabelText("Email"), "a@b.test");
    await userEvent.click(screen.getByRole("button", { name: "Reset password" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/verification"));
    expect(useOtpStore.getState().OTPContext).toBe("resetPassword");
    expect(useOtpStore.getState().email).toBe("a@b.test");
    expect(toast).toHaveBeenCalledWith({
      title: "Reset Password",
      description: "If the email is registered, a reset code has been sent.",
      duration: 5000,
    });
  });

  it("exchanges a reset OTP and routes to /reset-password with the encoded token", async () => {
    const token = "reset+token/1234567890";
    submitResetOtp.mockResolvedValue({ ok: true, data: token });
    useOtpStore.getState().setOTPContext("resetPassword", "a@b.test");
    render(<VerificationContainer />);

    await userEvent.type(screen.getByRole("textbox"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/reset-password?token=" + encodeURIComponent(token)),
    );
    expect(submitResetOtp).toHaveBeenCalledWith("123456");
    expect(useOtpStore.getState().OTPContext).toBe("");
  });

  it("keeps a failed reset OTP in the same root-error element", async () => {
    submitResetOtp.mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Invalid or expired code" },
    });
    useOtpStore.getState().setOTPContext("resetPassword", "a@b.test");
    render(<VerificationContainer />);

    await userEvent.type(screen.getByRole("textbox"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByTestId("root-error")).toHaveTextContent("Invalid or expired code");
    expect(push).not.toHaveBeenCalled();
  });

  it("surfaces a failed reset-code resend in the existing root-error element", async () => {
    const resend = jest.fn(async () => ({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Unable to resend code" },
    }));
    (useVerification as jest.Mock).mockReturnValue({
      submit: jest.fn(async () => ({ ok: true, data: null })),
      submitResetOtp,
      resend,
    });
    useOtpStore.getState().setOTPContext("resetPassword", "a@b.test");
    render(<VerificationContainer />);

    await userEvent.click(screen.getByRole("button", { name: "Resend OTP" }));

    expect(await screen.findByTestId("root-error")).toHaveTextContent("Unable to resend code");
    expect(resend).toHaveBeenCalledTimes(1);
  });
});
