"use client";

import { logoutAction } from "@/features/auth";

export function isUnauthorizedResult(result: { ok: boolean; error?: { code?: string } }): boolean {
  return !result.ok && result.error?.code === "UNAUTHORIZED";
}

let expiryInFlight: Promise<void> | null = null;

export async function handleChatUnauthorized(): Promise<void> {
  if (expiryInFlight) return expiryInFlight;

  expiryInFlight = (async () => {
    try {
      await logoutAction();
    } catch {
      // Session cookies are cleared by logoutAction even when revocation fails.
    } finally {
      window.location.assign("/login");
    }
  })();

  try {
    await expiryInFlight;
  } finally {
    expiryInFlight = null;
  }
}
