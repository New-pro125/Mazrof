"use client";

import type { ActionResult } from "@/shared/lib/action-result";

import {
  resendVerificationAction,
  verifyEmailAction,
  verifyMfaAction,
} from "../actions/verification";
import type { SessionUser } from "../domain/session";

import { useOtpStore } from "./otp-store";

type VerificationApi = {
  submit: (code: string) => Promise<ActionResult<SessionUser | null>>;
  resend: () => Promise<ActionResult<string | null>>;
};

export function useVerification(): VerificationApi {
  const { OTPContext, challengeToken } = useOtpStore();

  return {
    async submit(code) {
      if (OTPContext === "mfa" && challengeToken) {
        return verifyMfaAction({ challengeToken, code });
      }
      return verifyEmailAction({ code });
    },
    async resend() {
      if (OTPContext === "verifyAccount") return resendVerificationAction();
      return { ok: true, data: null };
    },
  };
}
