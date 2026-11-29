import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  SettingsContainer,
  SettingsProvider,
  type PrivacySettings,
  type SettingsSnapshot,
} from "@/features/settings";
import { updatePrivacyAction } from "@/features/settings/actions/privacy";
import { updateProfileAction } from "@/features/settings/actions/profile";
import { updateStorageAction } from "@/features/settings/actions/storage";

jest.mock("@/features/settings/actions/profile", () => ({ updateProfileAction: jest.fn() }));
jest.mock("@/features/settings/actions/privacy", () => ({ updatePrivacyAction: jest.fn() }));
jest.mock("@/features/settings/actions/storage", () => ({ updateStorageAction: jest.fn() }));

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

describe("SettingsContainer", () => {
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
    expect(screen.getAllByRole("status")[0]).toHaveTextContent("Could not save");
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
});
