"use server";

import {
  deviceRegistrationInputSchema,
  deviceListQueryInputSchema,
  userParamsInputSchema,
} from "@/features/e2ee/contract/inputs";
import type { E2eeDevice, E2eeDevicePage, E2eeCurrentDevice } from "@/features/e2ee/domain/e2ee";
import {
  getCurrentDeviceCommand,
  registerDeviceCommand,
  listMyDevicesCommand,
  listUserDevicesCommand,
  rotateDeviceCommand,
} from "@/features/e2ee/server/commands";
import { toActionError, type ActionResult } from "@/shared/lib/action-result";

export async function registerDeviceAction(raw: unknown): Promise<ActionResult<E2eeDevice>> {
  const parsed = deviceRegistrationInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid device registration input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const device = await registerDeviceCommand(parsed.data);
    return { ok: true, data: device };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function getCurrentDeviceAction(): Promise<ActionResult<E2eeCurrentDevice>> {
  try {
    const current = await getCurrentDeviceCommand();
    return { ok: true, data: current };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function listMyDevicesAction(raw: unknown): Promise<ActionResult<E2eeDevicePage>> {
  const parsed = deviceListQueryInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid query parameters",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const page = await listMyDevicesCommand(parsed.data);
    return { ok: true, data: page };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function listUserDevicesAction(raw: unknown): Promise<ActionResult<E2eeDevicePage>> {
  const parsed = userParamsInputSchema.merge(deviceListQueryInputSchema.partial()).safeParse(raw);

  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid request parameters",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const { userId, ...query } = parsed.data;
    const page = await listUserDevicesCommand(userId, query);
    return { ok: true, data: page };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}

export async function rotateDeviceAction(raw: unknown): Promise<ActionResult<E2eeDevice>> {
  const parsed = deviceRegistrationInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION",
        message: "Invalid device rotation input",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const device = await rotateDeviceCommand(parsed.data);
    return { ok: true, data: device };
  } catch (error) {
    return { ok: false, error: toActionError(error) };
  }
}
