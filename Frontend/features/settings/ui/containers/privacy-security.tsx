"use client";
import { Ban } from "lucide-react";

import { handleOnClick } from "../../client/navigation";
import { useSettingsPageType, useWhoCanAttributes } from "../../client/ui-state";
import { useSettings } from "../../client/use-settings";
import type { PrivacyOptionsEnum, PrivacyTitleEnum } from "../../domain/navigation";

import { Nav } from "./nav";

export function PrivacySecurity() {
  const { settingPageName, setPageName } = useSettingsPageType();
  const { setWhoCanAttributes } = useWhoCanAttributes();
  const privacy = useSettings((state) => state.privacy);
  const isShowPrivacySettings = settingPageName === "Privacy Settings";
  function handleWhoCan(
    event: React.MouseEvent<HTMLButtonElement>,
    message: PrivacyTitleEnum,
    updatedValueType: string,
    value: PrivacyOptionsEnum,
  ) {
    event.preventDefault();
    setWhoCanAttributes({ title: message, privacyName: updatedValueType, value });
    setPageName("Privacy");
  }

  return (
    privacy && (
      <div className={` ${!isShowPrivacySettings && "hidden"} settings-layout px-5`}>
        <Nav />
        <div className="w-full border-b-2 border-gray-600 pb-7">
          <button
            className="flex gap-6"
            onClick={(event) => handleOnClick(event, "Block", setPageName)}
          >
            <Ban className="settings-icons" />
            Blocked Users
          </button>
        </div>
        <div className="flex w-full flex-col gap-6">
          <h2 className="text-violet-500">Privacy</h2>
          <button
            className="settings-who-can"
            data-test="settings-privacySecurity-seeStory"
            onClick={(event) =>
              handleWhoCan(event, "Stories", "storyVisibility", privacy.storiesVisibility)
            }
          >
            <h2>Who can see my story?</h2>
            <h3>{privacy.storiesVisibility}</h3>
          </button>

          <button
            className="settings-who-can"
            data-test="settings-privacySecurity-seePhoto"
            onClick={(event) =>
              handleWhoCan(
                event,
                "Profile Photo",
                "profilePicVisibility",
                privacy.profilePhotoVisibility,
              )
            }
          >
            <h2>Who can see my profile photo?</h2>
            <h3>{privacy.profilePhotoVisibility}</h3>
          </button>

          <button
            className="settings-who-can"
            data-test="settings-privacySecurity-seeLastSeen"
            onClick={(event) =>
              handleWhoCan(event, "Last Seen", "lastSeenVisibility", privacy.lastSeenVisibility)
            }
          >
            <h2>Who can see my Last seen time?</h2>
            <h3>{privacy.lastSeenVisibility}</h3>
          </button>

          <button
            className="settings-who-can"
            data-test="settings-privacySecurity-seeReadReceipts"
            onClick={(event) =>
              handleWhoCan(
                event,
                "Read Receipts",
                "readReceiptsEnabled",
                privacy.readReceiptsEnabled ? "everyone" : "nobody",
              )
            }
          >
            <h2>Who can see read receipts ?</h2>
            <h3>{privacy.readReceiptsEnabled ? "Enabled" : "Disabled"}</h3>
          </button>
        </div>
      </div>
    )
  );
}
