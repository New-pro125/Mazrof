import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  ForgetPasswordContainer,
  LoginFormContainer,
  Oauth,
  ResetPasswordContainer,
  SignUpFormContainer,
} from "@/features/auth";
import { useLogin } from "@/features/auth/client/use-login";
import { usePasswordReset } from "@/features/auth/client/use-password-reset";
import { useRegister } from "@/features/auth/client/use-register";

jest.mock("server-only", () => ({}), { virtual: true });
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(() => ({ push: jest.fn() })),
  useSearchParams: jest.fn(() => new URLSearchParams("token=t&id=1")),
}));
jest.mock("@/features/auth/client/use-login", () => ({ useLogin: jest.fn() }));
jest.mock("@/features/auth/client/use-register", () => ({ useRegister: jest.fn() }));
jest.mock("@/features/auth/client/use-password-reset", () => ({ usePasswordReset: jest.fn() }));
jest.mock("@/shared/client/keys", () => ({
  generateKeyPair: jest.fn(async () => ({ publicKey: "pub", privateKey: "priv" })),
}));
jest.mock("@/shared/ui/use-toast", () => ({ toast: jest.fn() }));

describe("auth UI characterization (DOM must not change)", () => {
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

  beforeEach(() => {
    jest.clearAllMocks();
    (useLogin as jest.Mock).mockReturnValue(jest.fn(async () => ({ ok: true, data: user })));
    (useRegister as jest.Mock).mockReturnValue(jest.fn(async () => ({ ok: true, data: user })));
    (usePasswordReset as jest.Mock).mockReturnValue({
      forgot: jest.fn(async () => ({ ok: true, data: "sent" })),
      reset: jest.fn(async () => ({ ok: true, data: "Password updated" })),
    });
  });

  it("login exposes the same controls, labels and oauth children", () => {
    render(
      <LoginFormContainer>
        <Oauth operation="Login" />
      </LoginFormContainer>,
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
      <SignUpFormContainer>
        <Oauth operation="Sign up" />
      </SignUpFormContainer>,
    );
    for (const id of ["name", "username", "email", "password", "repeatPassword"]) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });

  it("password forms expose the same buttons", () => {
    render(<ForgetPasswordContainer />);
    expect(screen.getByRole("button", { name: "Reset password" })).toBeInTheDocument();
    render(<ResetPasswordContainer />);
    expect(screen.getByRole("button", { name: "Update Password" })).toBeInTheDocument();
  });

  it("login validation still renders the same error text", async () => {
    render(
      <LoginFormContainer>
        <Oauth operation="Login" />
      </LoginFormContainer>,
    );
    await userEvent.type(screen.getByTestId("email"), "example@");
    await userEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(await screen.findByTestId("email-error")).toBeInTheDocument();
  });
});
