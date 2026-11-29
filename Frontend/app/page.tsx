"use client";
import { useCallback, useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import ChatRoom from "@/components/Chats/ChatRoom";
import MessageLoading from "@/components/Chats/Message/MessageLoading";
import ContactsSideBar from "@/components/Contacts/ContactsSideBar";
import GlobalSearchSideBar from "@/components/GlobalSearch/GlobalSearchSideBar";
import SideBar from "@/components/SideBar/SideBar";
import { getViewerAction } from "@/features/auth";
import { ChatSyncProvider } from "@/features/chat";
import { SettingsContainer } from "@/features/settings";
import { SessionContext } from "@/shared/client/session";
import type { SessionUser } from "@/shared/lib/session";
import { useWhoAmI } from "@/store/user";

export default function Home() {
  const [showContacts, setShowContacts] = useState(false);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [chat, setChat] = useState(null);
  const [darkMode, setDarkMode] = useState(false);
  const [viewer, setViewer] = useState<SessionUser | null>(null);
  const router = useRouter();
  const { setWhoAmI } = useWhoAmI();
  const sideBarProp = {
    darkMode,
    setDarkMode,
    showContacts,
    setShowContacts,
    showGlobalSearch,
    setShowGlobalSearch,
  };
  const getUser = useCallback(async () => {
    const result = await getViewerAction();
    if (!result.ok) {
      router.push("/login");
      return;
    }
    setViewer(result.data);
    setWhoAmI({
      user: {
        id: result.data.id,
        userType: "user",
      },
    });
  }, [router, setWhoAmI]);
  useEffect(() => {
    void getUser();
  }, [getUser]);
  return (
    <SessionContext.Provider value={viewer}>
      <ChatSyncProvider>
        <div className={`min-w-screen flex max-h-screen max-w-full ${darkMode && "dark"} `}>
          {showContacts ? (
            <ContactsSideBar {...sideBarProp} />
          ) : showGlobalSearch ? (
            <GlobalSearchSideBar {...sideBarProp} />
          ) : (
            <SideBar {...sideBarProp} />
          )}
          <SettingsContainer />
          <ChatRoom />
        </div>
      </ChatSyncProvider>
    </SessionContext.Provider>
  );
}
