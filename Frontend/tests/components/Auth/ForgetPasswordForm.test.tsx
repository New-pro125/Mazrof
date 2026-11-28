import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { usePasswordReset } from "@/features/auth/client/use-password-reset";
import { ForgetPasswordContainer } from "@/features/auth/ui/containers/forget-password-container";
import { toast } from "@/shared/ui/use-toast";

jest.mock("@/features/auth/client/use-password-reset", () => ({
  usePasswordReset: jest.fn(),
}));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
}));
jest.mock("@/shared/ui/use-toast", () => ({
  toast: jest.fn(),
}));

describe("ForgetPasswordForm", () => {
  const forgot = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push: jest.fn() });
    (usePasswordReset as jest.Mock).mockReturnValue({ forgot, reset: jest.fn() });
  });

  it("renders the form and submits valid email", async () => {
    forgot.mockResolvedValue({ ok: true, data: "Check your email" });
    render(<ForgetPasswordContainer />);

    const emailInput = screen.getByLabelText("Email");
    const submitButton = screen.getByRole("button", { name: "Reset password" });

    await userEvent.type(emailInput, "test@example.com");
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(forgot).toHaveBeenCalledWith("test@example.com");
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Reset Password", description: "Check your email" }),
    );
  });

  it("does not submit the form when email is invalid", async () => {
    render(<ForgetPasswordContainer />);

    const emailInput = screen.getByLabelText("Email");
    const submitButton = screen.getByRole("button", { name: "Reset password" });

    await userEvent.type(emailInput, "invalid-email");
    await userEvent.click(submitButton);

    await waitFor(() => {
      expect(forgot).not.toHaveBeenCalled();
    });
    expect(toast).not.toHaveBeenCalled();
  });
});
