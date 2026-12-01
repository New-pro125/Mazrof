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
