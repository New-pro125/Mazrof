"use client";

import type React from "react";
import { useEffect } from "react";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";

import { registerResolver, type SignupFormValues } from "../../client/forms";
import { useRegister } from "../../client/use-register";
import { SignUpForm } from "../components/signup-form";

export function SignUpFormContainer({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const submit = useRegister();
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<SignupFormValues>({
    resolver: registerResolver,
    defaultValues: {
      name: "",
      username: "",
      email: "",
      phoneNumber: "",
      password: "",
      repeatPassword: "",
    },
    shouldFocusError: true,
  });

  useEffect(() => {
    document.getElementById("name")?.focus();
  }, []);

  return (
    <SignUpForm
      control={control}
      register={register}
      errors={errors}
      firstError={Object.entries(errors)[0]}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit(async (values) => {
        const result = await submit(values);
        if ("error" in result) {
          setError("root", { type: "manual", message: result.error.message });
          return;
        }
        router.push("/verification");
      })}
      onLogin={(event) => {
        event.preventDefault();
        router.push("/login");
      }}
    >
      {children}
    </SignUpForm>
  );
}
