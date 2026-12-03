import { AppError } from "./errors";

export type ActionErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "CONFLICT"
  | "NOT_CHAT_MEMBER"
  | "USER_BLOCKED"
  | "E2EE_NOT_ALLOWED"
  | "E2EE_DEVICE_CONFLICT"
  | "NOT_FOUND"
  | "HTTP_ERROR"
  | "CONTRACT_ERROR"
  | "INTERNAL";

export type ActionError = {
  code: ActionErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

type ValidationDetail = { path?: string; message?: string };

function toFieldErrors(details: unknown): Record<string, string[]> | undefined {
  if (!Array.isArray(details)) return undefined;
  const fieldErrors: Record<string, string[]> = {};
  for (const item of details) {
    if (typeof item !== "object" || item === null) continue;
    const detail = item as ValidationDetail;
    if (typeof detail.path !== "string" || typeof detail.message !== "string") continue;
    fieldErrors[detail.path] = [...(fieldErrors[detail.path] ?? []), detail.message];
  }
  return Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined;
}

export function toActionError(error: unknown): ActionError {
  if (error instanceof AppError) {
    const known: Record<string, ActionErrorCode> = {
      VALIDATION_ERROR: "VALIDATION",
      UNAUTHORIZED: "UNAUTHORIZED",
      FORBIDDEN: "FORBIDDEN",
      CONFLICT: "CONFLICT",
      RATE_LIMITED: "CONFLICT",
      NOT_CHAT_MEMBER: "NOT_CHAT_MEMBER",
      USER_BLOCKED: "USER_BLOCKED",
      E2EE_NOT_ALLOWED: "E2EE_NOT_ALLOWED",
      E2EE_DEVICE_CONFLICT: "E2EE_DEVICE_CONFLICT",
      NOT_FOUND: "NOT_FOUND",
      CONTRACT_ERROR: "CONTRACT_ERROR",
    };
    return {
      code: known[error.code] ?? "HTTP_ERROR",
      message: error.message,
      fieldErrors: toFieldErrors(error.details),
    };
  }
  return { code: "INTERNAL", message: "Something went wrong. Please try again." };
}
