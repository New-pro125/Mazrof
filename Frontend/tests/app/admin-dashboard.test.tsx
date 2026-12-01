import { notFound } from "next/navigation";

import AdminDashboardPage from "@/app/admin-dashboard/page";

jest.mock("next/navigation", () => ({ notFound: jest.fn() }));

describe("Admin dashboard route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns not found instead of rendering the admin dashboard", async () => {
    const notFoundMock = notFound as unknown as jest.Mock;
    notFoundMock.mockImplementation(() => {
      throw new Error("NEXT_NOT_FOUND");
    });

    await expect(AdminDashboardPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });
});
