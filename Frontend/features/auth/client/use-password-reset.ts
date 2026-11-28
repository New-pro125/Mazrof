"use client";

import type { ActionResult } from "@/shared/lib/action-result";

import {
  forgotPasswordAction,
  resetPasswordAction,
  verifyPasswordOtpAction,
} from "../actions/password";

export function usePasswordReset() {
  return {
    async forgot(email: string): Promise<ActionResult<string>> {
      return forgotPasswordAction({ email });
    },
    async verifyOtp(email: string, otp: string): Promise<ActionResult<string>> {
      return verifyPasswordOtpAction({ email, otp });
    },
    async reset(resetToken: string, newPassword: string): Promise<ActionResult<string>> {
      return resetPasswordAction({ resetToken, newPassword });
    },
  };
}
