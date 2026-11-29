import { z } from 'zod';

export const storagePreferencesDtoSchema = z
  .object({
    autoDownloadSizeLimit: z.number().int().min(1).max(500),
    maxLimitFileSize: z.number().int().min(1).max(500),
  })
  .meta({ id: 'StoragePreferences' });

export const updateStoragePreferencesSchema = z
  .object({
    autoDownloadSizeLimit: z.number().int().min(1).max(500).optional(),
    maxLimitFileSize: z.number().int().min(1).max(500).optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one storage preference must be provided',
  });
