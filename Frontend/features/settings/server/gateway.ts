import "server-only";

import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

import { blockedUsersDtoSchema } from "../contract/blocks";
import { meDtoSchema } from "../contract/me";
import { privacyDtoSchema, updatePrivacySchema } from "../contract/privacy";
import { sessionsDtoSchema } from "../contract/sessions";
import { storageDtoSchema, updateStorageSchema } from "../contract/storage";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid settings response", error);
  }
}

export async function fetchMe(token: string) {
  return parse(
    meDtoSchema,
    await backendFetch<unknown>("/api/auth/me", { cache: "no-store", token }),
  );
}

export async function fetchPrivacy(token: string) {
  return parse(
    privacyDtoSchema,
    await backendFetch<unknown>("/api/auth/me/privacy", { cache: "no-store", token }),
  );
}

export async function fetchBlockedUsers(token: string) {
  return parse(
    blockedUsersDtoSchema,
    await backendFetch<unknown>("/api/auth/me/blocks", { cache: "no-store", token }),
  );
}

export async function fetchSessions(token: string) {
  return parse(
    sessionsDtoSchema,
    await backendFetch<unknown>("/api/auth/sessions", { cache: "no-store", token }),
  );
}

export async function fetchStorage(token: string) {
  return parse(
    storageDtoSchema,
    await backendFetch<unknown>("/api/auth/me/storage-preferences", {
      cache: "no-store",
      token,
    }),
  );
}

export async function patchProfile(token: string, body: unknown) {
  return parse(
    meDtoSchema,
    await backendFetch<unknown>("/api/auth/me", {
      cache: "no-store",
      method: "PATCH",
      token,
      body: JSON.stringify(body),
    }),
  );
}

export async function patchPrivacy(token: string, body: unknown) {
  const input = updatePrivacySchema.parse(body);
  return parse(
    privacyDtoSchema,
    await backendFetch<unknown>("/api/auth/me/privacy", {
      cache: "no-store",
      method: "PATCH",
      token,
      body: JSON.stringify(input),
    }),
  );
}

export async function blockUser(token: string, userId: string) {
  await backendFetchEnvelope<null>("/api/auth/me/blocks", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ userId }),
  });
}

export async function unblockUser(token: string, userId: string) {
  await backendFetchEnvelope<null>(`/api/auth/me/blocks/${userId}`, {
    cache: "no-store",
    method: "DELETE",
    token,
  });
}

export async function revokeSession(token: string, sessionId: string) {
  await backendFetchEnvelope<null>(`/api/auth/sessions/${sessionId}`, {
    cache: "no-store",
    method: "DELETE",
    token,
  });
}

export async function setAvatar(token: string, mediaId: string) {
  return parse(
    meDtoSchema,
    await backendFetch<unknown>("/api/auth/me/avatar", {
      cache: "no-store",
      method: "POST",
      token,
      body: JSON.stringify({ mediaId }),
    }),
  );
}

export async function clearAvatar(token: string) {
  return parse(
    meDtoSchema,
    await backendFetch<unknown>("/api/auth/me/avatar", {
      cache: "no-store",
      method: "DELETE",
      token,
    }),
  );
}

export async function requestEmailChange(token: string, email: string) {
  const { message } = await backendFetchEnvelope<null>("/api/auth/me/email-change", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ email }),
  });
  return message ?? "Verification code sent to the new email address.";
}

export async function verifyEmailChange(token: string, code: string) {
  await backendFetchEnvelope<null>("/api/auth/me/email-change/verify", {
    cache: "no-store",
    method: "POST",
    token,
    body: JSON.stringify({ code }),
  });
}

export async function patchStorage(token: string, body: unknown) {
  const input = updateStorageSchema.parse(body);
  return parse(
    storageDtoSchema,
    await backendFetch<unknown>("/api/auth/me/storage-preferences", {
      cache: "no-store",
      method: "PATCH",
      token,
      body: JSON.stringify(input),
    }),
  );
}
