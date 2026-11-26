import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "react-hook-form";

import GroupSettings from "@/components/Groups/GroupSettings";
import { updateGroupSettings } from "@/services/Group";

// Mock the services
jest.mock("../../../services/Group");

jest.mock("../../../utils/inputMessage", () => ({
    convertToBase64: jest.fn((_file, callback) => callback("base64-image")),
}));

jest.mock("react-hook-form", () => ({
    useForm: jest.fn(),
    Controller: ({ render }: { render: (props: { field: object }) => React.ReactNode }) =>
        render({
            field: {
                name: "",
                value: false,
                onChange: jest.fn(),
                onBlur: jest.fn(),
            },
        }),
}));

// Mock the UI components
jest.mock("../../../components/ui/dialog", () => {
    const React = require("react") as typeof import("react");
    const CloseContext = React.createContext<((open: boolean) => void) | undefined>(undefined);
    return {
    Dialog: ({
        children,
        open,
        onOpenChange,
    }: {
        children: React.ReactNode;
        open: boolean;
        onOpenChange?: (open: boolean) => void;
    }) => (
        <CloseContext.Provider value={onOpenChange}>
            <div data-testid="dialog" data-open={open}>
                {children}
            </div>
        </CloseContext.Provider>
    ),
    DialogContent: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dialog-content">{children}</div>
    ),
    DialogHeader: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dialog-header">{children}</div>
    ),
    DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
    DialogFooter: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dialog-footer">{children}</div>
    ),
    DialogClose: ({ children }: { children: React.ReactNode }) => {
        const onOpenChange = React.useContext(CloseContext);
        return (
            <button data-testid="dialog-close" onClick={() => onOpenChange?.(false)}>
                {children}
            </button>
        );
    },
    DialogTrigger: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="dialog-trigger">{children}</div>
    ),
    };
});

jest.mock("../../../components/ui/radio-group", () => ({
    RadioGroup: ({ children }: { children: React.ReactNode }) => (
        <div data-testid="radio-group">{children}</div>
    ),
    RadioGroupItem: ({ id }: { id: string }) => <input type="radio" id={id} />,
}));

jest.mock("../../../components/ui/button", () => ({
    Button: ({
        children,
        onClick,
        type,
    }: {
        children: React.ReactNode;
        onClick?: () => void;
        type?: "button" | "submit" | "reset";
    }) => (
        <button onClick={onClick} type={type}>
            {children}
        </button>
    ),
}));

jest.mock("../../../components/ui/label", () => ({
    Label: ({ children, htmlFor }: { children: React.ReactNode; htmlFor: string }) => (
        <label htmlFor={htmlFor}>{children}</label>
    ),
}));

describe("GroupSettings", () => {
    const defaultProps = {
        groupId: 123,
        privacy: false,
        groupSize: 10,
        name: "Original Group",
        imageURL: "/images/group.png",
        isOpen: true,
        onClose: jest.fn(),
    };

    const validValues = {
        name: "Test Group",
        privacy: true,
        groupSize: 20,
        image: new File(["image"], "group.png", { type: "image/png" }),
    };

    const mockReset = jest.fn();

    const setupForm = (overrides: object = {}) => {
        (useForm as jest.Mock).mockReturnValue({
            control: {},
            watch: jest.fn((field?: string) => (field === "image" ? null : undefined)),
            reset: mockReset,
            handleSubmit: jest.fn((onValid) => (event?: React.SyntheticEvent) => {
                event?.preventDefault?.();
                return onValid(validValues);
            }),
            formState: { errors: {}, isSubmitting: false },
            ...overrides,
        });
    };

    beforeEach(() => {
        jest.clearAllMocks();
        setupForm();
        (updateGroupSettings as jest.Mock).mockResolvedValue({ status: "success" });
    });

    it("renders with initial values", () => {
        render(<GroupSettings {...defaultProps} />);
        expect(screen.getByTestId("dialog")).toHaveAttribute("data-open", "true");
        expect(screen.getByRole("button", { name: "Group Settings" })).toBeInTheDocument();
    });

    it("handles form submission with valid data", async () => {
        const user = userEvent.setup();
        render(<GroupSettings {...defaultProps} />);

        await user.click(screen.getByRole("button", { name: "Save Settings" }));

        await waitFor(() => {
            expect(updateGroupSettings).toHaveBeenCalledWith(123, {
                name: "Test Group",
                privacy: true,
                imageURL: "base64-image",
                groupSize: 20,
            });
        });
        expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it("displays validation errors for invalid input", () => {
        setupForm({ formState: { errors: { name: { message: "Group name is required." } } } });
        render(<GroupSettings {...defaultProps} />);

        expect(screen.getByText("Group name is required.")).toBeInTheDocument();
    });

    it("handles API error response", async () => {
        const user = userEvent.setup();
        (updateGroupSettings as jest.Mock).mockResolvedValue({
            status: "fail",
            message: "Failed to update settings",
        });

        render(<GroupSettings {...defaultProps} />);
        await user.click(screen.getByRole("button", { name: "Save Settings" }));

        await waitFor(() => {
            expect(screen.getByText("Failed to update settings")).toBeInTheDocument();
        });
    });

    it("handles unexpected errors", async () => {
        const user = userEvent.setup();
        (updateGroupSettings as jest.Mock).mockRejectedValue(new Error("Unexpected error"));

        render(<GroupSettings {...defaultProps} />);
        await user.click(screen.getByRole("button", { name: "Save Settings" }));

        await waitFor(() => {
            expect(screen.getByText(/an unexpected error occurred/i)).toBeInTheDocument();
        });
    });

    it("closes dialog when cancel is clicked", async () => {
        const user = userEvent.setup();
        render(<GroupSettings {...defaultProps} />);

        await user.click(screen.getByText(/cancel/i));
        expect(defaultProps.onClose).toHaveBeenCalled();
    });

    it("resets form on successful submission", async () => {
        const user = userEvent.setup();
        render(<GroupSettings {...defaultProps} />);

        await user.click(screen.getByRole("button", { name: "Save Settings" }));

        await waitFor(() => {
            expect(mockReset).toHaveBeenCalled();
        });
        await waitFor(() => {
            expect(defaultProps.onClose).toHaveBeenCalled();
        });
    });
});
