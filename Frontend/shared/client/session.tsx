"use client";

import { createContext, useContext } from "react";

import type { SessionUser } from "@/shared/lib/session";

export const SessionContext = createContext<SessionUser | null>(null);

export function useSession(): SessionUser | null {
  return useContext(SessionContext);
}
