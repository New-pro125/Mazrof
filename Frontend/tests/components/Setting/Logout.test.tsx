import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRouter } from "next/navigation";

import { Logout } from "@/components/Settings/Logout";
import { logoutAction } from "@/features/auth";
import { useSettingsPageType } from "@/store/settings";

// Mock external dependencies
jest.mock("next/navigation", () => ({
    useRouter: jest.fn(),
}));

jest.mock("@/features/auth", () => ({
    logoutAction: jest.fn(),
}));

jest.mock("../../../store/settings", () => ({
    useSettingsPageType: jest.fn(),
}));


describe("Logout Component", () => {
    const mockPush = jest.fn();
    const mockSetPageName = jest.fn();

    beforeEach(() => {
        (useRouter as jest.Mock).mockReturnValue({ push: mockPush });

        (useSettingsPageType as unknown as jest.Mock).mockReturnValue({
            setPageName: mockSetPageName,
        });

        jest.clearAllMocks();
    });

    test("renders the Logout button with a tooltip", () => {
        render(<Logout />);
        expect(screen.getByRole("button")).toBeInTheDocument();
    });

   
    test("displays 'Loading...' when logout is in progress", async () => {
        (logoutAction as jest.Mock).mockImplementationOnce(
            () => new Promise((resolve) => setTimeout(resolve, 100))
        );

        render(<Logout />);
        const tooltipTrigger = screen.getByRole("button");

       
        await userEvent.hover(tooltipTrigger);

      
        const logoutButton = (await screen.findAllByText("Logout"))[0];

        
        await userEvent.click(logoutButton);

      
        expect((await screen.findAllByText("Loading..."))[0]).toBeInTheDocument();
    });
});