"use server";

import {
  createTargetInputSchema,
  targetParamsInputSchema,
} from "@/features/notifications/contract/inputs";
import type {
  NotificationCapabilities,
  NotificationTarget,
} from "@/features/notifications/domain/notifications";
import {
  createTargetCommand,
  getCapabilitiesCommand,
  listTargetsCommand,
  revokeTargetCommand,
} from "@/features/notifications/server/commands";
import { toActionError, type ActionResult } from "@/shared/lib/action-result";

export async function createTargetAction(raw: unknown): Promise<ActionResult<NotificationTarget>> {
  const parsed = createTargetInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid target input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const target = await createTargetCommand(parsed.data);
    return { ok: true, data: target };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function listTargetsAction(): Promise<ActionResult<NotificationTarget[]>> {
  try {
    const targets = await listTargetsCommand();
    return { ok: true, data: targets };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function revokeTargetAction(raw: unknown): Promise<ActionResult<void>> {
  const parsed = targetParamsInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid target ID",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    await revokeTargetCommand(parsed.data.targetId);
    return { ok: true, data: undefined };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function getCapabilitiesAction(): Promise<ActionResult<NotificationCapabilities>> {
  try {
    const capabilities = await getCapabilitiesCommand();
    return { ok: true, data: capabilities };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
