"use client";

import { useEffect, useState } from "react";

import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";

import { safeReturnTo } from "@/shared/client/return-to";
import type { ActionResult } from "@/shared/lib/action-result";

import { useOtpStore } from "../../client/otp-store";
import { useVerification } from "../../client/use-verification";
import { VerificationPage } from "../components/verification-page";

type VerificationContainerProps = {
  onVerifyEmailChange?: (code: string) => Promise<ActionResult<null>>;
};

export function VerificationContainer({ onVerifyEmailChange }: VerificationContainerProps) {
  const [otp, setOtp] = useState("");
  const searchParams = useSearchParams();
  const challenge = searchParams.get("challenge");
  const next = searchParams.get("next");
  const { setOTPContext, cleanOTPContext, email, OTPContext } = useOtpStore();
  const verification = useVerification();
  const router = useRouter();
  const {
    setError,
    formState: { errors, isSubmitting },
  } = useForm();

  useEffect(() => {
    if (challenge) setOTPContext("mfa", "", challenge);
  }, [challenge, setOTPContext]);

  const rootError = typeof errors.root?.message === "string" ? errors.root.message : undefined;

  return (
    <VerificationPage
      otp={otp}
      email={email}
      isSubmitting={isSubmitting}
      rootError={rootError}
      onOtpChange={setOtp}
      onVerify={async () => {
        if (otp.length !== 6) {
          setError("root", { type: "manual", message: "OTP must be 6 digits." });
          return;
        }
        if (OTPContext === "resetPassword") {
          const result = await verification.submitResetOtp(otp);
          if ("error" in result) {
            setError("root", { type: "manual", message: result.error.message });
            return;
          }
          cleanOTPContext();
          router.push("/reset-password?token=" + encodeURIComponent(result.data));
          return;
        }
        if (OTPContext === "changeEmail") {
          if (!onVerifyEmailChange) {
            setError("root", { type: "manual", message: "Email change is unavailable." });
            return;
          }
          const result = await onVerifyEmailChange(otp);
          if ("error" in result) {
            setError("root", { type: "manual", message: result.error.message });
            return;
          }
          cleanOTPContext();
          router.push("/login?emailChanged=1");
          return;
        }
        const result = await verification.submit(otp);
        if ("error" in result) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        cleanOTPContext();
        router.push(safeReturnTo(next));
      }}
      onResend={() => {
        void verification.resend().then((result) => {
          if ("error" in result) {
            setError("root", { type: "manual", message: result.error.message });
          }
        });
      }}
    />
  );
}
