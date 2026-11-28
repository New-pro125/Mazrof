"use client";

import type React from "react";

import {
  type FieldErrors,
  type ResetPasswordFormValues,
  type UseFormRegister,
} from "../../ui-form-types";

type ResetPasswordFormProps = {
  register: UseFormRegister<ResetPasswordFormValues>;
  errors: FieldErrors<ResetPasswordFormValues> & { root?: { message?: string } };
  isSubmitting: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
};

export function ResetPasswordForm({
  register,
  errors,
  isSubmitting,
  onSubmit,
}: ResetPasswordFormProps) {
  return (
    <form onSubmit={onSubmit} noValidate role="form">
      <div>
        <label htmlFor="Password">Password</label>
        <input id="Password" type="password" {...register("password")} className="input-field" />
        {errors.password && <p className="m-1 text-sm text-red-700">{errors.password.message}</p>}
      </div>

      <div className="mt-4">
        <label htmlFor="Confirm Password">Confirm Password</label>
        <input
          id="Confirm Password"
          type="password"
          {...register("confirmPassword")}
          className="input-field"
        />
        {errors.confirmPassword && (
          <p className="m-1 text-sm text-red-700">{errors.confirmPassword.message}</p>
        )}
      </div>

      <button className="auth-buttons my-4 bg-blue-950 text-white" type="submit">
        Update Password
      </button>
      {errors.root && (
        <div className="mx-auto mt-4 text-sm text-red-700" data-testid="root-error">
          {errors.root.message}
        </div>
      )}
    </form>
  );
}
