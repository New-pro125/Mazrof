import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ChannelSettings from "../../../components/Channels/ChannelSettings";
import { updateChannelSettings } from "../../../services/Channel";

// Mock dependencies
jest.mock("../../../services/Channel", () => ({
    updateChannelSettings: jest.fn(),
}));

jest.mock("../../../shared/ui/use-toast", () => ({
    toast: jest.fn(),
}));

jest.mock("../../../utils/inputMessage", () => ({
    convertToBase64: jest.fn((_file, callback) => callback("base64-image", null)),
}));

jest.mock("react-hook-form", () => {
    const actual = jest.requireActual("react-hook-form");
    return {
        ...actual,
        useForm: (config: any) =>
            actual.useForm({
                ...config,
                defaultValues: {
                    ...config.defaultValues,
                    image: new File(["image"], "channel.png", { type: "image/png" }),
                },
            }),
    };
});

// Mock ResizeObserver
class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}

global.ResizeObserver = ResizeObserverMock;

describe("ChannelSettingsDialog", () => {
    const defaultProps = {
        channelId: 1,
        isOpen: true,
        canAddComments: true,
        privacy: true,
        name: "Test Channel",
        imageURL: "/channel.png",
        onClose: jest.fn(),
    };

    beforeEach(() => {
        jest.clearAllMocks();
        Object.defineProperty(URL, "createObjectURL", {
            configurable: true,
            value: jest.fn(() => "blob:channel-image"),
        });
    });

    const renderDialog = (props = defaultProps) => render(<ChannelSettings {...props} />);

    it("renders the channel settings dialog when open", () => {
        renderDialog();

        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Channel Settings" })).toBeInTheDocument();
    });

    it("doesn't render the dialog when isOpen is false", () => {
        renderDialog({ ...defaultProps, isOpen: false });

        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("renders form fields with default values", () => {
        renderDialog();

        // Check channel name
        expect(screen.getByRole("textbox")).toHaveValue(defaultProps.name);

        // Check privacy options
        const publicRadio = screen.getByRole("radio", { name: "Public" });
        const privateRadio = screen.getByRole("radio", { name: "Private" });
        expect(publicRadio).toBeInTheDocument();
        expect(privateRadio).toBeInTheDocument();
        expect(publicRadio).toBeChecked();

        // Check ability to comment options
        const allowCommentsRadio = screen.getByRole("radio", { name: "Allow Comments" });
        const noCommentsRadio = screen.getByRole("radio", { name: "No Comments" });
        expect(allowCommentsRadio).toBeInTheDocument();
        expect(noCommentsRadio).toBeInTheDocument();
        expect(allowCommentsRadio).toBeChecked();
    });

    it("handles form submission successfully", async () => {
        (updateChannelSettings as jest.Mock).mockResolvedValue({ status: "success", data: {} });

        renderDialog();

        // Change the available settings
        await userEvent.click(screen.getByRole("radio", { name: "Private" }));
        await userEvent.click(screen.getByRole("radio", { name: "No Comments" }));

        await userEvent.click(screen.getByRole("button", { name: "Save Settings" }));

        await waitFor(() => {
            expect(updateChannelSettings).toHaveBeenCalledWith(defaultProps.channelId, {
                name: defaultProps.name,
                privacy: false,
                imageURL: "base64-image",
                canAddComments: false,
            });
        });
        await waitFor(() => {
            expect(defaultProps.onClose).toHaveBeenCalled();
        });
    });

    it("handles form submission failure", async () => {
        const errorMessage = "Failed to update channel settings";
        (updateChannelSettings as jest.Mock).mockResolvedValue({
            status: "fail",
            message: errorMessage,
        });

        renderDialog();

        // Submit form without changing the settings
        await userEvent.click(screen.getByRole("button", { name: "Save Settings" }));

        await waitFor(() => {
            expect(updateChannelSettings).toHaveBeenCalledWith(defaultProps.channelId, {
                name: defaultProps.name,
                privacy: true,
                imageURL: "base64-image",
                canAddComments: true,
            });
        });
        await waitFor(() => {
            expect(screen.getByText(errorMessage)).toBeInTheDocument();
        });
        await waitFor(() => {
            expect(defaultProps.onClose).not.toHaveBeenCalled();
        });
    });

    it("handles unexpected errors during submission", async () => {
        (updateChannelSettings as jest.Mock).mockRejectedValue(new Error("Network error"));

        renderDialog();

        await userEvent.click(screen.getByRole("button", { name: "Save Settings" }));

        await waitFor(() => {
            expect(
                screen.getByText(
                    "An unexpected error occurred: Error: Network error. Please try again later."
                )
            ).toBeInTheDocument();
        });
        await waitFor(() => {
            expect(defaultProps.onClose).not.toHaveBeenCalled();
        });
    });

    it("closes dialog when cancel is clicked", async () => {
        renderDialog();

        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

        expect(defaultProps.onClose).toHaveBeenCalled();
    });
});
