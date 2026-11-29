"use client";
import { useSettingsPageType } from "../../client/ui-state";

import { Nav } from "./nav";

export function Devices() {
  const { settingPageName } = useSettingsPageType();
  const isShowDevices = settingPageName === "Devices";
  return (
    <div className={` ${!isShowDevices && "hidden"} settings-layout`} data-testid="devices-panel">
      <Nav />
    </div>
  );
}
