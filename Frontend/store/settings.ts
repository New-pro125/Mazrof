import { create } from "zustand";

import { UserSettings } from "@/types/settings";

const useSettings = create<UserSettings>((set) => ({
  settings: null,
  setSettings: (newSettings) => set({ settings: newSettings }),
}));
export { useSettings };
export { useSettingsPageType, useWhoCanAttributes } from "@/features/settings/client/ui-state";
