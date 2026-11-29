"use client";
import { useSettingsPageType } from "@/features/settings";

import Nav from "./Nav";

function Devices() {
  const { settingPageName } = useSettingsPageType();
  const isShowDevices = settingPageName === "Devices";
  return (
    <div className={` ${!isShowDevices && "hidden"} settings-layout`} data-testid="devices-panel">
      <Nav />
    </div>
  );
}

export default Devices;
