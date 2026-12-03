"use client";

import { useRef, useState } from "react";

import { useOtpStore } from "@/features/auth";
import { E2eeStatus } from "@/features/e2ee";
import type { ActionResult } from "@/shared/lib/action-result";

import { useSettings, useSettingsActions } from "../../client/use-settings";
import type { PrivacySettings } from "../../domain/settings";
import { AvatarPicker } from "../components/avatar-picker";
import { BlockedUsers } from "../components/blocked-users";
import { DevicesList } from "../components/devices-list";
import { EmailChangeForm } from "../components/email-change-form";
import { MfaPanel } from "../components/mfa-panel";
import { PrivacyOptions } from "../components/privacy-options";
import { ProfileForm } from "../components/profile-form";
import type { SubmitStatusValue } from "../components/submit-status";
import { WebPushPanel } from "../components/web-push-panel";

import { StorageSettings } from "./storage-settings";

type Panel = "profile" | "privacy" | "storage";
type SubmitState = { panel: Panel; state: Exclude<SubmitStatusValue, "idle"> };

export function SettingsContainer() {
  const viewer = useSettings((state) => state.viewer);
  const privacy = useSettings((state) => state.privacy);
  const storage = useSettings((state) => state.storage);
  const blockedUsers = useSettings((state) => state.blockedUsers);
  const sessions = useSettings((state) => state.sessions);
  const initialError = useSettings((state) => state.initialError);
  const setViewer = useSettings((state) => state.setViewer);
  const setPrivacy = useSettings((state) => state.setPrivacy);
  const setStorage = useSettings((state) => state.setStorage);
  const removeBlockedUser = useSettings((state) => state.removeBlockedUser);
  const removeSession = useSettings((state) => state.removeSession);
  const {
    updateProfileAction,
    updatePrivacyAction,
    updateStorageAction,
    uploadAvatarAction,
    clearAvatarAction,
    requestEmailChangeAction,
    verifyEmailChangeAction,
    unblockUserAction,
    revokeSessionAction,
  } = useSettingsActions();
  const setOTPContext = useOtpStore((state) => state.setOTPContext);
  const [error, setError] = useState<string | null>(initialError);
  const [submitState, setSubmitState] = useState<SubmitState | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(viewer.pendingEmail);
  const [pendingBlockedUserId, setPendingBlockedUserId] = useState<string | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const privacyRequestIdRef = useRef(0);

  async function submit<T>(
    panel: Panel,
    action: () => Promise<ActionResult<T>>,
    apply: (data: T) => void,
    noChange = false,
  ) {
    setError(null);
    if (noChange) {
      setSubmitState({ panel, state: "no-change" });
      return;
    }
    setSubmitState({ panel, state: "saving" });
    const result = await action();
    if ("error" in result) {
      setError(result.error.message);
      setSubmitState({ panel, state: "error" });
    } else {
      apply(result.data);
      setSubmitState({ panel, state: "success" });
    }
  }

  async function submitPrivacy(input: Partial<PrivacySettings>) {
    const requestId = ++privacyRequestIdRef.current;
    setError(null);
    setSubmitState({ panel: "privacy", state: "saving" });
    const result = await updatePrivacyAction(input);
    if (requestId !== privacyRequestIdRef.current) return;
    if ("error" in result) {
      setError(result.error.message);
      setSubmitState({ panel: "privacy", state: "error" });
    } else {
      setPrivacy(result.data);
      setSubmitState({ panel: "privacy", state: "success" });
    }
  }

  async function uploadAvatar(file: File) {
    setError(null);
    const result = await uploadAvatarAction(file);
    if ("error" in result) {
      setError(result.error.message);
      return;
    }
    setViewer(result.data);
  }

  async function clearAvatar() {
    setError(null);
    const result = await clearAvatarAction();
    if ("error" in result) {
      setError(result.error.message);
      return;
    }
    setViewer(result.data);
  }

  async function requestCode(email: string) {
    setError(null);
    const result = await requestEmailChangeAction(email);
    if ("error" in result) {
      setError(result.error.message);
      return;
    }
    setPendingEmail(email);
    setOTPContext("changeEmail", email);
  }

  async function verifyCode(code: string) {
    setError(null);
    const result = await verifyEmailChangeAction(code);
    if ("error" in result) {
      setError(result.error.message);
      return;
    }
    window.location.assign("/login?emailChanged=1");
  }

  async function unblock(userId: string) {
    setError(null);
    setPendingBlockedUserId(userId);
    try {
      const result = await unblockUserAction(userId);
      if ("error" in result) {
        setError(result.error.message);
        return;
      }
      removeBlockedUser(userId);
    } finally {
      setPendingBlockedUserId(null);
    }
  }

  async function revoke(sessionId: string) {
    setError(null);
    setPendingSessionId(sessionId);
    try {
      const result = await revokeSessionAction(sessionId);
      if ("error" in result) {
        setError(result.error.message);
        return;
      }
      removeSession(sessionId);
    } finally {
      setPendingSessionId(null);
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
      <AvatarPicker viewer={viewer} onUpload={uploadAvatar} onClear={clearAvatar} />
      <EmailChangeForm pendingEmail={pendingEmail} onSubmit={requestCode} onVerify={verifyCode} />
      <PrivacyOptions privacy={privacy} status={statusFor("privacy")} onUpdate={submitPrivacy} />
      <BlockedUsers
        blockedUsers={blockedUsers}
        onUnblock={unblock}
        pendingId={pendingBlockedUserId}
      />
      <DevicesList sessions={sessions} onRevoke={revoke} pendingId={pendingSessionId} />
      <E2eeStatus />
      <MfaPanel />
      <WebPushPanel />
      <StorageSettings
        storage={storage}
        status={statusFor("storage")}
        onSave={(input) =>
          submit(
            "storage",
            () => updateStorageAction(input),
            setStorage,
            Object.keys(input).length === 0,
          )
        }
      />
    </div>
  );
}
