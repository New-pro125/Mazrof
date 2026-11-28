"use client";
import React, { useEffect } from "react";
import ShowProfileInfo from "./ShowProfileInfo";
import SettingsOptions from "./SettingsOptions";
import Nav from "./Nav";
import { useSettingsPageType } from "@/store/settings";
import { useChatStore } from "@/features/chat";
function PersonalSettings() {
    const { settingPageName } = useSettingsPageType();
    const selectedChatRoom = useChatStore((state) => state.selectedChatRoom);
    const clearSelectedChat = useChatStore((state) => state.setSelectedChat);
    const isShowPersonal = settingPageName === "Personal Settings";
    useEffect(() => {
        if (isShowPersonal && selectedChatRoom) clearSelectedChat(null);
    }, [isShowPersonal, selectedChatRoom?.id]);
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
