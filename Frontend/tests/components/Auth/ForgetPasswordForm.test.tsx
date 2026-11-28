import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ForgetPasswordForm from "@/components/Auth/ForgetPasswordForm";
import { resetPassword } from "@/services/User";
import { toast } from "@/shared/ui/use-toast";

jest.mock("../../../services/User/index", () => ({
    resetPassword: jest.fn(),
}));

jest.mock("../../../shared/ui/use-toast", () => ({
    toast: jest.fn(),
}));

describe("EmailInputForm", () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it("renders the form and submits valid email", async () => {
        (resetPassword as jest.Mock).mockResolvedValue({
            status: "success",
            data: { message: "Check your email" },
        });
        render(<ForgetPasswordForm />);

        const emailInput = screen.getByLabelText("Email");
        const submitButton = screen.getByRole("button", { name: "Reset password" });

        await userEvent.type(emailInput, "test@example.com");
        await userEvent.click(submitButton);

        await waitFor(() => {
            expect(resetPassword).toHaveBeenCalledWith("test@example.com");
        });
        expect(toast).toHaveBeenCalledWith(
            expect.objectContaining({ title: "Reset Password", description: "Check your email" })
        );
    });

    it("does not submit the form when email is invalid", async () => {
        render(<ForgetPasswordForm />);

        const emailInput = screen.getByLabelText("Email");
        const submitButton = screen.getByRole("button", { name: "Reset password" });

        await userEvent.type(emailInput, "invalid-email");
        await userEvent.click(submitButton);

        expect(resetPassword).not.toHaveBeenCalled();
        expect(toast).not.toHaveBeenCalled();
    });
});
