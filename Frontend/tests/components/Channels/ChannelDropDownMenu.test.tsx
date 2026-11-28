import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import ChannelDropDownMenu from "../../../components/Channels/ChannelDropDownMenu";
import { joinChannel } from "../../../services/Channel";
import { toast } from "../../../shared/ui/use-toast";

// Mock the dependencies
jest.mock("../../../services/Channel", () => ({
    joinChannel: jest.fn(),
}));

jest.mock("../../../shared/ui/use-toast", () => ({
    toast: jest.fn(),
}));

// Mock the dialog components
jest.mock("../../../components/Channels/AddSubscriber", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) =>
        isOpen ? <div role="dialog">Add Subscriber Dialog</div> : null,
}));

jest.mock("../../../components/Channels/ChannelSettings", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) =>
        isOpen ? <div role="dialog">Channel Settings Dialog</div> : null,
}));

jest.mock("../../../components/Channels/DeleteChannel", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) =>
        isOpen ? <div role="dialog">Delete Channel Dialog</div> : null,
}));

jest.mock("../../../components/Channels/EditMember", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) =>
        isOpen ? <div role="dialog">Edit Member Dialog</div> : null,
}));

jest.mock("../../../components/Channels/LeaveChannel", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) =>
        isOpen ? <div role="dialog">Leave Channel Dialog</div> : null,
}));

jest.mock("../../../components/Channels/DeleteMember", () => ({
    __esModule: true,
    default: ({ isOpen }: { isOpen: boolean }) =>
        isOpen ? <div role="dialog">Delete Member Dialog</div> : null,
}));

describe("ChannelDropDownMenu", () => {
    const defaultProps = {
        myRole: "admin" as const,
        name: "Test Channel",
        imageURL: "/channel.png",
        channelId: 1,
        inviteLink: "https://example.com/invite/123",
        canAddComments: true,
        privacy: true,
    };

    const visitorProps = { ...defaultProps, myRole: "none" as const };

    beforeEach(() => {
        jest.clearAllMocks();
    });

    const renderMenu = (props: typeof defaultProps | typeof visitorProps = defaultProps) => {
        render(<ChannelDropDownMenu {...props} />);
        return { trigger: screen.getByRole("button") };
    };

    it("renders the dropdown menu trigger", () => {
        const { trigger } = renderMenu();
        expect(trigger).toBeInTheDocument();
    });

    it("shows menu items when clicked", async () => {
        const { trigger } = renderMenu();

        await userEvent.click(trigger);

        expect(screen.getByText("Add Subscriber")).toBeInTheDocument();
        expect(screen.getByText("Edit Member")).toBeInTheDocument();
        expect(screen.getByText("Delete Member")).toBeInTheDocument();
        expect(screen.getByText("Settings")).toBeInTheDocument();
        expect(screen.getByText("DeleteChannel")).toBeInTheDocument();
        expect(screen.getByText("Leave Channel")).toBeInTheDocument();
        expect(screen.getByText("Forward Message")).toBeInTheDocument();
    });

    it("opens the Add Subscriber dialog when clicking Add Subscriber", async () => {
        const { trigger } = renderMenu();

        await userEvent.click(trigger);
        await userEvent.click(screen.getByText("Add Subscriber"));

        await waitFor(() => {
            expect(screen.getByRole("dialog")).toBeInTheDocument();
        });
        await waitFor(() => {
            expect(screen.getByText("Add Subscriber Dialog")).toBeInTheDocument();
        });
    });

    it("opens Settings dialog when clicking Settings", async () => {
        const { trigger } = renderMenu();

        await userEvent.click(trigger);
        await userEvent.click(screen.getByText("Settings"));

        await waitFor(() => {
            expect(screen.getByRole("dialog")).toBeInTheDocument();
        });
        await waitFor(() => {
            expect(screen.getByText("Channel Settings Dialog")).toBeInTheDocument();
        });
    });

    it("opens Delete Channel dialog when clicking DeleteChannel", async () => {
        const { trigger } = renderMenu();

        await userEvent.click(trigger);
        await userEvent.click(screen.getByText("DeleteChannel"));

        await waitFor(() => {
            expect(screen.getByRole("dialog")).toBeInTheDocument();
        });
        await waitFor(() => {
            expect(screen.getByText("Delete Channel Dialog")).toBeInTheDocument();
        });
    });

    describe("Join Channel functionality", () => {
        it("handles successful channel join", async () => {
            (joinChannel as jest.Mock).mockResolvedValue({ status: "success" });

            const { trigger } = renderMenu(visitorProps);
            await userEvent.click(trigger);
            await userEvent.click(screen.getByText("Join Channel"));

            await waitFor(() => {
                expect(joinChannel).toHaveBeenCalledWith({ token: visitorProps.inviteLink });
            });
            await waitFor(() => {
                expect(toast).toHaveBeenCalledWith({
                    title: "Joined Successfully",
                    description: "You have successfully joined the channel.",
                    duration: 5000,
                });
            });
        });

        it("handles failed channel join", async () => {
            const errorMessage = "Failed to join channel";
            (joinChannel as jest.Mock).mockResolvedValue({
                status: "fail",
                message: errorMessage,
            });

            const { trigger } = renderMenu(visitorProps);
            await userEvent.click(trigger);
            await userEvent.click(screen.getByText("Join Channel"));

            await waitFor(() => {
                expect(joinChannel).toHaveBeenCalledWith({ token: visitorProps.inviteLink });
            });
            await waitFor(() => {
                expect(toast).toHaveBeenCalledWith({
                    title: "Error Joining Channel",
                    description: errorMessage,
                    duration: 5000,
                });
            });
        });

        it("handles unexpected errors", async () => {
            (joinChannel as jest.Mock).mockRejectedValue(new Error("Unexpected error"));

            const { trigger } = renderMenu(visitorProps);
            await userEvent.click(trigger);
            await userEvent.click(screen.getByText("Join Channel"));

            await waitFor(() => {
                expect(toast).toHaveBeenCalledWith({
                    title: "Unexpected Error",
                    description: "An unexpected error occurred. Please try again.",
                    duration: 5000,
                });
            });
        });
    });
});
