"use client";

import { createContext, useContext, useMemo } from "react";

import { useStore } from "zustand";

import { clearAvatarAction, setAvatarAction, uploadAvatarAction } from "../actions/avatar";
import { blockUserAction, unblockUserAction } from "../actions/blocks";
import { requestEmailChangeAction, verifyEmailChangeAction } from "../actions/email-change";
import { updatePrivacyAction } from "../actions/privacy";
import { updateProfileAction } from "../actions/profile";
import { revokeSessionAction } from "../actions/sessions";
import { updateStorageAction } from "../actions/storage";

import type { createSettingsStore, SettingsState } from "./settings-store";

export type SettingsStore = ReturnType<typeof createSettingsStore>;

export const SettingsStoreContext = createContext<SettingsStore | null>(null);

export function useSettings<T>(selector: (state: SettingsState) => T): T {
  const store = useContext(SettingsStoreContext);
  if (!store) throw new Error("useSettings must be used inside SettingsProvider");
  return useStore(store, selector);
}

export function useSettingsActions() {
  return useMemo(
    () => ({
      updateProfileAction,
      updatePrivacyAction,
      blockUserAction,
      unblockUserAction,
      revokeSessionAction,
      setAvatarAction,
      clearAvatarAction,
      uploadAvatarAction,
      requestEmailChangeAction,
      verifyEmailChangeAction,
      updateStorageAction,
    }),
    [],
  );
}
