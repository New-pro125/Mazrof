"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { SessionUser } from "@/shared/lib/session";

import type { E2eeBootstrapState } from "../domain/e2ee";

import { createE2eeBootstrap, type E2eeBootstrapDeps } from "./bootstrap";
import { createDefaultE2eeDependencies } from "./e2ee-dependencies";

export type E2eeBootstrapContextValue = E2eeBootstrapState & {
  retry: () => void;
  reset: () => Promise<void>;
};

const E2eeBootstrapContext = createContext<E2eeBootstrapContextValue | null>(null);

export function useE2eeBootstrap(): E2eeBootstrapContextValue | null {
  return useContext(E2eeBootstrapContext);
}

export function E2eeBootstrapProvider({
  session,
  children,
  dependencies,
}: {
  session: SessionUser | null;
  children: ReactNode;
  dependencies?: E2eeBootstrapDeps;
}) {
  const dependenciesRef = useRef<E2eeBootstrapDeps | null>(null);
  const runnerRef = useRef<ReturnType<typeof createE2eeBootstrap> | null>(null);

  if (!dependenciesRef.current) {
    dependenciesRef.current = dependencies ?? createDefaultE2eeDependencies();
  }
  if (!runnerRef.current) {
    runnerRef.current = createE2eeBootstrap(dependenciesRef.current);
  }

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [state, setState] = useState<E2eeBootstrapState>({
    status: "idle",
    message: null,
    registeredAt: null,
    deviceId: null,
  });

  const run = useCallback(async () => {
    const next = await runnerRef.current!.run(sessionRef.current, setState);
    setState(next);
  }, []);

  const reset = useCallback(async () => {
    const next = await runnerRef.current!.reset(sessionRef.current, setState);
    setState(next);
  }, []);

  const retry = useCallback(() => {
    void run();
  }, [run]);

  useEffect(() => {
    void run();
  }, [run, session?.id, session?.emailVerifiedAt]);

  const value = useMemo(() => ({ ...state, retry, reset }), [state, retry, reset]);

  return <E2eeBootstrapContext.Provider value={value}>{children}</E2eeBootstrapContext.Provider>;
}
