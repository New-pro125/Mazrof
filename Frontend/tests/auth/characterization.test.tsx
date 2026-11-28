import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ForgetPasswordForm from "@/components/Auth/ForgetPasswordForm";
import LoginForm from "@/components/Auth/LoginForm";
import Oauth from "@/components/Auth/Oauth";
import ResetPasswordForm from "@/components/Auth/ResetPasswordForm";
import SignUpForm from "@/components/Auth/SignUpForm";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
  useSearchParams: jest.fn(() => new URLSearchParams("token=t&id=1")),
}));
jest.mock("../../services/User/index", () => ({
  LoginWithEmail: jest.fn(),
  SignupWithEmail: jest.fn(),
  SendEmailCode: jest.fn(),
  resetPassword: jest.fn(),
  changePassword: jest.fn(),
}));
jest.mock("../../shared/client/keys", () => ({
  generateKeyPair: jest.fn(async () => ({ publicKey: "pub", privateKey: "priv" })),
}));
jest.mock("../../shared/ui/use-toast", () => ({ toast: jest.fn() }));

describe("auth UI characterization (DOM must not change)", () => {
  it("login exposes the same controls, labels and oauth children", () => {
    render(
      <LoginForm>
        <Oauth operation="Login" />
      </LoginForm>
    );
    expect(screen.getByTestId("email")).toHaveAttribute("data-test", "login-email");
    expect(screen.getByTestId("password")).toHaveAttribute("data-test", "login-password");
    expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Forget Password?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign Up" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /in with Google/i })).toHaveAttribute(
      "data-test",
      "google-button",
    );
    expect(screen.getByRole("button", { name: /in with Github/i })).toHaveAttribute(
      "data-test",
      "github-button",
    );
  });

  it("signup exposes the same inputs and submit button", () => {
    render(
      <SignUpForm>
        <Oauth operation="Sign up" />
      </SignUpForm>
    );
    for (const id of ["name", "username", "email", "password", "repeatPassword"]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });

  it("password forms expose the same buttons", () => {
    render(<ForgetPasswordForm />);
    expect(screen.getByRole("button", { name: "Reset password" })).toBeInTheDocument();
    render(<ResetPasswordForm />);
    expect(screen.getByRole("button", { name: "Update Password" })).toBeInTheDocument();
  });

  it("login validation still renders the same error text", async () => {
    render(
      <LoginForm>
        <Oauth operation="Login" />
      </LoginForm>
    );
    await userEvent.type(screen.getByTestId("email"), "example@");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByTestId("email-error")).toBeInTheDocument();
  });
});
