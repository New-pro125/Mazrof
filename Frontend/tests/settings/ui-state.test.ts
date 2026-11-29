import { act, renderHook } from "@testing-library/react";

import {
  useSettingsPageType as publicUseSettingsPageType,
  useWhoCanAttributes as publicUseWhoCanAttributes,
} from "@/features/settings";
import { useSettingsPageType, useWhoCanAttributes } from "@/features/settings/client/ui-state";
import type {
  PageNameEnum,
  PrivacyOptionsEnum,
  PrivacyTitleEnum,
  WhoCanAttributeObject,
} from "@/features/settings/domain/navigation";

describe("settings UI state stores", () => {
  it("pins the complete navigation enum families", () => {
    const pages: PageNameEnum[] = [
      "Personal Settings",
      "Block",
      "Profile Update",
      "Devices",
      "Privacy Settings",
      "Privacy",
      "Storage",
      null,
    ];
    const titles: PrivacyTitleEnum[] = ["Last Seen", "Profile Photo", "Stories", "Read Receipts"];
    const options: PrivacyOptionsEnum[] = ["everyone", "contacts", "nobody"];

    expect(pages).toHaveLength(8);
    expect(titles).toHaveLength(4);
    expect(options).toHaveLength(3);
  });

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
