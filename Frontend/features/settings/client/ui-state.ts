"use client";

import { create } from "zustand";

import type {
  PageNameEnum,
  SettingsPageName,
  PrivacyTitleEnum,
  PrivacyOptionsEnum,
  WhoCanAttributeObject,
  WhoCanAttributes,
} from "../domain/navigation";

const useSettingsPageType = create<SettingsPageName>((set) => ({
  settingPageName: null,
  setPageName: (newName: PageNameEnum) => set({ settingPageName: newName }),
}));
const useWhoCanAttributes = create<WhoCanAttributes>((set) => ({
  attribute: { title: "Profile Photo", privacyName: "photo", value: "everyone" },
  setWhoCanAttributes: (newValues: WhoCanAttributeObject) => {
    set({ attribute: newValues });
  },
}));
export { useSettingsPageType, useWhoCanAttributes };
