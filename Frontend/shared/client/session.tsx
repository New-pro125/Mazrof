"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { SessionUser } from "@/shared/lib/session";

export const SessionContext = createContext<SessionUser | null>(null);

export function useSession(): SessionUser | null {
  return useContext(SessionContext);
}

export function SessionProvider({
  session,
  children,
}: {
  session: SessionUser | null;
  children: ReactNode;
}) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
