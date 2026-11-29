"use client";
import { useSettingsPageType, useWhoCanAttributes } from "@/features/settings";

import Nav from "./Nav";

function Privacy() {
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

export default Privacy;
