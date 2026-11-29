"use client";

import { useRef, type ReactNode } from "react";

import { createSettingsStore } from "../../client/settings-store";
import { SettingsStoreContext } from "../../client/use-settings";
import type { SettingsSnapshot } from "../../domain/settings";

export function SettingsProvider({
  initial,
  initialError = null,
  children,
}: {
  initial: SettingsSnapshot;
  initialError?: string | null;
  children: ReactNode;
}) {
  const ref = useRef<ReturnType<typeof createSettingsStore>>();
  if (!ref.current) ref.current = createSettingsStore(initial, initialError);
  return (
    <SettingsStoreContext.Provider value={ref.current}>{children}</SettingsStoreContext.Provider>
  );
}
