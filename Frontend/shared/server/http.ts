import "server-only";

import { publicConfig } from "@/shared/config/env";
import { HttpError, UnauthorizedError } from "@/shared/lib/errors";

export type CachePolicy = "no-store" | { revalidate: number | false; tags: string[] };

type BackendFetchOptions = Omit<RequestInit, "cache" | "next"> & {
  cache: CachePolicy;
  token?: string;
};

type EnvelopeMeta = {
  requestId?: string;
  pagination?: { nextCursor?: string | null; [key: string]: unknown };
  [key: string]: unknown;
};

type Envelope<T> = {
  success: boolean;
  data?: T;
  message?: string;
  meta?: EnvelopeMeta;
  error?: { code: string; message: string; details?: unknown };
};

export type BackendResponse<T> = { data: T | null; message?: string; meta?: EnvelopeMeta };

export async function backendFetchEnvelope<T>(
  path: string,
  { cache, token, ...init }: BackendFetchOptions,
): Promise<BackendResponse<T>> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const cacheOptions =
    cache === "no-store"
      ? { cache: "no-store" as const }
      : { next: { revalidate: cache.revalidate, tags: cache.tags } };

  const response = await fetch(`${publicConfig.apiBaseUrl}${path}`, {
    ...init,
    headers,
    ...cacheOptions,
  } as RequestInit & { next?: { revalidate: number | false; tags: string[] } });

  if (response.status === 204) return { data: null as T };

  const payload = (await response.json().catch(() => null)) as Envelope<T> | null;
  if (!response.ok || !payload?.success) {
    const message = payload?.error?.message ?? response.statusText ?? "Backend request failed";
    if (response.status === 401) throw new UnauthorizedError(message);
    throw new HttpError(
      payload?.error?.code ?? "HTTP_ERROR",
      message,
      response.status,
      payload?.error?.details,
    );
  }

  return {
    data: (payload.data ?? null) as T | null,
    message: payload.message,
    ...(payload.meta ? { meta: payload.meta } : {}),
  };
}

export async function backendFetch<T>(path: string, options: BackendFetchOptions): Promise<T> {
  const { data } = await backendFetchEnvelope<T>(path, options);
  return data as T;
}

export async function putToExternalUrl(
  url: string,
  init: { headers?: HeadersInit; body: ArrayBuffer },
): Promise<void> {
  const response = await fetch(url, { ...init, method: "PUT", cache: "no-store" });
  if (!response.ok) {
    throw new HttpError(
      "HTTP_ERROR",
      `Upload failed with status ${response.status}`,
      response.status,
    );
  }
}
