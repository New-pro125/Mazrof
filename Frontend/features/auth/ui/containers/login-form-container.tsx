"use client";

import type React from "react";

import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";

import { safeReturnTo } from "@/shared/client/return-to";

import { loginResolver, type LoginFormValues } from "../../client/forms";
import { useLogin } from "../../client/use-login";
import { LoginForm } from "../components/login-form";

export function LoginFormContainer({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const submitLogin = useLogin();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    defaultValues: { email: "", password: "" },
    resolver: loginResolver,
  });

  return (
    <LoginForm
      register={register}
      errors={errors}
      isSubmitting={isSubmitting}
      onForgotPassword={(event) => {
        event.preventDefault();
        router.push("/forget-password");
      }}
      onSignup={(event) => {
        event.preventDefault();
        router.push("/signup");
      }}
      onSubmit={handleSubmit(async (values) => {
        const result = await submitLogin({
          email: values.email ?? "",
          password: values.password ?? "",
        });
        if ("error" in result) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        const next = safeReturnTo(searchParams.get("next"));
        router.push(
          "mfaRequired" in result.data
            ? `/verification?challenge=${encodeURIComponent(result.data.challengeToken)}&next=${encodeURIComponent(next)}`
            : next,
        );
      })}
    >
      {children}
    </LoginForm>
  );
}
