"use client";
import { useSettings } from "../../client/use-settings";
import { AvatarPhoto } from "../components/avatar";

import { DisplayInfoList } from "./display-info-list";

export function ShowProfileInfo() {
  const avatarUrl = useSettings((state) => state.viewer.avatarUrl);
  const displayName = useSettings((state) => state.viewer.displayName);

  return (
    <div className="flex w-full flex-col gap-6 border-b-2 border-gray-600">
      <div className="flex flex-col items-center gap-5">
        <div className="h-32 w-32">
          <AvatarPhoto prop={{ url: avatarUrl ?? undefined }} data-test="settings-avatar" />
        </div>
        <h2 data-test="settings-screenName">{displayName}</h2>
      </div>
      <DisplayInfoList />
    </div>
  );
}
