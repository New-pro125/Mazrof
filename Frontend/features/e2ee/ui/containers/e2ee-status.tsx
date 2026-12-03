"use client";

import { useState } from "react";

import { useE2eeBootstrap } from "../../client/use-e2ee-bootstrap";
import { E2eeStatusPanel } from "../components/e2ee-status-panel";

export function E2eeStatus() {
  const bootstrap = useE2eeBootstrap();
  const [resetPending, setResetPending] = useState(false);

  if (!bootstrap) {
    return null;
  }

  async function reset() {
    if (!bootstrap) {
      return;
    }

    setResetPending(true);

    try {
      await bootstrap.reset();
    } finally {
      setResetPending(false);
    }
  }

  return (
    <E2eeStatusPanel
      status={bootstrap.status}
      message={bootstrap.message}
      registeredAt={bootstrap.registeredAt}
      resetPending={resetPending}
      onReset={reset}
      onRetry={bootstrap.retry}
    />
  );
}
