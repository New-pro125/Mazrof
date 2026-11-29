import { z } from "zod";

import type { StoragePreferences } from "../domain/settings";

export const storageDtoSchema = z.object({
  autoDownloadSizeLimit: z.number().int().min(1).max(500),
  maxLimitFileSize: z.number().int().min(1).max(500),
});

export const updateStorageSchema = storageDtoSchema
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "At least one storage preference must be provided",
  });

export function toStoragePreferences(dto: z.infer<typeof storageDtoSchema>): StoragePreferences {
  return {
    autoDownloadSizeLimit: dto.autoDownloadSizeLimit,
    maxLimitFileSize: dto.maxLimitFileSize,
  };
}
