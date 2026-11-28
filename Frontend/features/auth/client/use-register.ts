"use client";

import type { ActionResult } from "@/shared/lib/action-result";

// Relative path resolves the real KeyPair type; the test-only alias shim returns unknown.
import { generateKeyPair } from "../../../shared/client/keys";
import { registerAction } from "../actions/register";
import type { RegisterInput } from "../contract/register.inputs";
import type { SessionUser } from "../domain/session";

import { useOtpStore } from "./otp-store";

type RegisterSubmit = (values: RegisterInput) => Promise<ActionResult<SessionUser>>;

export function useRegister(): RegisterSubmit {
  const setOTPContext = useOtpStore((state) => state.setOTPContext);

  return async (values) => {
    const keys = await generateKeyPair();
    sessionStorage.setItem("key", keys.privateKey);
    const result = await registerAction({ ...values, ...keys });
    if (result.ok) setOTPContext("verifyAccount", values.email);
    return result;
  };
}
