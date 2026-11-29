"use client";

import { create } from "zustand";

// Mirrors @/types/settings: features/ may not import legacy folders, and no
// boundary-rule suppression is allowed. tests/settings/ui-state.test.ts pins
// these shapes against the legacy types.
type PageNameEnum =
  | "Personal Settings"
  | "Block"
  | "Profile Update"
  | "Devices"
  | "Privacy Settings"
  | "Privacy"
  | "Storage"
  | null;
type SettingsPageName = {
  settingPageName: PageNameEnum;
  setPageName: (pageName: PageNameEnum) => void;
};
type PrivacyTitleEnum = "Last Seen" | "Profile Photo" | "Stories" | "Read Receipts";
type PrivacyOptionsEnum = "everyone" | "contacts" | "nobody";
type WhoCanAttributeObject = {
  privacyName: string;
  title: PrivacyTitleEnum;
  value: PrivacyOptionsEnum;
};
type WhoCanAttributes = {
  attribute: WhoCanAttributeObject;
  setWhoCanAttributes: (newValues: WhoCanAttributeObject) => void;
};

const useSettingsPageType = create<SettingsPageName>((set) => ({
  settingPageName: null,
  setPageName: (newName: PageNameEnum) => set({ settingPageName: newName }),
}));
const useWhoCanAttributes = create<WhoCanAttributes>((set) => ({
  attribute: { title: "Profile Photo", privacyName: "photo", value: "everyone" },
  setWhoCanAttributes: (newValues) => {
    set({ attribute: newValues });
  },
}));
export { useSettingsPageType, useWhoCanAttributes };
