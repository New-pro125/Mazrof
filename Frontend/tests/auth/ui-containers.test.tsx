import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter, useSearchParams } from "next/navigation";

import { useOtpStore } from "@/features/auth/client/otp-store";
import { useLogin } from "@/features/auth/client/use-login";
import { useVerification } from "@/features/auth/client/use-verification";
import { LoginFormContainer } from "@/features/auth/ui/containers/login-form-container";
import { VerificationContainer } from "@/features/auth/ui/containers/verification-container";

jest.mock("@/features/auth/client/use-login", () => ({ useLogin: jest.fn() }));
jest.mock("@/features/auth/client/use-register", () => ({ useRegister: jest.fn() }));
jest.mock("@/features/auth/client/use-verification", () => ({ useVerification: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}));

describe("auth containers", () => {
  const push = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push });
    useOtpStore.getState().cleanOTPContext();
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
    (useVerification as jest.Mock).mockReturnValue({
      submit: jest.fn(async () => ({ ok: true, data: null })),
      resend: jest.fn(async () => ({ ok: true, data: null })),
    });
  });

  it("routes to /verification on an MFA challenge (Review Focus #2)", async () => {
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
    expect(push).toHaveBeenCalledWith("/verification");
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

  it("keeps OTP validation feedback in the root-error element", async () => {
    render(<VerificationContainer />);
    await userEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByTestId("root-error")).toHaveTextContent("OTP must be 6 digits.");
  });
});
