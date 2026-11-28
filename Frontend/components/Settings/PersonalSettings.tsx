"use client";
import React, { useEffect } from "react";

import { useChatStore } from "@/features/chat";
import { useSettingsPageType } from "@/store/settings";

import Nav from "./Nav";
import SettingsOptions from "./SettingsOptions";
import ShowProfileInfo from "./ShowProfileInfo";


function PersonalSettings() {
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

export default PersonalSettings;
