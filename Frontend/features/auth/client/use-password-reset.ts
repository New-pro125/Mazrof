"use client";

import type { ActionResult } from "@/shared/lib/action-result";

import { forgotPasswordAction, resetPasswordAction } from "../actions/password";

export function usePasswordReset() {
  return {
    async forgot(email: string): Promise<ActionResult<string>> {
      return forgotPasswordAction({ email });
    },
    async reset(resetToken: string, newPassword: string): Promise<ActionResult<string>> {
      return resetPasswordAction({ resetToken, newPassword });
    },
  };
}
