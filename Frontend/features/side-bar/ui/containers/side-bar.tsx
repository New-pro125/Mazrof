"use client";
import { useCallback, useState } from "react";

import { useRouter } from "next/navigation";

import { MentionsPanel, useChatStore } from "@/features/chat";
import { useSettingsPageType } from "@/features/settings";
import {
  DarkMode,
  SetDarkMode,
  SetShowContacts,
  SetShowGlobalSearch,
  ShowContacts,
  ShowGlobalSearch,
} from "@/shared/lib/shell-props";

import { ChatsSearchBar } from "../components/chats-search-bar";
import { NewChatButton } from "../components/new-chat-button";

import { ChatList } from "./chats-list";

type SideBarProp = {
  darkMode: DarkMode;
  setDarkMode: SetDarkMode;
  showContacts: ShowContacts;
  setShowContacts: SetShowContacts;
  showGlobalSearch: ShowGlobalSearch;
  setShowGlobalSearch: SetShowGlobalSearch;
};

function readStoredDarkMode(): boolean {
  if (typeof window !== "undefined") {
    const storedMode = localStorage.getItem("darkMode");
    return storedMode ? JSON.parse(storedMode) : false;
  }
  return false;
}

export function SideBar(sideBarProp: SideBarProp) {
  const router = useRouter();
  const [view, setView] = useState<"chats" | "mentions">("chats");
  const navigate = useCallback((path: string) => router.push(path), [router]);
  const persistDarkMode = useCallback((darkMode: boolean) => {
    localStorage.setItem("darkMode", JSON.stringify(darkMode));
  }, []);
  const hasSelectedChat = useChatStore((state) => state.selectedChatRoom !== null);
  const { settingPageName } = useSettingsPageType();
  if (settingPageName) {
    return null; // Return nothing when settings page is active
  }
  return (
    <div
      data-test="sidebar"
      className={`${hasSelectedChat && "hidden md:block"} sm:w-full md:w-1/3 ${settingPageName && "hidden"}`}
    >
      <div
        className={`group relative h-screen max-w-full overflow-y-hidden bg-white py-2 pl-2 dark:bg-black md:block`}
      >
        <ChatsSearchBar
          {...sideBarProp}
          initialDarkMode={readStoredDarkMode()}
          navigate={navigate}
          persistDarkMode={persistDarkMode}
          onShowMentions={() => setView("mentions")}
        />
        {view === "mentions" ? (
          <MentionsPanel onBack={() => setView("chats")} />
        ) : (
          <>
            <ChatList />
            <div className="absolute bottom-12 right-4 opacity-0 group-hover:opacity-100">
              <NewChatButton />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
