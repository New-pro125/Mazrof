import { act, renderHook } from "@testing-library/react";

import type { SettingsSnapshot } from "@/features/settings";
import { useSettings, useSettingsActions } from "@/features/settings/client/use-settings";
import { SettingsProvider } from "@/features/settings/ui/containers/settings-provider";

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

describe("SettingsProvider", () => {
  it("exposes initial state without a module singleton", () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <SettingsProvider initial={snapshot}>{children}</SettingsProvider>
    );
    const { result } = renderHook(() => useSettings((state) => state.viewer), { wrapper });
    expect(result.current.displayName).toBe("User");
  });

  it("keeps one store per provider and exposes the bootstrap error", () => {
    const wrapWith = (displayName: string, initialError: string | null = null) =>
      function Wrapper({ children }: { children: React.ReactNode }) {
        return (
          <SettingsProvider
            initial={{ ...snapshot, viewer: { ...snapshot.viewer, displayName } }}
            initialError={initialError}
          >
            {children}
          </SettingsProvider>
        );
      };

    const { result: first } = renderHook(() => useSettings((state) => state), {
      wrapper: wrapWith("User"),
    });
    const { result: second } = renderHook(() => useSettings((state) => state), {
      wrapper: wrapWith("Other", "Settings could not be loaded."),
    });

    expect(first.current.initialError).toBeNull();
    expect(second.current.initialError).toBe("Settings could not be loaded.");

    act(() => first.current.setViewer({ ...snapshot.viewer, displayName: "Updated" }));
    expect(first.current.viewer.displayName).toBe("Updated");
    expect(second.current.viewer.displayName).toBe("Other");
  });

  it("exposes the settings actions from the public hook", () => {
    const { result } = renderHook(() => useSettingsActions());
    expect(Object.keys(result.current).sort()).toEqual(
      [
        "updateProfileAction",
        "updatePrivacyAction",
        "blockUserAction",
        "unblockUserAction",
        "revokeSessionAction",
        "setAvatarAction",
        "clearAvatarAction",
        "uploadAvatarAction",
        "requestEmailChangeAction",
        "verifyEmailChangeAction",
        "updateStorageAction",
      ].sort(),
    );
    expect(Object.values(result.current).every((action) => typeof action === "function")).toBe(
      true,
    );
  });
});
