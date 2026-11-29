import { createStore } from "zustand";

import type {
  BlockedUser,
  PrivacySettings,
  SessionItem,
  SettingsSnapshot,
  StoragePreferences,
  ViewerSettings,
} from "../domain/settings";

export type SettingsState = SettingsSnapshot & {
  initialError: string | null;
  setViewer: (viewer: ViewerSettings) => void;
  setPrivacy: (privacy: PrivacySettings) => void;
  setBlockedUsers: (blockedUsers: BlockedUser[]) => void;
  setSessions: (sessions: SessionItem[]) => void;
  setStorage: (storage: StoragePreferences) => void;
  removeBlockedUser: (userId: string) => void;
  removeSession: (sessionId: string) => void;
};

export function createSettingsStore(initial: SettingsSnapshot, initialError: string | null = null) {
  return createStore<SettingsState>()((set) => ({
    ...initial,
    initialError,
    setViewer: (viewer) => set({ viewer }),
    setPrivacy: (privacy) => set({ privacy }),
    setBlockedUsers: (blockedUsers) => set({ blockedUsers }),
    setSessions: (sessions) => set({ sessions }),
    setStorage: (storage) => set({ storage }),
    removeBlockedUser: (userId) =>
      set((state) => ({ blockedUsers: state.blockedUsers.filter((item) => item.id !== userId) })),
    removeSession: (sessionId) =>
      set((state) => ({ sessions: state.sessions.filter((item) => item.id !== sessionId) })),
  }));
}
