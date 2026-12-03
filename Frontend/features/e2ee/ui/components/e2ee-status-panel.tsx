"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";

import type { E2eeBootstrapStatus } from "../../domain/e2ee";

export type E2eeStatusPanelProps = {
  status: E2eeBootstrapStatus;
  message: string | null;
  registeredAt: string | null;
  resetPending?: boolean;
  onReset: () => void | Promise<void>;
  onRetry: () => void;
};

function registrationDate(value: string): string {
  return new Date(value).toISOString().slice(0, 10);
}

export function E2eeStatusPanel({
  status,
  message,
  registeredAt,
  resetPending = false,
  onReset,
  onRetry,
}: E2eeStatusPanelProps) {
  return (
    <section aria-label="End-to-end encryption" className="flex flex-col gap-3">
      <h2 className="font-medium">End-to-end encryption</h2>

      {status === "idle" || status === "checking" ? (
        <p className="text-sm">Checking encryption setup…</p>
      ) : null}

      {status === "generating" || status === "registering" ? (
        <p className="text-sm">Setting up end-to-end encryption…</p>
      ) : null}

      {status === "ready" ? (
        <>
          <p className="text-sm">This browser is ready for end-to-end encrypted chats.</p>
          {registeredAt ? (
            <p className="text-xs text-gray-600 dark:text-gray-400">
              Registered {registrationDate(registeredAt)}
            </p>
          ) : null}
        </>
      ) : null}

      {status === "keys_missing" ? (
        <>
          <p className="text-sm">Encryption keys are unavailable on this browser.</p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="destructive" disabled={resetPending}>
                Reset encryption keys
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Reset encryption keys?</AlertDialogTitle>
                <AlertDialogDescription>
                  This replaces the keys for this browser. Existing secret-chat history on this
                  device cannot be decrypted after a reset.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void onReset()}>Reset keys</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      ) : null}

      {status === "unsupported" ? (
        <p className="text-sm">
          This browser does not support the encryption required for secret chats.
        </p>
      ) : null}

      {status === "storage_unavailable" ? (
        <>
          <p className="text-sm">Encryption keys could not be stored on this browser.</p>
          <Button type="button" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </>
      ) : null}

      {status === "error" ? (
        <>
          <p role="alert" className="text-sm">
            {message ?? "Encryption setup failed."}
          </p>
          <Button type="button" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        </>
      ) : null}
    </section>
  );
}
