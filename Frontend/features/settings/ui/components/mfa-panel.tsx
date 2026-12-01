"use client";

import { useCallback, useEffect, useState } from "react";

import {
  confirmMfaEnrollmentAction,
  disableMfaAction,
  logoutAllAction,
  mfaStatusAction,
  regenerateRecoveryCodesAction,
  startMfaEnrollmentAction,
  type MfaEnrollment,
  type MfaStatus,
} from "@/features/auth";
import type { ActionError, ActionResult } from "@/shared/lib/action-result";
import { Button } from "@/shared/ui/button";

type CodeMode = "enroll" | "disable" | "regenerate" | null;

function err<T>(result: ActionResult<T>): result is { ok: false; error: ActionError } {
  return !result.ok;
}

/** Security settings for TOTP enrollment and session-wide logout. */
export function MfaPanel() {
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [enrollment, setEnrollment] = useState<MfaEnrollment | null>(null);
  const [mode, setMode] = useState<CodeMode>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const loadStatus = useCallback(async () => {
    const result = await mfaStatusAction();
    if (err(result)) {
      setError(result.error.message);
      return;
    }
    setStatus(result.data);
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  function begin(nextMode: CodeMode) {
    setError(null);
    setRecoveryCodes(null);
    setCode("");
    setMode(nextMode);
  }

  async function startEnrollment() {
    setError(null);
    setRecoveryCodes(null);
    const result = await startMfaEnrollmentAction();
    if (err(result)) {
      setError(result.error.message);
      return;
    }
    setEnrollment(result.data);
    setMode("enroll");
  }

  async function submitCode() {
    setError(null);
    setRecoveryCodes(null);
    if (mode === "enroll") {
      const result = await confirmMfaEnrollmentAction({ code });
      if (err(result)) {
        setError(result.error.message);
        return;
      }
      setRecoveryCodes(result.data);
      setEnrollment(null);
    } else if (mode === "disable") {
      const result = await disableMfaAction({ code });
      if (err(result)) {
        setError(result.error.message);
        return;
      }
    } else if (mode === "regenerate") {
      const result = await regenerateRecoveryCodesAction({ code });
      if (err(result)) {
        setError(result.error.message);
        return;
      }
      setRecoveryCodes(result.data);
    } else {
      return;
    }
    setCode("");
    setMode(null);
    await loadStatus();
  }

  async function logoutAll() {
    setError(null);
    const result = await logoutAllAction();
    if (err(result)) {
      setError(result.error.message);
    }
    setConfirmLogout(false);
  }

  if (!status) return <section aria-label="Security">Loading security settings…</section>;

  const statusText = !status.available
    ? "Two-factor authentication is unavailable"
    : status.enabled
      ? "Two-factor authentication is on"
      : "Two-factor authentication is off";

  return (
    <section aria-label="Security" className="flex flex-col gap-4">
      <h2 className="font-medium">Security</h2>
      <p data-testid="mfa-status">{statusText}</p>
      {status.enabled ? (
        <p className="text-sm">{status.recoveryCodesRemaining} recovery codes remaining</p>
      ) : null}
      {error ? (
        <p role="alert" data-testid="mfa-error" className="text-sm">
          {error}
        </p>
      ) : null}

      {status.available && !status.enabled && mode !== "enroll" ? (
        <Button type="button" variant="outline" onClick={() => void startEnrollment()}>
          Set up two-factor authentication
        </Button>
      ) : null}

      {mode === "enroll" && enrollment ? (
        <div className="flex flex-col gap-2">
          <p>Scan this secret with your authenticator app:</p>
          <code data-testid="mfa-secret">{enrollment.secret}</code>
          <code data-testid="mfa-otpauth" className="break-all">
            {enrollment.otpauthUrl}
          </code>
        </div>
      ) : null}

      {status.available && status.enabled && mode === null ? (
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => begin("disable")}>
            Disable
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => begin("regenerate")}
            data-testid="regenerate-recovery-codes"
          >
            Regenerate recovery codes
          </Button>
        </div>
      ) : null}

      {mode ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="mfa-code">Authenticator code</label>
          <input
            id="mfa-code"
            data-testid="mfa-code"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          <Button type="button" onClick={() => void submitCode()}>
            {mode === "enroll"
              ? "Confirm enrollment"
              : mode === "disable"
                ? "Confirm disable"
                : "Generate new codes"}
          </Button>
        </div>
      ) : null}

      {recoveryCodes ? (
        <div className="flex flex-col gap-2">
          <p>Save these recovery codes now; they will not be shown again.</p>
          <ul data-testid="mfa-recovery-codes" className="flex flex-col">
            {recoveryCodes.map((recoveryCode) => (
              <li key={recoveryCode}>
                <code>{recoveryCode}</code>
              </li>
            ))}
          </ul>
          <Button type="button" variant="ghost" onClick={() => setRecoveryCodes(null)}>
            I&apos;ve saved these codes
          </Button>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <Button type="button" variant="outline" onClick={() => setConfirmLogout(true)}>
          Log out all devices
        </Button>
        {confirmLogout ? (
          <Button
            type="button"
            variant="destructive"
            data-testid="logout-all-confirm"
            onClick={() => void logoutAll()}
          >
            Confirm log out all devices
          </Button>
        ) : null}
      </div>
    </section>
  );
}
