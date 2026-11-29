"use client";
import React, { useEffect } from "react";

import { useChatStore } from "@/features/chat";

import { useSettingsPageType } from "../../client/ui-state";

import { Nav } from "./nav";
import { SettingsOptions } from "./settings-options";
import { ShowProfileInfo } from "./show-profile-info";

export function PersonalSettings() {
  const { settingPageName } = useSettingsPageType();
  const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
  const clearSelectedChat = useChatStore((state) => state.setSelectedChat);
  const isShowPersonal = settingPageName === "Personal Settings";
  const selectedChatId = selectedChatRoom?.id;
  useEffect(() => {
    if (isShowPersonal && selectedChatId) clearSelectedChat(null);
  }, [isShowPersonal, selectedChatId, clearSelectedChat]);
  return (
    <div className={` ${!isShowPersonal && "hidden"} settings-layout px-5`}>
      <Nav>
        <Nav.SettingsButtons />
      </Nav>
      <ShowProfileInfo />
      <SettingsOptions />
    </div>
  );
}
