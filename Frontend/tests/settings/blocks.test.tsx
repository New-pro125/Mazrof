import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { unblockUserAction } from "@/features/settings/actions/blocks";
import { BlockedUsers } from "@/features/settings/ui/components/blocked-users";

jest.mock("@/features/settings/actions/blocks", () => ({
  blockUserAction: jest.fn(),
  unblockUserAction: jest.fn(),
}));

const blockedUsers = [
  {
    id: "u2",
    username: "blocked",
    displayName: "Blocked",
    avatarKey: null,
    blockedAt: "2026-01-01T00:00:00.000Z",
  },
];

describe("blocked users", () => {
  afterEach(() => jest.clearAllMocks());

  it("renders the blocked user's name, username and block date", () => {
    render(<BlockedUsers blockedUsers={blockedUsers} onUnblock={jest.fn()} />);

    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByText("@blocked")).toBeInTheDocument();
    expect(screen.getByText("2026-01-01T00:00:00.000Z")).toBeInTheDocument();
  });

  it("does not remove a row when unblock fails", async () => {
    (unblockUserAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Failed" },
    });
    const onRemove = jest.fn();

    render(
      <BlockedUsers
        blockedUsers={blockedUsers}
        onUnblock={async (id) => {
          const result = await unblockUserAction(id);
          if (result.ok) onRemove(id);
        }}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /unblock/i }));

    await waitFor(() => expect(unblockUserAction).toHaveBeenCalledWith("u2"));
    expect(onRemove).not.toHaveBeenCalled();
  });

  it("passes the blocked user id to the unblock callback", async () => {
    const onUnblock = jest.fn();
    render(<BlockedUsers blockedUsers={blockedUsers} onUnblock={onUnblock} />);

    await userEvent.click(screen.getByRole("button", { name: /unblock/i }));

    expect(onUnblock).toHaveBeenCalledWith("u2");
  });
});
