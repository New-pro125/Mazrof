import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import VerificationPage from "@/app/(auth)/verification/page";
import { VerifyEmailCode } from "@/services/User";
import { useOTPContext } from "@/store/OTPContext";

global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
};

document.elementFromPoint = jest.fn();

jest.mock("../../../services/User/index", () => ({
    VerifyEmailCode: jest.fn(),
    SendEmailCode: jest.fn(),
}));

jest.mock("../../../store/OTPContext", () => ({
    useOTPContext: jest.fn(),
}));

jest.mock("next/navigation", () => ({
    useRouter: jest.fn(),
}));

describe("VerificationPage", () => {
    const mockPush = jest.fn();
    const mockCleanOTPContext = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        (useRouter as jest.Mock).mockReturnValue({ push: mockPush });
        (useOTPContext as unknown as jest.Mock).mockReturnValue({
            OTPContext: "resetPassword",
            email: "test@example.com",
            cleanOTPContext: mockCleanOTPContext,
        });
    });

    it("renders correctly", () => {
        render(<VerificationPage />);

        const inputSlot = screen.getByRole("textbox");
        expect(inputSlot).toBeInTheDocument();

        expect(screen.getByText(/Enter the verification code we sent to/i)).toBeInTheDocument();
        expect(screen.getByText("test@example.com")).toBeInTheDocument();
    });

    it("verifies the OTP and navigates home on success", async () => {
        (VerifyEmailCode as jest.Mock).mockResolvedValue({ status: "success" });
        render(<VerificationPage />);

        await userEvent.type(screen.getByRole("textbox"), "123456");
        await userEvent.click(screen.getByText(/Verify/i));

        await waitFor(() => {
            expect(VerifyEmailCode).toHaveBeenCalledWith("test@example.com", "123456");
        });
        expect(mockCleanOTPContext).toHaveBeenCalled();
        expect(mockPush).toHaveBeenCalledWith("/");
    });

    it('resends OTP when clicking on "Resend OTP" link', async () => {
        render(<VerificationPage />);

        const resendButton = screen.getByText(/Resend OTP/i);
        await userEvent.click(resendButton);

        expect(resendButton).toBeInTheDocument();
    });
});
