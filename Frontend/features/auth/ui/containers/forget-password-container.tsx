"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";

import { toast } from "@/shared/ui/use-toast";

import { forgetResolver, type ForgetPasswordFormValues } from "../../client/forms";
import { useOtpStore } from "../../client/otp-store";
import { usePasswordReset } from "../../client/use-password-reset";
import { ForgetPasswordForm } from "../components/forget-password-form";

export function ForgetPasswordContainer() {
  const router = useRouter();
  const { forgot } = usePasswordReset();
  const { setOTPContext } = useOtpStore();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ForgetPasswordFormValues>({ resolver: forgetResolver });

  return (
    <ForgetPasswordForm
      register={register}
      errors={errors}
      isSubmitting={false}
      onSubmit={handleSubmit(async ({ email }) => {
        const result = await forgot(email);
        if ("error" in result) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        toast({ title: "Reset Password", description: result.data, duration: 5000 });
        setOTPContext("resetPassword", email);
        router.push("/verification");
      })}
      onBackToLogin={(event) => {
        event.preventDefault();
        router.push("/login");
      }}
    />
  );
}
