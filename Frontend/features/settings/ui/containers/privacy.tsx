"use client";
import { useSettingsPageType, useWhoCanAttributes } from "../../client/ui-state";

import { Nav } from "./nav";

export function Privacy() {
  const { settingPageName } = useSettingsPageType();
  const { attribute } = useWhoCanAttributes();
  const isShowPrivacy = settingPageName === "Privacy";
  return (
    <div className={` ${!isShowPrivacy && "hidden"} settings-layout`}>
      <Nav />
      <h2 className="p-2 text-violet-500">Who can see my {attribute.title}</h2>
    </div>
  );
}
