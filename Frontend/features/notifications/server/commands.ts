import "server-only";

import type { CreateTargetInput } from "@/features/notifications/contract/inputs";
import type {
  NotificationCapabilities,
  NotificationTarget,
} from "@/features/notifications/domain/notifications";
import {
  createTarget,
  getCapabilities,
  listTargets,
  revokeTarget,
} from "@/features/notifications/server/gateway";
import { getAccessToken, requireSession } from "@/shared/server/auth";

async function getAuthToken(): Promise<string> {
  await requireSession();
  const token = getAccessToken();
  if (!token) throw new Error("No access token");
  return token;
}

export async function createTargetCommand(input: CreateTargetInput): Promise<NotificationTarget> {
  const token = await getAuthToken();
  return createTarget(token, input);
}

export async function listTargetsCommand(): Promise<NotificationTarget[]> {
  const token = await getAuthToken();
  return listTargets(token);
}

export async function revokeTargetCommand(targetId: string): Promise<void> {
  const token = await getAuthToken();
  return revokeTarget(token, targetId);
}

export async function getCapabilitiesCommand(): Promise<NotificationCapabilities> {
  const token = await getAuthToken();
  return getCapabilities(token);
}
