"use client";

import type React from "react";

import {
  type FieldErrors,
  type ForgetPasswordFormValues,
  type UseFormRegister,
} from "../../ui-form-types";

type ForgetPasswordFormProps = {
  register: UseFormRegister<ForgetPasswordFormValues>;
  errors: FieldErrors<ForgetPasswordFormValues> & { root?: { message?: string } };
  isSubmitting: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  onBackToLogin: (event: React.MouseEvent<HTMLAnchorElement>) => void;
};

export function ForgetPasswordForm({
  register,
  errors,
  isSubmitting,
  onSubmit,
  onBackToLogin,
}: ForgetPasswordFormProps) {
  return (
    <>
      <form onSubmit={onSubmit}>
        <div>
          <label className="px-1" htmlFor="Email">
            Email
          </label>
          <input
            id="Email"
            type="email"
            {...register("email")}
            placeholder="Enter your email"
            className="input-field"
          />
          {errors.email && <div className="m-1 text-sm text-red-700">{errors.email.message}</div>}
        </div>
        <button className="auth-buttons my-4 bg-blue-900 text-white" type="submit">
          Reset password
        </button>
        {errors.root && (
          <div className="mx-auto mt-4 text-sm text-red-700" data-testid="root-error">
            {errors.root.message}
          </div>
        )}
      </form>
      <div className="mt-4 flex items-center justify-center gap-2">
        <span className="block w-4 text-blue-900">
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" fill="currentColor">
            <path
              d="M24 12.001H2.914l5.294-5.295-.707-.707L1 12.501l6.5 6.5.707-.707-5.293-5.293H24v-1z"
              data-name="Left"
              stroke="currentColor"
              strokeWidth="1.7"
            />
          </svg>
        </span>
        <a
          className="flex cursor-pointer justify-center font-semibold text-blue-900"
          href="/login"
          onClick={onBackToLogin}
        >
          Back to log in
        </a>
      </div>
    </>
  );
}
