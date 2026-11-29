"use client";

import { useState } from "react";

import type { ActionResult } from "@/shared/lib/action-result";

import { useSettings, useSettingsActions } from "../../client/use-settings";
import { PrivacyOptions } from "../components/privacy-options";
import { ProfileForm } from "../components/profile-form";
import { StorageSettings } from "../components/storage-settings";

type Panel = "profile" | "privacy" | "storage";
type SubmitState = { panel: Panel; state: "saving" | "saved" | "error" };

export function SettingsContainer() {
  const viewer = useSettings((state) => state.viewer);
  const privacy = useSettings((state) => state.privacy);
  const storage = useSettings((state) => state.storage);
  const initialError = useSettings((state) => state.initialError);
  const setViewer = useSettings((state) => state.setViewer);
  const setPrivacy = useSettings((state) => state.setPrivacy);
  const setStorage = useSettings((state) => state.setStorage);
  const { updateProfileAction, updatePrivacyAction, updateStorageAction } = useSettingsActions();
  const [error, setError] = useState<string | null>(initialError);
  const [submitState, setSubmitState] = useState<SubmitState | null>(null);

  async function submit<T>(
    panel: Panel,
    action: () => Promise<ActionResult<T>>,
    apply: (data: T) => void,
  ) {
    setError(null);
    setSubmitState({ panel, state: "saving" });
    const result = await action();
    if ("error" in result) {
      setError(result.error.message);
      setSubmitState({ panel, state: "error" });
    } else {
      apply(result.data);
      setSubmitState({ panel, state: "saved" });
    }
  }

  const statusFor = (panel: Panel) =>
    submitState?.panel === panel ? submitState.state : undefined;

  return (
    <div className="w-full bg-white p-4 text-lg text-black dark:bg-black dark:text-white md:w-2/3 lg:w-1/3">
      {error ? <p role="alert">{error}</p> : null}
      <ProfileForm
        displayName={viewer.displayName}
        username={viewer.username ?? ""}
        bio={viewer.bio ?? ""}
        phone={viewer.phone ?? ""}
        status={statusFor("profile")}
        onSave={(input) => submit("profile", () => updateProfileAction(input), setViewer)}
      />
      <PrivacyOptions
        privacy={privacy}
        status={statusFor("privacy")}
        onUpdate={(input) => submit("privacy", () => updatePrivacyAction(input), setPrivacy)}
      />
      <StorageSettings
        storage={storage}
        status={statusFor("storage")}
        onSave={(input) => submit("storage", () => updateStorageAction(input), setStorage)}
      />
    </div>
  );
}
