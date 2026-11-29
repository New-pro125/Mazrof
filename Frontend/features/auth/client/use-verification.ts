"use client";

import { verifyEmailChangeAction } from "@/features/settings";
import type { ActionResult } from "@/shared/lib/action-result";

import { forgotPasswordAction, verifyPasswordOtpAction } from "../actions/password";
import {
  resendVerificationAction,
  verifyEmailAction,
  verifyMfaAction,
} from "../actions/verification";
import type { SessionUser } from "../domain/session";

import { useOtpStore } from "./otp-store";

type VerificationApi = {
  submit: (code: string) => Promise<ActionResult<SessionUser | null>>;
  submitEmailChange: (code: string) => Promise<ActionResult<null>>;
  submitResetOtp: (code: string) => Promise<ActionResult<string>>;
  resend: () => Promise<ActionResult<string | null>>;
};

export function useVerification(): VerificationApi {
  const { OTPContext, challengeToken, email } = useOtpStore();

  return {
    async submit(code) {
      if (OTPContext === "mfa" && challengeToken) {
        return verifyMfaAction({ challengeToken, code });
      }
      return verifyEmailAction({ code });
    },
    async submitEmailChange(code) {
      return verifyEmailChangeAction({ code });
    },
    async submitResetOtp(code) {
      return verifyPasswordOtpAction({ email, otp: code });
    },
    async resend() {
      if (OTPContext === "verifyAccount") return resendVerificationAction();
      if (OTPContext === "resetPassword") return forgotPasswordAction({ email });
      return { ok: true, data: null };
    },
  };
}
