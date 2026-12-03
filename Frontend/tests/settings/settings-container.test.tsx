import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { useOtpStore } from "@/features/auth";
import {
  SettingsContainer,
  SettingsProvider,
  type PrivacySettings,
  type SettingsSnapshot,
} from "@/features/settings";
import { clearAvatarAction, uploadAvatarAction } from "@/features/settings/actions/avatar";
import { unblockUserAction } from "@/features/settings/actions/blocks";
import {
  requestEmailChangeAction,
  verifyEmailChangeAction,
} from "@/features/settings/actions/email-change";
import { updatePrivacyAction } from "@/features/settings/actions/privacy";
import { updateProfileAction } from "@/features/settings/actions/profile";
import { revokeSessionAction } from "@/features/settings/actions/sessions";
import { updateStorageAction } from "@/features/settings/actions/storage";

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

const mockOtpState = {
  OTPContext: "",
  email: "",
  challengeToken: null,
  setOTPContext: jest.fn(),
  cleanOTPContext: jest.fn(),
};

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
  blockedUsers: [],
  sessions: [],
  storage: { autoDownloadSizeLimit: 50, maxLimitFileSize: 50 },
};

const blockedAndSessionsSnapshot: SettingsSnapshot = {
  ...snapshot,
  blockedUsers: [
    {
      id: "u2",
      username: "blocked",
      displayName: "Blocked User",
      avatarKey: null,
      blockedAt: "2026-01-01T00:00:00.000Z",
    },
  ],
  sessions: [
    {
      id: "s1",
      deviceName: "Chrome on macOS",
      deviceType: "desktop",
      clientIp: "192.168.1.1",
      userAgent: "Mozilla/5.0",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastUsedAt: "2026-01-02T00:00:00.000Z",
      expiresAt: "2026-02-01T00:00:00.000Z",
      current: false,
    },
  ],
};

describe("SettingsContainer", () => {
  beforeEach(() => {
    (useOtpStore as unknown as jest.Mock).mockImplementation(
      (selector?: (state: typeof mockOtpState) => unknown) =>
        selector ? selector(mockOtpState) : mockOtpState,
    );
  });

  afterEach(() => jest.clearAllMocks());

  it("saves a profile change through the action and shows success", async () => {
    (updateProfileAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { ...snapshot.viewer, displayName: "Saved" },
    });

    render(
      <SettingsProvider initial={snapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    const input = screen.getByLabelText("Screen name");
    await userEvent.clear(input);
    await userEvent.type(input, "Saved");
    await userEvent.click(screen.getAllByRole("button", { name: /save/i })[0]);

    expect(updateProfileAction).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: "Saved" }),
    );
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("surfaces the bootstrap error and action errors in an alert", async () => {
    (updateProfileAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "INTERNAL", message: "Profile save failed" },
    });

    render(
      <SettingsProvider initial={snapshot} initialError="Settings could not be loaded.">
        <SettingsContainer />
      </SettingsProvider>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Settings could not be loaded.");

    await userEvent.click(screen.getAllByRole("button", { name: /save/i })[0]);

    expect(await screen.findByText("Profile save failed")).toBeInTheDocument();
    expect(screen.getByText("Could not save.")).toBeInTheDocument();
    expect(screen.getByLabelText("Screen name")).toHaveValue("User");
  });

  it("routes privacy and storage changes to their actions with partial input", async () => {
    (updatePrivacyAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { ...snapshot.privacy, storiesVisibility: "nobody" },
    });
    (updateStorageAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { autoDownloadSizeLimit: 120, maxLimitFileSize: 50 },
    });

    render(
      <SettingsProvider initial={snapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.click(screen.getAllByLabelText("Nobody")[2]);
    expect(updatePrivacyAction).toHaveBeenCalledWith({ storiesVisibility: "nobody" });

    fireEvent.change(screen.getByLabelText("Max Media Size Auto Download"), {
      target: { value: "120" },
    });
    await userEvent.click(screen.getAllByRole("button", { name: /save/i })[1]);

    expect(updateStorageAction).toHaveBeenCalledWith({ autoDownloadSizeLimit: 120 });
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
  });

  it("does not call the storage action when nothing changed", async () => {
    render(
      <SettingsProvider initial={snapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.click(screen.getAllByRole("button", { name: /save/i })[1]);

    expect(updateStorageAction).not.toHaveBeenCalled();
    expect(await screen.findByText("No changes to save.")).toBeInTheDocument();
  });

  it("keeps the newer privacy choice when an older response resolves last", async () => {
    const pending: Array<(result: { ok: true; data: PrivacySettings }) => void> = [];
    (updatePrivacyAction as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          pending.push(resolve);
        }),
    );

    render(
      <SettingsProvider initial={snapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.click(screen.getAllByLabelText("Nobody")[2]);
    await userEvent.click(screen.getByLabelText("Read receipts"));
    await waitFor(() => expect(pending).toHaveLength(2));

    const newer = {
      ...snapshot.privacy,
      storiesVisibility: "nobody" as const,
      readReceiptsEnabled: false,
    };
    const stale = { ...snapshot.privacy, storiesVisibility: "nobody" as const };

    act(() => pending[1]({ ok: true, data: newer }));
    act(() => pending[0]({ ok: true, data: stale }));

    await waitFor(() => expect(screen.getByLabelText("Read receipts")).not.toBeChecked());
    expect(screen.getAllByLabelText("Nobody")[2]).toBeChecked();
    expect(updatePrivacyAction).toHaveBeenCalledWith({ storiesVisibility: "nobody" });
    expect(updatePrivacyAction).toHaveBeenCalledWith({ readReceiptsEnabled: false });
  });

  it("uploads and removes the avatar, updating the viewer from each result", async () => {
    const avatarViewer = {
      ...snapshot.viewer,
      avatarKey: "media/u1/m1.png",
      avatarUrl: "https://cdn.example/avatar.png",
    };
    const uploaded = {
      ...avatarViewer,
      avatarKey: "media/u1/m2.png",
      avatarUrl: "https://cdn.example/avatar2.png",
    };
    (uploadAvatarAction as jest.Mock).mockResolvedValue({ ok: true, data: uploaded });
    (clearAvatarAction as jest.Mock).mockResolvedValue({
      ok: true,
      data: { ...uploaded, avatarKey: null, avatarUrl: null },
    });

    render(
      <SettingsProvider initial={{ ...snapshot, viewer: avatarViewer }}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    const file = new File(["bytes"], "avatar.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText("Upload avatar"), file);

    expect(uploadAvatarAction).toHaveBeenCalledWith(file);
    await waitFor(() =>
      expect(screen.getByAltText("Profile avatar")).toHaveAttribute(
        "src",
        "https://cdn.example/avatar2.png",
      ),
    );

    await userEvent.click(screen.getByRole("button", { name: /remove avatar/i }));

    expect(clearAvatarAction).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByAltText("Profile avatar")).not.toBeInTheDocument());
  });

  it("requests a code, tracks the pending email, then verifies and redirects", async () => {
    const originalLocation = Object.getOwnPropertyDescriptor(window, "location");
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: jest.fn() },
    });
    const assign = jest.spyOn(window.location, "assign");
    try {
      (requestEmailChangeAction as jest.Mock).mockResolvedValue({ ok: true, data: "Code sent" });
      (verifyEmailChangeAction as jest.Mock).mockResolvedValue({ ok: true, data: null });

      render(
        <SettingsProvider initial={snapshot}>
          <SettingsContainer />
        </SettingsProvider>,
      );

      await userEvent.type(screen.getByLabelText("New email"), "new@example.com");
      await userEvent.click(screen.getByRole("button", { name: /send code/i }));

      expect(requestEmailChangeAction).toHaveBeenCalledWith("new@example.com");
      expect(await screen.findByText(/code sent to new@example.com/i)).toBeInTheDocument();

      await userEvent.type(screen.getByLabelText("Verification code"), "123456");
      await userEvent.click(screen.getByRole("button", { name: /verify code/i }));

      await waitFor(() => expect(verifyEmailChangeAction).toHaveBeenCalledWith("123456"));
      expect(assign).toHaveBeenCalledWith("/login?emailChanged=1");
    } finally {
      assign.mockRestore();
      if (originalLocation) Object.defineProperty(window, "location", originalLocation);
    }
  });

  it("sets the changeEmail OTP context when the code request succeeds", async () => {
    (requestEmailChangeAction as jest.Mock).mockResolvedValue({ ok: true, data: "Code sent" });

    render(
      <SettingsProvider initial={snapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.type(screen.getByLabelText("New email"), "new@example.com");
    await userEvent.click(screen.getByRole("button", { name: /send code/i }));

    await waitFor(() =>
      expect(mockOtpState.setOTPContext).toHaveBeenCalledWith("changeEmail", "new@example.com"),
    );
  });

  it("shows email-change failures in the alert without redirecting", async () => {
    const originalLocation = Object.getOwnPropertyDescriptor(window, "location");
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign: jest.fn() },
    });
    const assign = jest.spyOn(window.location, "assign");
    try {
      (requestEmailChangeAction as jest.Mock)
        .mockResolvedValueOnce({
          ok: false,
          error: { code: "CONFLICT", message: "Email already in use" },
        })
        .mockResolvedValueOnce({ ok: true, data: "Code sent" });
      (verifyEmailChangeAction as jest.Mock).mockResolvedValue({
        ok: false,
        error: { code: "VALIDATION", message: "Invalid verification code." },
      });

      render(
        <SettingsProvider initial={snapshot}>
          <SettingsContainer />
        </SettingsProvider>,
      );

      await userEvent.type(screen.getByLabelText("New email"), "taken@example.com");
      await userEvent.click(screen.getByRole("button", { name: /send code/i }));

      expect(await screen.findByText("Email already in use")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: /send code/i }));
      await userEvent.type(screen.getByLabelText("Verification code"), "000000");
      await userEvent.click(screen.getByRole("button", { name: /verify code/i }));

      expect(await screen.findByText("Invalid verification code.")).toBeInTheDocument();
      expect(requestEmailChangeAction).toHaveBeenCalledTimes(2);
      expect(verifyEmailChangeAction).toHaveBeenCalledWith("000000");
      expect(assign).not.toHaveBeenCalled();
    } finally {
      assign.mockRestore();
      if (originalLocation) Object.defineProperty(window, "location", originalLocation);
    }
  });

  it("removes a blocked user row after unblock succeeds", async () => {
    (unblockUserAction as jest.Mock).mockResolvedValue({ ok: true, data: null });

    render(
      <SettingsProvider initial={blockedAndSessionsSnapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: /unblock/i }));

    expect(unblockUserAction).toHaveBeenCalledWith("u2");
    await waitFor(() => expect(screen.queryByText("Blocked User")).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the blocked user row and shows the error when unblock fails", async () => {
    (unblockUserAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Could not unblock" },
    });

    render(
      <SettingsProvider initial={blockedAndSessionsSnapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: /unblock/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not unblock");
    expect(screen.getByText("Blocked User")).toBeInTheDocument();
  });

  it("removes a session row after revoke succeeds", async () => {
    (revokeSessionAction as jest.Mock).mockResolvedValue({ ok: true, data: null });

    render(
      <SettingsProvider initial={blockedAndSessionsSnapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: /revoke/i }));

    expect(revokeSessionAction).toHaveBeenCalledWith("s1");
    await waitFor(() => expect(screen.queryByText("Chrome on macOS")).not.toBeInTheDocument());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the session row and shows the error when revoke fails", async () => {
    (revokeSessionAction as jest.Mock).mockResolvedValue({
      ok: false,
      error: { code: "HTTP_ERROR", message: "Could not revoke session" },
    });

    render(
      <SettingsProvider initial={blockedAndSessionsSnapshot}>
        <SettingsContainer />
      </SettingsProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: /revoke/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not revoke session");
    expect(screen.getByText("Chrome on macOS")).toBeInTheDocument();
  });
});
