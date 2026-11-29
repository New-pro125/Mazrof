import {
  commonErrorResponses,
  noContentResponse,
  successEnvelope,
} from '@/core/http/openapi/openapi.schemas.js';
import type { RouteContract } from '@/core/http/openapi/openapi.types.js';
import { setAvatarSchema } from '@/modules/auth/web/dto/avatar.schemas.js';
import {
  requestEmailChangeSchema,
  verifyEmailChangeSchema,
} from '@/modules/auth/web/dto/email-change.schemas.js';
import { meDtoSchema } from '@/modules/auth/web/dto/me.schemas.js';
import {
  storagePreferencesDtoSchema,
  updateStoragePreferencesSchema,
} from '@/modules/auth/web/dto/storage.schemas.js';

const bearerSecurity = [{ bearerAuth: [] }] as const;

export const settingsContracts = {
  setAvatar: {
    operationId: 'auth.setAvatar',
    tags: ['auth'],
    summary: 'Set profile avatar from an owned ready image',
    security: bearerSecurity,
    request: { body: setAvatarSchema },
    responses: {
      200: { description: 'Updated profile', schema: successEnvelope(meDtoSchema) },
      ...commonErrorResponses,
    },
  },
  clearAvatar: {
    operationId: 'auth.clearAvatar',
    tags: ['auth'],
    summary: 'Clear profile avatar',
    security: bearerSecurity,
    responses: {
      200: { description: 'Updated profile', schema: successEnvelope(meDtoSchema) },
      ...commonErrorResponses,
    },
  },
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
  requestEmailChange: {
    operationId: 'auth.requestEmailChange',
    tags: ['auth'],
    summary: 'Request a verified email change',
    security: bearerSecurity,
    request: { body: requestEmailChangeSchema },
    responses: {
      202: { description: 'Verification code sent to the new address' },
      ...commonErrorResponses,
    },
  },
  verifyEmailChange: {
    operationId: 'auth.verifyEmailChange',
    tags: ['auth'],
    summary: 'Commit a verified email change',
    security: bearerSecurity,
    request: { body: verifyEmailChangeSchema },
    responses: {
      204: noContentResponse,
      ...commonErrorResponses,
    },
  },
} satisfies Record<string, RouteContract>;
