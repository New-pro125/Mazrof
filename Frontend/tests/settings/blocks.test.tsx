import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { useOtpStore } from "@/features/auth";
import { SettingsContainer, SettingsProvider, type SettingsSnapshot } from "@/features/settings";
import { unblockUserAction } from "@/features/settings/actions/blocks";

jest.mock("@/features/settings/actions/profile", () => ({ updateProfileAction: jest.fn() }));
jest.mock("@/features/settings/actions/privacy", () => ({ updatePrivacyAction: jest.fn() }));
jest.mock("@/features/settings/actions/storage", () => ({ updateStorageAction: jest.fn() }));
jest.mock("@/features/settings/actions/blocks", () => ({
  blockUserAction: jest.fn(),
  unblockUserAction: jest.fn(),
}));
jest.mock("@/features/settings/actions/sessions", () => ({ revokeSessionAction: jest.fn() }));
jest.mock("@/features/settings/actions/avatar", () => ({
  setAvatarAction: jest.fn(),
  clearAvatarAction: jest.fn(),
  uploadAvatarAction: jest.fn(),
}));
jest.mock("@/features/settings/actions/email-change", () => ({
  requestEmailChangeAction: jest.fn(),
  verifyEmailChangeAction: jest.fn(),
}));
jest.mock("@/features/auth", () => ({
  useOtpStore: jest.fn(),
  mfaStatusAction: jest.fn(async () => ({
    ok: true,
    data: { available: true, enabled: false, enrolledAt: null, recoveryCodesRemaining: 0 },
  })),
  startMfaEnrollmentAction: jest.fn(),
  confirmMfaEnrollmentAction: jest.fn(),
  disableMfaAction: jest.fn(),
  regenerateRecoveryCodesAction: jest.fn(),
  logoutAllAction: jest.fn(),
}));
jest.mock("@/features/notifications/actions/targets", () => ({
  createTargetAction: jest.fn(),
  getCapabilitiesAction: jest.fn(),
  listTargetsAction: jest.fn(async () => ({ ok: true, data: [] })),
  revokeTargetAction: jest.fn(),
}));
jest.mock("@/features/e2ee", () => ({ E2eeStatus: () => null }));

const snapshot: SettingsSnapshot = {
  viewer: {
    id: "u1",
    email: "user@example.com",
    displayName: "User",
    username: null,
    bio: null,
    phone: null,
    avatarKey: null,
    avatarUrl: null,
    avatarUrlExpiresAt: null,
    pendingEmail: null,
    emailVerifiedAt: null,
  },
  privacy: {
    profilePhotoVisibility: "everyone",
    lastSeenVisibility: "everyone",
    storiesVisibility: "everyone",
    readReceiptsEnabled: true,
  },
  blockedUsers: [
    {
      id: "u2",
      username: "blocked",
      displayName: "Blocked",
      avatarKey: null,
      blockedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  sessions: [],
  storage: { autoDownloadSizeLimit: 50, maxLimitFileSize: 50 },
};

function renderContainer() {
  return render(
    <SettingsProvider initial={snapshot}>
      <SettingsContainer />
    </SettingsProvider>,
  );
}

describe("blocked users", () => {
  beforeEach(() => {
    (useOtpStore as unknown as jest.Mock).mockImplementation(
      (selector?: (state: unknown) => unknown) =>
        selector ? selector({ setOTPContext: jest.fn() }) : {},
    );
  });

  afterEach(() => jest.clearAllMocks());

  it("renders the blocked user's name, username and block date", () => {
    renderContainer();

    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByText("@blocked")).toBeInTheDocument();
    expect(screen.getByText("2026-01-01T00:00:00.000Z")).toBeInTheDocument();
  });

  it("does not remove a row when unblock fails through the container", async () => {
    (unblockUserAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Failed" },
    });

    renderContainer();

    await userEvent.click(screen.getByRole("button", { name: /unblock/i }));

    await waitFor(() => expect(unblockUserAction).toHaveBeenCalledWith("u2"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed");
    expect(screen.getByText("Blocked")).toBeInTheDocument();
  });

  it("disables the unblock button while the action is pending", async () => {
    let resolveAction: (result: { ok: true; data: null }) => void = () => undefined;
    (unblockUserAction as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveAction = resolve;
        }),
    );

    renderContainer();

    await userEvent.click(screen.getByRole("button", { name: /unblock/i }));

    await waitFor(() => expect(unblockUserAction).toHaveBeenCalledWith("u2"));
    expect(screen.getByRole("button", { name: /unblock/i })).toBeDisabled();

    resolveAction({ ok: true, data: null });
    await waitFor(() => expect(screen.queryByText("Blocked")).not.toBeInTheDocument());
  });
});
