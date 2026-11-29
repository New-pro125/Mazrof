import { act, renderHook } from "@testing-library/react";

import {
  useSettingsPageType as publicUseSettingsPageType,
  useWhoCanAttributes as publicUseWhoCanAttributes,
} from "@/features/settings";
import { useSettingsPageType, useWhoCanAttributes } from "@/features/settings/client/ui-state";
import * as legacySettingsStore from "@/store/settings";
import type { PageNameEnum, WhoCanAttributeObject } from "@/types/settings";

describe("settings UI state stores", () => {
  it("tracks the selected settings page", () => {
    const { result } = renderHook(() => useSettingsPageType());
    act(() => result.current.setPageName(null));
    expect(result.current.settingPageName).toBeNull();

    const page: PageNameEnum = "Devices";
    act(() => result.current.setPageName(page));
    expect(result.current.settingPageName).toBe("Devices");
  });

  it("tracks the who-can attribute draft", () => {
    const { result } = renderHook(() => useWhoCanAttributes());
    expect(result.current.attribute).toEqual({
      title: "Profile Photo",
      privacyName: "photo",
      value: "everyone",
    });

    const attribute: WhoCanAttributeObject = {
      title: "Stories",
      privacyName: "stories",
      value: "nobody",
    };
    act(() => result.current.setWhoCanAttributes(attribute));
    expect(result.current.attribute).toEqual(attribute);
  });

  it("is the single source of the barrel and legacy store re-exports", () => {
    expect(publicUseSettingsPageType).toBe(useSettingsPageType);
    expect(publicUseWhoCanAttributes).toBe(useWhoCanAttributes);
    expect(legacySettingsStore.useSettingsPageType).toBe(useSettingsPageType);
    expect(legacySettingsStore.useWhoCanAttributes).toBe(useWhoCanAttributes);
  });
});
