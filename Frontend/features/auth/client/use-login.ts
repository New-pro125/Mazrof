"use client";

import type { ActionResult } from "@/shared/lib/action-result";

import { loginAction } from "../actions/login";
import type { MfaChallenge, SessionUser } from "../domain/session";

import { useOtpStore } from "./otp-store";

type LoginSubmit = (values: {
  email: string;
  password: string;
}) => Promise<ActionResult<SessionUser | MfaChallenge>>;

export function useLogin(): LoginSubmit {
  const setOTPContext = useOtpStore((state) => state.setOTPContext);

  return async (values) => {
    const result = await loginAction(values);
    if (result.ok && "mfaRequired" in result.data) {
      setOTPContext("mfa", values.email, result.data.challengeToken);
    }
    return result;
  };
}
