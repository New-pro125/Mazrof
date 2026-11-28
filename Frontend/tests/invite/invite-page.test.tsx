import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useParams, useRouter } from "next/navigation";

import InvitePage from "@/app/invite/[token]/page";

jest.mock("@/features/chat", () => {
  const { tokenInputSchema } = jest.requireActual("@/features/chat/contract/managed-chat.inputs");
  const joinByInvite = jest.fn();
  return {
    __mockJoinByInvite: joinByInvite,
    tokenInputSchema,
    useManagedChats: () => ({ joinByInvite }),
  };
});
jest.mock("next/navigation", () => ({
  useParams: jest.fn(),
  useRouter: jest.fn(),
}));

const { __mockJoinByInvite: mockJoin } = jest.requireMock("@/features/chat");
const mockPush = jest.fn();

describe("invite page", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useParams as jest.Mock).mockReturnValue({ token: "tok" });
    (useRouter as jest.Mock).mockReturnValue({ push: mockPush, replace: jest.fn() });
  });

  it("joins and navigates only on success", async () => {
    mockJoin.mockResolvedValue({ ok: true, data: { id: "chat" } });
    render(<InvitePage />);
    await userEvent.click(screen.getByRole("button", { name: "Join chat" }));
    expect(mockJoin).toHaveBeenCalledWith("tok");
    expect(mockPush).toHaveBeenCalledWith("/");
  });

  it("shows an error and does not navigate on failure", async () => {
    mockJoin.mockResolvedValue({
      ok: false,
      error: { code: "NOT_FOUND", message: "Invite expired" },
    });
    render(<InvitePage />);
    await userEvent.click(screen.getByRole("button", { name: "Join chat" }));
    expect(screen.getByText("Invite expired")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("rejects an empty token before calling the action", async () => {
    (useParams as jest.Mock).mockReturnValue({ token: "" });
    render(<InvitePage />);
    await userEvent.click(screen.getByRole("button", { name: "Join chat" }));
    expect(mockJoin).not.toHaveBeenCalled();
    expect(screen.getByText("Invalid invite link")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
