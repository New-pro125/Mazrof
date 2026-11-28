"use client";

import type React from "react";

import Image from "next/image";

import logo from "../../../../public/images/logo.jpg";
import {
  Controller,
  type Control,
  type FieldErrors,
  type SignupFormValues,
  type UseFormRegister,
} from "../../ui-form-types";

import { InputField } from "./input-field";
import { PhoneInput } from "./phone-number";

type SignUpFormProps = {
  children: React.ReactNode;
  control: Control<SignupFormValues>;
  register: UseFormRegister<SignupFormValues>;
  errors: FieldErrors<SignupFormValues> & { root?: { message?: string } };
  firstError: [string, unknown] | undefined;
  isSubmitting: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  onLogin: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};

export function SignUpForm({
  children,
  control,
  register,
  errors,
  firstError,
  isSubmitting,
  onSubmit,
  onLogin,
}: SignUpFormProps) {
  return (
    <div className="max-w-md rounded-2xl bg-white p-4">
      {/* Logo */}
      <div className="mb-3 flex cursor-pointer items-center justify-center">
        <Image className="h-24 w-24 rounded-full" src={logo} alt="logo" />
      </div>
      <div className="mb-6 flex justify-center">
        <h1 className="text-center text-3xl text-blue-800">SIGN UP</h1>
      </div>

      {/* Sign UP Form */}
      <form onSubmit={onSubmit} autoComplete="off" className="flex flex-col space-y-4">
        {/* Name Input */}
        <InputField
          id="name"
          type="text"
          register={register}
          testid="name"
          error={firstError && firstError[0] === "name" && errors.name?.message}
          dataTest="signup-name"
        />

        {/* Username Input */}
        <InputField
          id="username"
          type="text"
          register={register}
          testid="username"
          error={firstError && firstError[0] === "username" && errors.username?.message}
          dataTest="signup-username"
        />
        {/* email*/}
        <InputField
          id="email"
          type="text"
          register={register}
          testid="email"
          error={
            firstError &&
            firstError[0] !== "name" &&
            firstError[0] !== "username" &&
            errors.email &&
            errors.email?.message
          }
          dataTest="signup-email"
        />

        <Controller
          name="phoneNumber"
          control={control}
          rules={{
            required: "Phone number is required",
            validate: (value) =>
              (value?.length > 0 && value?.length < 12) || "Please enter a valid phone number",
          }}
          render={({ field }) => {
            return (
              <PhoneInput
                data-testid="PhoneNumber"
                id="phoneNumber"
                {...field}
                error={
                  firstError &&
                  firstError[0] === "phoneNumber" &&
                  !errors.email &&
                  errors.phoneNumber?.message
                }
              />
            );
          }}
        />

        {/* Password Input */}
        <InputField
          id="password"
          type="password"
          register={register}
          testid="password"
          error={
            firstError && firstError[0] === "password" && !errors.email && errors.password?.message
          }
          dataTest="signup-password"
        />

        {/* Repeat Password Input */}
        <InputField
          id="repeatPassword"
          type="password"
          register={register}
          testid="repeatPassword"
          error={firstError && firstError[0] === "repeatPassword" && errors.repeatPassword?.message}
          dataTest="signup-repeatPassword"
        />
        {errors.root && (
          <div className="mx-auto mt-4 text-sm text-red-700" data-testid="root-error">
            {errors.root.message}
          </div>
        )}
        {/* { <div className="mt-4">
                    <ReCAPTCHA
                        data-testid="Recaptcha"
                        sitekey="6LcM_ZoqAAAAAJ3-KONvHtQpiIYC919l4oTz6qbE"
                        onChange={handleCaptchaChange}
                    />
                </div>} */}
        {errors.root && (
          <div className="mx-auto mt-4 text-sm font-semibold text-red-700" data-testid="root-error">
            {errors.root.message}
          </div>
        )}
        {/* Submit Button */}

        <button data-testid="submit" type="submit" className="btn" disabled={isSubmitting}>
          {isSubmitting ? "Submitting..." : "Create account"}
        </button>
      </form>

      {/* Log in link */}
      <div className="mt-4 flex justify-center">
        <p>
          Do you have an account?{" "}
          <a
            className="cursor-pointer px-1 font-semibold text-blue-700"
            href="#"
            onClick={onLogin}
            data-test="signup-loginButton"
          >
            Log in
          </a>
        </p>
      </div>

      {/* Social signup Options */}
      <div className={`${isSubmitting && "invisible"} w-full`}>{children}</div>
    </div>
  );
}
