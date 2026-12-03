import "server-only";

import type {
  DeviceRegistrationInput,
  PrekeyReplenishmentInput,
  DeviceListQueryInput,
} from "@/features/e2ee/contract/inputs";
import type {
  E2eeDevice,
  E2eeBundle,
  E2eeDevicePage,
  E2eeCurrentDevice,
} from "@/features/e2ee/domain/e2ee";
import {
  registerDevice,
  getCurrentDevice,
  listMyDevices,
  listUserDevices,
  rotateDevice,
  replenishPrekeys,
  fetchBundle,
} from "@/features/e2ee/server/gateway";
import { getAccessToken, requireSession } from "@/shared/server/auth";

async function getAuthToken(): Promise<string> {
  await requireSession();
  const token = getAccessToken();
  if (!token) throw new Error("No access token");
  return token;
}

export async function registerDeviceCommand(input: DeviceRegistrationInput): Promise<E2eeDevice> {
  const token = await getAuthToken();
  return registerDevice(token, input);
}

export async function listMyDevicesCommand(query?: DeviceListQueryInput): Promise<E2eeDevicePage> {
  const token = await getAuthToken();
  return listMyDevices(token, query);
}

export async function getCurrentDeviceCommand(): Promise<E2eeCurrentDevice> {
  const token = await getAuthToken();
  return getCurrentDevice(token);
}

export async function listUserDevicesCommand(
  userId: string,
  query?: DeviceListQueryInput,
): Promise<E2eeDevicePage> {
  const token = await getAuthToken();
  return listUserDevices(token, userId, query);
}

export async function rotateDeviceCommand(input: DeviceRegistrationInput): Promise<E2eeDevice> {
  const token = await getAuthToken();
  return rotateDevice(token, input);
}

export async function replenishPrekeysCommand(input: PrekeyReplenishmentInput): Promise<void> {
  const token = await getAuthToken();
  return replenishPrekeys(token, input);
}

export async function fetchBundleCommand(userId: string, deviceId: string): Promise<E2eeBundle> {
  const token = await getAuthToken();
  return fetchBundle(token, userId, deviceId);
}
