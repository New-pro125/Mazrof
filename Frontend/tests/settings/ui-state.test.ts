import { act, renderHook } from "@testing-library/react";

import {
  useSettingsPageType as publicUseSettingsPageType,
  useWhoCanAttributes as publicUseWhoCanAttributes,
} from "@/features/settings";
import { useSettingsPageType, useWhoCanAttributes } from "@/features/settings/client/ui-state";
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

  it("exposes the same store instances through the public barrel", () => {
    expect(publicUseSettingsPageType).toBe(useSettingsPageType);
    expect(publicUseWhoCanAttributes).toBe(useWhoCanAttributes);
  });

  it("no longer ships the legacy store or settings service modules", () => {
    const legacyStore = ["@", "store", "settings"].join("/");
    const legacyService = ["@", "services", "Settings"].join("/");
    expect(() => require.resolve(legacyStore)).toThrow();
    expect(() => require.resolve(legacyService)).toThrow();
  });
});
