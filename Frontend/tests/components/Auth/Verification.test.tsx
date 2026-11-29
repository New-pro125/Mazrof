import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter, useSearchParams } from "next/navigation";

import { useOtpStore } from "@/features/auth/client/otp-store";
import { useVerification } from "@/features/auth/client/use-verification";
import { VerificationContainer } from "@/features/auth/ui/containers/verification-container";
import { verifyEmailChangeAction } from "@/features/settings";

global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

document.elementFromPoint = jest.fn();

jest.mock("@/features/auth/client/use-verification", () => ({
  useVerification: jest.fn(),
}));
jest.mock("@/features/auth/client/otp-store", () => ({
  useOtpStore: jest.fn(),
}));
jest.mock("@/features/settings", () => ({ verifyEmailChangeAction: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}));

describe("VerificationPage", () => {
  const mockPush = jest.fn();
  const mockCleanOTPContext = jest.fn();
  const submit = jest.fn();
  const resend = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams());
    (useOtpStore as unknown as jest.Mock).mockReturnValue({
      OTPContext: "verifyAccount",
      email: "test@example.com",
      setOTPContext: jest.fn(),
      cleanOTPContext: mockCleanOTPContext,
    });
    (useVerification as jest.Mock).mockReturnValue({ submit, resend });
  });

  it("renders correctly", () => {
    render(<VerificationContainer />);

    expect(screen.getByRole("textbox")).toBeInTheDocument();
    expect(screen.getByText(/Enter the verification code we sent to/i)).toBeInTheDocument();
    expect(screen.getByText("test@example.com")).toBeInTheDocument();
  });

  it("verifies the OTP and navigates home on success", async () => {
    submit.mockResolvedValue({ ok: true, data: null });
    render(<VerificationContainer />);

    await userEvent.type(screen.getByRole("textbox"), "123456");
    await userEvent.click(screen.getByText(/Verify/i));

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith("123456");
    });
    expect(mockCleanOTPContext).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith("/");
  });

  it('resends OTP when clicking on "Resend OTP" link', async () => {
    resend.mockResolvedValue({ ok: true, data: null });
    render(<VerificationContainer />);

    const resendButton = screen.getByText(/Resend OTP/i);
    await userEvent.click(resendButton);

    expect(resendButton).toBeInTheDocument();
    expect(resend).toHaveBeenCalled();
  });

  it("verifies an email change through the injected verifier and redirects to login", async () => {
    (useOtpStore as unknown as jest.Mock).mockReturnValue({
      OTPContext: "changeEmail",
      email: "new@example.com",
      setOTPContext: jest.fn(),
      cleanOTPContext: mockCleanOTPContext,
    });
    (verifyEmailChangeAction as jest.Mock).mockResolvedValue({ ok: true, data: null });

    render(<VerificationContainer onVerifyEmailChange={verifyEmailChangeAction} />);

    await userEvent.type(screen.getByRole("textbox"), "123456");
    await userEvent.click(screen.getByText(/Verify/i));

    await waitFor(() => expect(verifyEmailChangeAction).toHaveBeenCalledWith("123456"));
    expect(submit).not.toHaveBeenCalled();
    expect(mockCleanOTPContext).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith("/login?emailChanged=1");
  });

  it("reports an unavailable email change when no verifier is injected", async () => {
    (useOtpStore as unknown as jest.Mock).mockReturnValue({
      OTPContext: "changeEmail",
      email: "new@example.com",
      setOTPContext: jest.fn(),
      cleanOTPContext: mockCleanOTPContext,
    });

    render(<VerificationContainer />);

    await userEvent.type(screen.getByRole("textbox"), "123456");
    await userEvent.click(screen.getByText(/Verify/i));

    expect(await screen.findByTestId("root-error")).toHaveTextContent(
      "Email change is unavailable.",
    );
    expect(verifyEmailChangeAction).not.toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
    expect(mockCleanOTPContext).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
