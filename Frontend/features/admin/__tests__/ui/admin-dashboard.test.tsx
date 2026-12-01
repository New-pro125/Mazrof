import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { GetUsers, GetGroups, FilterandRemovefilter, BanandUnban } from "@/features/admin";
import { clientFetch } from "@/shared/client/http";

import { AdminDashboard } from "../../ui/containers/admin-dashboard";

// Mocking services
jest.mock("@/shared/client/http", () => ({
  ...jest.requireActual("@/shared/client/http"),
  __esModule: true,
  clientFetch: jest.fn(),
}));
jest.mock("../../client/gateway", () => ({
  ...jest.requireActual("../../client/gateway"),
  GetUsers: jest.fn(),
  GetGroups: jest.fn(),
  FilterandRemovefilter: jest.fn(),
  BanandUnban: jest.fn(),
}));

describe("AdminDashboard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (GetUsers as jest.Mock).mockResolvedValue({ status: "success", data: { users: [] } });
    (GetGroups as jest.Mock).mockResolvedValue({ status: "success", data: { groups: [] } });
  });

  it("renders the AdminDashboard component", () => {
    render(<AdminDashboard />);
    expect(screen.getByText("Admin Dashboard")).toBeInTheDocument();
  });

  it("fetches and displays users and groups on mount", async () => {
    const mockUsers = [{ id: "1", username: "John", email: "john@example.com", status: true }];
    const mockGroups = [
      {
        id: "1",
        community: { name: "Group1", privacy: false },
        groupSize: 10,
        hasFilter: false,
      },
    ];

    (GetUsers as jest.Mock).mockResolvedValue({
      status: "success",
      data: { users: mockUsers },
    });
    (GetGroups as jest.Mock).mockResolvedValue({
      status: "success",
      data: { groups: mockGroups },
    });

    render(<AdminDashboard />);

    await waitFor(() => {
      expect(screen.getByText("John")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "groups" } });

    await waitFor(() => {
      expect(screen.getByText("Group1")).toBeInTheDocument();
    });
  });

  it("filters and displays active users by default", async () => {
    const mockUsers = [
      { id: "1", username: "John", email: "john@example.com", status: true },
      { id: "2", username: "Doe", email: "doe@example.com", status: false },
    ];

    (GetUsers as jest.Mock).mockResolvedValue({
      status: "success",
      data: { users: mockUsers },
    });

    render(<AdminDashboard />);

    await waitFor(() => {
      expect(screen.getByText("John")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.queryByText("Doe")).not.toBeInTheDocument();
    });
  });

  it("bans a user and updates the UI", async () => {
    const mockUsers = [{ id: "1", username: "John", email: "john@example.com", status: true }];

    (GetUsers as jest.Mock).mockResolvedValue({
      status: "success",
      data: { users: mockUsers },
    });
    (BanandUnban as jest.Mock).mockResolvedValue({});

    render(<AdminDashboard />);

    await waitFor(() => {
      expect(screen.getByText("John")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Ban User"));

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "bannedUsers" } });

    await waitFor(() => {
      expect(screen.getByText("Unban User")).toBeInTheDocument();
    });
  });

  it("toggles group filter and updates the UI", async () => {
    const mockGroups = [
      {
        id: "1",
        community: { name: "Group1", privacy: false },
        groupSize: 10,
        hasFilter: false,
      },
    ];

    (GetGroups as jest.Mock).mockResolvedValue({
      status: "success",
      data: { groups: mockGroups },
    });
    (FilterandRemovefilter as jest.Mock).mockResolvedValue({});

    render(<AdminDashboard />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "groups" } });

    await waitFor(() => {
      expect(screen.getByText("Group1")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Apply Filter"));

    await waitFor(() => {
      expect(screen.getByText("Remove Filter")).toBeInTheDocument();
    });
  });

  it("uses the correct API path for users endpoint", async () => {
    const { GetUsers: gatewayGetUsers } = jest.requireActual(
      "@/features/admin",
    ) as typeof import("@/features/admin");
    // The component cases mock the gateway; restore the real function for the URL pin.
    (gatewayGetUsers as jest.Mock).mockImplementationOnce(
      jest.requireActual("../../client/gateway").GetUsers,
    );

    (clientFetch as jest.Mock).mockResolvedValueOnce({ users: [] });

    await gatewayGetUsers();

    expect(clientFetch).toHaveBeenCalledWith(
      "/api/v1/admins/users",
      expect.objectContaining({
        method: "GET",
        cache: "no-store",
      }),
    );
  });
});
