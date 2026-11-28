// Form primitives and types shared by presentational auth components. Keeping
// this boundary at the feature root lets ui/components stay inside its layer
// bounds while using the exact form types owned by contract/ and client/.
export { Controller } from "react-hook-form";
export type { Control, FieldErrors, UseFormRegister } from "react-hook-form";
export type { LoginInput } from "./contract/login.inputs";
export type { RegisterInput } from "./contract/register.inputs";
export type {
  ForgetPasswordFormValues,
  ResetPasswordFormValues,
  SignupFormValues,
} from "./client/forms";
