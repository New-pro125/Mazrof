"use client";

import type React from "react";

import Image from "next/image";

import logo from "../../../../public/images/logo.jpg";
import { type FieldErrors, type LoginInput, type UseFormRegister } from "../../ui-form-types";

type LoginFormProps = {
  children: React.ReactNode;
  register: UseFormRegister<LoginInput>;
  errors: FieldErrors<LoginInput> & { root?: { message?: string } };
  isSubmitting: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  onForgotPassword: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onSignup: (event: React.MouseEvent<HTMLButtonElement>) => void;
};

export function LoginForm({
  children,
  register,
  errors,
  isSubmitting,
  onSubmit,
  onForgotPassword,
  onSignup,
}: LoginFormProps) {
  return (
    <div className="w-full max-w-md rounded-2xl bg-white p-8">
      <div className="mb-3 flex cursor-pointer items-center justify-center">
        <Image className="h-24 w-24 rounded-full" src={logo} alt="logo" />
      </div>
      <div className="mb-6 flex justify-center">
        <h1 className="text-center text-3xl text-blue-800">LOGIN</h1>
      </div>
      <form className="flex flex-col space-y-4" onSubmit={onSubmit}>
        <div className="login-field">
          <label>Email</label>
          <input
            type="text"
            {...register("email")}
            className="input-field"
            data-testid="email"
            data-test="login-email"
          />
          {errors.email && (
            <div
              className="text-sm text-red-900"
              data-testid="email-error"
              data-test="login-email-error"
            >
              {errors.email.message}
            </div>
          )}
        </div>
        <div className="login-field">
          <label>Password</label>
          <input
            type="password"
            {...register("password")}
            className="input-field"
            data-testid="password"
            data-test="login-password"
          />
          {errors.password && (
            <div
              className="text-sm text-red-900"
              data-testid="password-error"
              data-test="login-password-error"
            >
              {errors.password.message}
            </div>
          )}
          {errors.root && (
            <div
              className="mx-auto mt-4 text-sm text-red-700"
              data-testid="root-error"
              data-test="login-error"
            >
              {errors.root.message}
            </div>
          )}
        </div>
        <div>
          <button type="button" disabled={isSubmitting} onClick={onForgotPassword} className="my-1">
            Forget Password?
          </button>
        </div>
        <div>
          <button className="btn" type="submit" disabled={isSubmitting} data-test="login-submit">
            {isSubmitting ? "Loading..." : "Login"}
          </button>
        </div>
      </form>
      <div className="mt-4 flex justify-center">
        <p>
          Do not have an account?
          <button className="cursor-pointer p-1 font-semibold text-blue-700" onClick={onSignup}>
            Sign Up
          </button>
        </p>
      </div>
      <div className={`${isSubmitting && "invisible"} w-full`}>{children}</div>
    </div>
  );
}
