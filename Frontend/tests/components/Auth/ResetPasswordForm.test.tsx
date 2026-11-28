import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter, useSearchParams } from "next/navigation";

import { usePasswordReset } from "@/features/auth/client/use-password-reset";
import { ResetPasswordContainer } from "@/features/auth/ui/containers/reset-password-container";
import { toast } from "@/shared/ui/use-toast";

jest.mock("@/features/auth/client/use-password-reset", () => ({
  usePasswordReset: jest.fn(),
}));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}));
jest.mock("@/shared/ui/use-toast", () => ({
  toast: jest.fn(),
}));

describe("ResetPasswordForm", () => {
  const push = jest.fn();
  const reset = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push });
    (useSearchParams as jest.Mock).mockReturnValue(new URLSearchParams("token=t&id=1"));
    (usePasswordReset as jest.Mock).mockReturnValue({ forgot: jest.fn(), reset });
    reset.mockResolvedValue({ ok: true, data: "Password updated" });
  });

  const renderForm = () => render(<ResetPasswordContainer />);

  it("renders all form elements correctly", () => {
    renderForm();

    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm Password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update Password" })).toBeInTheDocument();
  });

  it("displays validation error for short password", async () => {
    renderForm();

    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.type(screen.getByLabelText("Confirm Password"), "short");
    await userEvent.click(screen.getByRole("button", { name: "Update Password" }));

    expect(
      await screen.findByText("Password must be at least 8 characters long"),
    ).toBeInTheDocument();
  });

  it("displays validation error when passwords do not match", async () => {
    renderForm();

    await userEvent.type(screen.getByLabelText("Password"), "ValidPassword123");
    await userEvent.type(screen.getByLabelText("Confirm Password"), "OtherPassword123");
    await userEvent.click(screen.getByRole("button", { name: "Update Password" }));

    expect(await screen.findByText("Passwords do not match")).toBeInTheDocument();
  });

  it("submits form successfully with valid data", async () => {
    renderForm();

    await userEvent.type(screen.getByLabelText("Password"), "ValidPassword123");
    await userEvent.type(screen.getByLabelText("Confirm Password"), "ValidPassword123");
    await userEvent.click(screen.getByRole("button", { name: "Update Password" }));

    await waitFor(() => {
      expect(reset).toHaveBeenCalledWith("t", "ValidPassword123");
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "You have Now New password ",
        description: "Password updated",
      }),
    );
    await waitFor(
      () => {
        expect(push).toHaveBeenCalledWith("/login");
      },
      { timeout: 3000 },
    );
  });

  it("applies correct CSS classes to form elements", () => {
    renderForm();

    expect(screen.getByLabelText("Password")).toHaveClass("input-field");
    expect(screen.getByLabelText("Confirm Password")).toHaveClass("input-field");
    expect(screen.getByRole("button", { name: "Update Password" })).toHaveClass(
      "auth-buttons",
      "my-4",
      "bg-blue-950",
      "text-white",
    );
  });

  it("handles form submission prevention", () => {
    const preventDefault = jest.spyOn(Event.prototype, "preventDefault");
    renderForm();

    fireEvent.submit(screen.getByRole("form"));

    expect(preventDefault).toHaveBeenCalled();
    preventDefault.mockRestore();
  });

  it("validates noValidate attribute on form", () => {
    renderForm();
    expect(screen.getByRole("form")).toHaveAttribute("noValidate");
  });

  it("properly registers form fields with react-hook-form", () => {
    renderForm();

    expect(screen.getByLabelText("Password")).toHaveAttribute("name", "password");
    expect(screen.getByLabelText("Confirm Password")).toHaveAttribute("name", "confirmPassword");
  });
});
