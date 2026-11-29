"use client";

import type { MouseEvent } from "react";

import { Unlock } from "lucide-react";

import { useSettingsPageType } from "../../client/ui-state";
import { useSettings, useSettingsActions } from "../../client/use-settings";
import type { BlockedUser } from "../../domain/settings";
import { AvatarPhoto } from "../components/avatar";

import { Nav } from "./nav";

export function Block() {
  const { settingPageName } = useSettingsPageType();
  const { unblockUserAction } = useSettingsActions();
  const blockedUsers = useSettings((state) => state.blockedUsers);
  const removeBlockedUser = useSettings((state) => state.removeBlockedUser);
  const isShowBlock = settingPageName === "Block";

  async function handleUnblock(event: MouseEvent<HTMLButtonElement>, blockedUser: BlockedUser) {
    event.preventDefault();
    const result = await unblockUserAction(blockedUser.id);
    if (result.ok) removeBlockedUser(blockedUser.id);
  }

  return (
    <div className={` ${!isShowBlock && "hidden"} settings-layout`}>
      <Nav />
      <div className="flex w-full flex-col gap-8">
        {blockedUsers.map((blockedUser) => (
          <div
            className="flex w-full items-center justify-between hover:rounded-md hover:bg-gray-300 dark:hover:bg-gray-600"
            key={blockedUser.id}
          >
            <div className="flex items-center gap-8">
              <div className="h-20 w-20">
                <AvatarPhoto prop={{ url: blockedUser.avatarKey ?? undefined }} />
              </div>
              <div className="flex flex-col items-start gap-1">
                <h2>{blockedUser.username}</h2>
                <h3>{blockedUser.displayName}</h3>
              </div>
            </div>
            <button onClick={(event) => handleUnblock(event, blockedUser)}>
              <Unlock className="h-8 w-8" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
