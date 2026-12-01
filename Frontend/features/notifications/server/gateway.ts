import "server-only";

import { z } from "zod";

import {
  notificationCapabilitiesDtoSchema,
  targetDtoSchema,
} from "@/features/notifications/contract/dto";
import type { CreateTargetInput } from "@/features/notifications/contract/inputs";
import type {
  NotificationCapabilities,
  NotificationTarget,
} from "@/features/notifications/domain/notifications";
import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid Notifications response", error);
  }
}

function toDomainTarget(dto: z.infer<typeof targetDtoSchema>): NotificationTarget {
  return {
    id: dto.id,
    platform: dto.platform,
    handleHash: dto.handleHash,
    handleHint: dto.handleHint,
    label: dto.label,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

export async function createTarget(
  token: string,
  input: CreateTargetInput,
): Promise<NotificationTarget> {
  const raw = await backendFetch<unknown>(`/api/notifications/targets`, {
    cache: "no-store",
    token,
    method: "POST",
    body: JSON.stringify(input),
  });
  return toDomainTarget(parse(targetDtoSchema, raw));
}

export async function listTargets(token: string): Promise<NotificationTarget[]> {
  const raw = await backendFetch<unknown>(`/api/notifications/targets`, {
    cache: "no-store",
    token,
  });
  return parse(z.array(targetDtoSchema), raw).map(toDomainTarget);
}

export async function revokeTarget(token: string, targetId: string): Promise<void> {
  await backendFetchEnvelope<null>(`/api/notifications/targets/${targetId}`, {
    cache: "no-store",
    token,
    method: "DELETE",
  });
}

export async function getCapabilities(token: string): Promise<NotificationCapabilities> {
  const raw = await backendFetch<unknown>(`/api/notifications/capabilities`, {
    cache: "no-store",
    token,
  });
  const dto = parse(notificationCapabilitiesDtoSchema, raw);
  return {
    enabled: dto.enabled,
    provider: dto.provider,
    webPush: dto.webPush ? { vapidPublicKey: dto.webPush.vapidPublicKey } : null,
  };
}
