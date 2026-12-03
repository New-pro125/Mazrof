import "server-only";

import { z } from "zod";

import {
  bundleDtoSchema,
  currentDeviceDtoSchema,
  deviceDtoSchema,
  listPaginationDtoSchema,
} from "@/features/e2ee/contract/dto";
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
import { ContractError } from "@/shared/lib/errors";
import { backendFetch, backendFetchEnvelope } from "@/shared/server/http";

function parse<T>(schema: { parse: (value: unknown) => T }, value: unknown): T {
  try {
    return schema.parse(value);
  } catch (error) {
    throw new ContractError("Invalid E2EE response", error);
  }
}

function toDomainDevice(dto: z.infer<typeof deviceDtoSchema>): E2eeDevice {
  return {
    deviceId: dto.deviceId,
    userId: dto.userId,
    identityPublicKey: dto.identityPublicKey,
    signingPublicKey: dto.signingPublicKey,
    identitySignature: dto.identitySignature,
    signedPrekeyId: dto.signedPrekeyId,
    hasOneTimePreKeys: dto.hasOneTimePreKeys,
    rotatedAt: dto.rotatedAt,
    createdAt: dto.createdAt,
  };
}

function toDomainBundle(dto: z.infer<typeof bundleDtoSchema>): E2eeBundle {
  return {
    deviceId: dto.deviceId,
    userId: dto.userId,
    signingPublicKey: dto.signingPublicKey,
    identityPublicKey: dto.identityPublicKey,
    identitySignature: dto.identitySignature,
    signedPrekey: {
      id: dto.signedPrekey.id,
      publicKey: dto.signedPrekey.publicKey,
      signature: dto.signedPrekey.signature,
    },
    oneTimePrekey: {
      id: dto.oneTimePrekey.id,
      publicKey: dto.oneTimePrekey.publicKey,
    },
  };
}

function toDomainPage(
  items: E2eeDevice[],
  pagination: z.infer<typeof listPaginationDtoSchema>,
): E2eeDevicePage {
  return {
    items,
    nextCursor: pagination.nextCursor,
    pageSize: pagination.pageSize,
  };
}

async function listDevices(
  path: string,
  token: string,
  query?: DeviceListQueryInput,
): Promise<E2eeDevicePage> {
  const params = new URLSearchParams();
  if (query?.limit) params.set("limit", String(query.limit));
  if (query?.cursor) params.set("cursor", query.cursor);

  const { data, meta } = await backendFetchEnvelope<unknown>(`${path}?${params.toString()}`, {
    cache: "no-store",
    token,
  });
  const devices = parse(z.array(deviceDtoSchema), data).map(toDomainDevice);
  const pagination = parse(listPaginationDtoSchema, meta?.pagination);

  return toDomainPage(devices, pagination);
}

export async function registerDevice(
  token: string,
  input: DeviceRegistrationInput,
): Promise<E2eeDevice> {
  const raw = await backendFetch<unknown>(`/api/e2ee/devices`, {
    cache: "no-store",
    token,
    method: "POST",
    body: JSON.stringify(input),
  });
  return toDomainDevice(parse(deviceDtoSchema, raw));
}

export async function listMyDevices(
  token: string,
  query?: DeviceListQueryInput,
): Promise<E2eeDevicePage> {
  return listDevices("/api/e2ee/devices", token, query);
}

export async function listUserDevices(
  token: string,
  userId: string,
  query?: DeviceListQueryInput,
): Promise<E2eeDevicePage> {
  return listDevices(`/api/e2ee/users/${userId}/devices`, token, query);
}

export async function getCurrentDevice(token: string): Promise<E2eeCurrentDevice> {
  const raw = await backendFetch<unknown>(`/api/e2ee/devices/current`, {
    cache: "no-store",
    token,
  });
  const dto = parse(currentDeviceDtoSchema, raw);

  return {
    deviceId: dto.deviceId,
    device: dto.device ? toDomainDevice(dto.device) : null,
  };
}

export async function rotateDevice(
  token: string,
  input: DeviceRegistrationInput,
): Promise<E2eeDevice> {
  const raw = await backendFetch<unknown>(`/api/e2ee/devices/rotate`, {
    cache: "no-store",
    token,
    method: "POST",
    body: JSON.stringify(input),
  });
  return toDomainDevice(parse(deviceDtoSchema, raw));
}

export async function replenishPrekeys(
  token: string,
  input: PrekeyReplenishmentInput,
): Promise<void> {
  await backendFetch<null>(`/api/e2ee/devices/prekeys`, {
    cache: "no-store",
    token,
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function fetchBundle(
  token: string,
  userId: string,
  deviceId: string,
): Promise<E2eeBundle> {
  const raw = await backendFetch<unknown>(`/api/e2ee/users/${userId}/devices/${deviceId}/bundle`, {
    cache: "no-store",
    token,
  });
  return toDomainBundle(parse(bundleDtoSchema, raw));
}
