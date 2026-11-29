"use client";
import { useSettingsPageType } from "../../client/ui-state";

import { Nav } from "./nav";

export function ProfileUpdate() {
  const { settingPageName } = useSettingsPageType();
  const isShowUpdateProfile = settingPageName === "Profile Update";
  return (
    <div className={` ${!isShowUpdateProfile && "hidden"} settings-layout`}>
      <Nav />
    </div>
  );
}
