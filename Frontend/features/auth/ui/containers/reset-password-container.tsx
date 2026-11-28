"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";

import { toast } from "@/shared/ui/use-toast";

import { resetResolver, type ResetPasswordFormValues } from "../../client/forms";
import { usePasswordReset } from "../../client/use-password-reset";
import { ResetPasswordForm } from "../components/reset-password-form";

export function ResetPasswordContainer() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { reset } = usePasswordReset();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({ resolver: resetResolver });

  return (
    <ResetPasswordForm
      register={register}
      errors={errors}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit(async ({ password }) => {
        const result = await reset(searchParams.get("token") ?? "", password);
        if ("error" in result) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        toast({
          title: "You have Now New password ",
          description: "Password updated",
          duration: 1500,
        });
        setTimeout(() => router.push("/login"), 1750);
      })}
    />
  );
}
