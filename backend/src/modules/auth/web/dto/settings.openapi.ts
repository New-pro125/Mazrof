import { commonErrorResponses, successEnvelope } from '@/core/http/openapi/openapi.schemas.js';
import type { RouteContract } from '@/core/http/openapi/openapi.types.js';
import {
  storagePreferencesDtoSchema,
  updateStoragePreferencesSchema,
} from '@/modules/auth/web/dto/storage.schemas.js';

const bearerSecurity = [{ bearerAuth: [] }] as const;

export const settingsContracts = {
  getStoragePreferences: {
    operationId: 'auth.getStoragePreferences',
    tags: ['auth'],
    summary: 'Get storage upload preferences',
    security: bearerSecurity,
    responses: {
      200: {
        description: 'Storage preferences',
        schema: successEnvelope(storagePreferencesDtoSchema),
      },
      ...commonErrorResponses,
    },
  },
  updateStoragePreferences: {
    operationId: 'auth.updateStoragePreferences',
    tags: ['auth'],
    summary: 'Update storage upload preferences',
    security: bearerSecurity,
    request: { body: updateStoragePreferencesSchema },
    responses: {
      200: {
        description: 'Updated storage preferences',
        schema: successEnvelope(storagePreferencesDtoSchema),
      },
      ...commonErrorResponses,
    },
  },
} satisfies Record<string, RouteContract>;
