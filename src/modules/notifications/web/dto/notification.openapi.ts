/// <reference types="zod-openapi" />
import { z } from 'zod';
import {
  apiErrorResponseSchema,
  conflictErrorResponse,
  noContentResponse,
  successEnvelope,
} from '@/core/http/openapi/openapi.schemas.js';
import type { OpenApiResponseContract, RouteContract } from '@/core/http/openapi/openapi.types.js';
import {
  createTargetSchema,
  targetParamsSchema,
  targetSchema,
} from '@/modules/notifications/web/dto/notification.schemas.js';

const bearerSecurity = [{ bearerAuth: [] }] as const;

const targetResponse = (description: string): OpenApiResponseContract => ({
  description,
  schema: successEnvelope(targetSchema, 'NotificationTargetResponse'),
});

export const notificationContracts = {
  createTarget: {
    operationId: 'notifications.createTarget',
    tags: ['Notifications'],
    summary: 'Register a notification delivery target',
    security: bearerSecurity,
    request: { body: createTargetSchema },
    responses: {
      201: targetResponse('Target registered'),
      400: { description: 'Invalid input', schema: apiErrorResponseSchema },
      409: conflictErrorResponse,
    },
  },
  listTargets: {
    operationId: 'notifications.listTargets',
    tags: ['Notifications'],
    summary: 'List active notification targets',
    security: bearerSecurity,
    responses: {
      200: {
        description: 'Active targets',
        schema: successEnvelope(z.array(targetSchema), 'NotificationTargetListResponse'),
      },
    },
  },
  revokeTarget: {
    operationId: 'notifications.revokeTarget',
    tags: ['Notifications'],
    summary: 'Revoke a notification target',
    security: bearerSecurity,
    request: { params: targetParamsSchema },
    responses: {
      204: noContentResponse,
      404: { description: 'Target not found', schema: apiErrorResponseSchema },
    },
  },
} satisfies Record<string, RouteContract>;
