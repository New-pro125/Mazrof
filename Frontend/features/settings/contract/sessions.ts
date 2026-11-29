import { z } from "zod";

import type { SessionItem } from "../domain/settings";

export const sessionsDtoSchema = z.array(
  z.object({
    id: z.string().uuid(),
    deviceName: z.string().nullable(),
    deviceType: z.string().nullable(),
    clientIp: z.string().nullable(),
    userAgent: z.string().nullable(),
    createdAt: z.string().datetime(),
    lastUsedAt: z.string().datetime().nullable(),
    expiresAt: z.string().datetime(),
    current: z.boolean(),
  }),
);

export function toSessions(dto: z.infer<typeof sessionsDtoSchema>): SessionItem[] {
  return dto.map((item) => ({
    id: item.id,
    deviceName: item.deviceName,
    deviceType: item.deviceType,
    clientIp: item.clientIp,
    userAgent: item.userAgent,
    createdAt: item.createdAt,
    lastUsedAt: item.lastUsedAt,
    expiresAt: item.expiresAt,
    current: item.current,
  }));
}
