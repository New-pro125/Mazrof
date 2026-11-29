import { publicConfig } from "@/shared/config/env";
import { HttpError, UnauthorizedError } from "@/shared/lib/errors";

type Envelope<T> = {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
};

export async function clientFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${publicConfig.apiBaseUrl}${path}`, {
    ...init,
    cache: "no-store",
  });
  if (response.status === 204) return null as T;
  const payload = (await response.json().catch(() => null)) as Envelope<T> | null;
  if (!response.ok || !payload?.success) {
    const message = payload?.error?.message ?? response.statusText ?? "Request failed";
    if (response.status === 401) throw new UnauthorizedError(message);
    throw new HttpError(payload?.error?.code ?? "HTTP_ERROR", message, response.status);
  }
  return payload.data as T;
}

export type HTTPMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

export type ApiRequest = {
  endpoint: string;
  method: HTTPMethod;
  credentials?: "include";
  body?: unknown;
  cache: "force-cache" | "no-store" | "no-cache";
  revalidate?: number;
  headers?: Record<string, string>;
};

async function apiHandler({
  endpoint,
  method,
  credentials,
  headers,
  body,
  cache,
  revalidate,
}: ApiRequest) {
  try {
    const options = {
      method,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      revalidate: revalidate ?? false,
      cache,
      credentials,
    };
    const response = await fetch(endpoint, options);
    if (method === "DELETE" && response.ok) return;
    const data = await response.json();
    return data;
  } catch (error) {
    console.error(`An error occurred while Call this Endpoint: ${endpoint}`);
    throw error;
  }
}
// eslint-disable-next-line import/no-default-export -- characterization tests import the default export
export default apiHandler;
