import { screen, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { useLogin } from "@/features/auth/client/use-login";
import { LoginFormContainer } from "@/features/auth/ui/containers/login-form-container";

jest.mock("@/features/auth/client/use-login", () => ({ useLogin: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(() => new URLSearchParams()),
}));

describe("LoginForm", () => {
  const push = jest.fn();
  const oauthChild = <div data-testid="mock-button">Login</div>;

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push });
    (useLogin as jest.Mock).mockReturnValue(jest.fn(async () => ({ ok: true, data: { id: 1 } })));
  });

  const renderForm = () => render(<LoginFormContainer>{oauthChild}</LoginFormContainer>);

  describe("Render", () => {
    it("Should render an email input field", () => {
      renderForm();
      expect(screen.getByTestId("email")).toBeInTheDocument();
    });
    it("Should render an password input field", () => {
      renderForm();
      expect(screen.getByTestId("password")).toBeInTheDocument();
    });
    it("Should render login button", () => {
      renderForm();
      expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument();
    });
    it("Should render forget password button", () => {
      renderForm();
      expect(screen.getByRole("button", { name: "Forget Password?" })).toBeInTheDocument();
    });
    it("Should render signup button", () => {
      renderForm();
      expect(screen.getByRole("button", { name: "Sign Up" })).toBeInTheDocument();
    });
    it("Should render OAuth Component", () => {
      renderForm();
      expect(screen.getByTestId("mock-button")).toBeInTheDocument();
    });
  });
  describe("Functionality", () => {
    it("should show error message if email format is wrong", async () => {
      renderForm();
      await userEvent.type(screen.getByTestId("email"), "example@");
      await userEvent.click(screen.getByRole("button", { name: "Login" }));
      await waitFor(() => {
        expect(screen.getByTestId("email-error")).toBeInTheDocument();
      });
    });
    it("should show error message if password format is wrong", async () => {
      renderForm();
      await userEvent.type(screen.getByTestId("password"), "123");
      await userEvent.click(screen.getByRole("button", { name: "Login" }));
      await waitFor(() => {
        expect(screen.getByTestId("password-error")).toBeInTheDocument();
      });
    });

    it("should go to signup page when click to Signup button", async () => {
      renderForm();
      await userEvent.click(screen.getByRole("button", { name: "Sign Up" }));
      await waitFor(() => {
        expect(push).toHaveBeenCalledWith("/signup");
      });
    });
    it("should go to forget password page when click to Forget Password button", async () => {
      renderForm();
      await userEvent.click(screen.getByRole("button", { name: "Forget Password?" }));
      await waitFor(() => {
        expect(push).toHaveBeenCalledWith("/forget-password");
      });
    });
  });
});
