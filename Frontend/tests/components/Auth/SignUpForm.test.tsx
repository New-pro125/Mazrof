import { screen, render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { useRegister } from "@/features/auth/client/use-register";
import { SignUpFormContainer } from "@/features/auth/ui/containers/signup-form-container";

jest.mock("@/features/auth/client/use-register", () => ({ useRegister: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
}));

describe("SignUpForm", () => {
  const push = jest.fn();
  const oauthChild = <div data-testid="mock-button">Sign up</div>;

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ push });
    (useRegister as jest.Mock).mockReturnValue(
      jest.fn(async () => ({ ok: true, data: { id: 1 } })),
    );
  });

  const renderForm = () => render(<SignUpFormContainer>{oauthChild}</SignUpFormContainer>);

  describe("Render", () => {
    it("Should render name input field", () => {
      renderForm();
      expect(screen.getByTestId("name")).toBeInTheDocument();
    });

    it("Should render username input field", () => {
      renderForm();
      expect(screen.getByTestId("username")).toBeInTheDocument();
    });

    it("Should render email input field", () => {
      renderForm();
      expect(screen.getByTestId("email")).toBeInTheDocument();
    });

    it("Should render password input field", () => {
      renderForm();
      expect(screen.getByTestId("password")).toBeInTheDocument();
    });

    it("Should render repeat password input field", () => {
      renderForm();
      expect(screen.getByTestId("repeatPassword")).toBeInTheDocument();
    });

    it("Should render create account button", () => {
      renderForm();
      expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    });

    it("Should render log in link", () => {
      renderForm();
      expect(screen.getByText("Log in")).toBeInTheDocument();
    });

    it("Should render OAuth component", () => {
      renderForm();
      expect(screen.getByTestId("mock-button")).toBeInTheDocument();
    });
  });

  describe("Functionality", () => {
    it("Should show error message if email is invalid", async () => {
      renderForm();

      await userEvent.type(screen.getByTestId("name"), "ahmed");
      await userEvent.type(screen.getByTestId("username"), "ahmed06553");
      await userEvent.type(screen.getByTestId("email"), "invalid-email");
      await userEvent.click(screen.getByTestId("submit"));

      await waitFor(() => {
        expect(screen.getByText("Email is invalid")).toBeInTheDocument();
      });
    });

    it("Should show error message if passwords do not match", async () => {
      renderForm();

      await userEvent.type(screen.getByTestId("name"), "ahmed");
      await userEvent.type(screen.getByTestId("username"), "sdsddfdsg");
      await userEvent.type(screen.getByTestId("email"), "test@example.com");
      await userEvent.type(screen.getByTestId("password"), "Valid@123456");
      await userEvent.type(screen.getByTestId("repeatPassword"), "Valid@123334");
      await userEvent.type(screen.getByTestId("PhoneNumber"), "+201090423433");
      await userEvent.click(screen.getByRole("button", { name: "Create account" }));

      await waitFor(() => {
        expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
      });
    });

    it("Should redirect to login page on clicking Log in link", async () => {
      renderForm();

      await userEvent.click(screen.getByText("Log in"));

      await waitFor(() => {
        expect(push).toHaveBeenCalledWith("/login");
      });
    });
  });
});
