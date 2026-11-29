"use client";

import type { FormEvent, MouseEvent } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/shared/ui/input-otp";
import { Label } from "@/shared/ui/label";

export type EmailChangeFormProps = {
  pendingEmail: string | null;
  onSubmit: (email: string) => void;
  onVerify: (code: string) => void;
};

function formValue(event: MouseEvent<HTMLButtonElement>, name: string): string {
  const form = event.currentTarget.form;
  return form ? String(new FormData(form).get(name) ?? "") : "";
}

export function EmailChangeForm({ pendingEmail, onSubmit, onVerify }: EmailChangeFormProps) {
  const digits = Array.from({ length: 6 }, (_, index) => (
    <InputOTPSlot
      key={index}
      index={index}
      className="mx-1 h-9 w-9 rounded-lg border border-gray-300 bg-white text-center text-lg dark:border-gray-600 dark:bg-gray-800 dark:text-white"
    />
  ));

  return (
    <section aria-label="Email change" className="flex flex-col items-start gap-3">
      <h2 className="font-medium">Change email</h2>
      <form
        className="flex w-full flex-col items-start gap-3"
        onSubmit={(event: FormEvent<HTMLFormElement>) => event.preventDefault()}
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor="email-change-email">New email</Label>
          <Input
            id="email-change-email"
            name="email"
            type="email"
            defaultValue={pendingEmail ?? ""}
            disabled={Boolean(pendingEmail)}
          />
          {pendingEmail ? (
            <p className="text-sm text-gray-600 dark:text-gray-400">Code sent to {pendingEmail}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email-change-code">Verification code</Label>
          <InputOTP
            id="email-change-code"
            name="code"
            aria-label="Verification code"
            maxLength={6}
            disabled={!pendingEmail}
            pushPasswordManagerStrategy="none"
          >
            <InputOTPGroup>{digits}</InputOTPGroup>
          </InputOTP>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={Boolean(pendingEmail)}
            onClick={(event) => onSubmit(formValue(event, "email").trim())}
          >
            Send code
          </Button>
          <Button
            type="button"
            disabled={!pendingEmail}
            onClick={(event) => onVerify(formValue(event, "code"))}
          >
            Verify code
          </Button>
        </div>
      </form>
    </section>
  );
}
