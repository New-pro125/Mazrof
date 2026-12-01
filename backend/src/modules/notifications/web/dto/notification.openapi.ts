/// <reference types="zod-openapi" />
import { z } from 'zod';
import {
  commonErrorResponses,
  conflictErrorResponse,
  noContentResponse,
  successEnvelope,
} from '@/core/http/openapi/openapi.schemas.js';
import type { OpenApiResponseContract, RouteContract } from '@/core/http/openapi/openapi.types.js';
import {
  createTargetSchema,
  notificationCapabilitiesSchema,
  targetParamsSchema,
  targetSchema,
} from '@/modules/notifications/web/dto/notification.schemas.js';

const bearerSecurity = [{ bearerAuth: [] }] as const;

const targetResponse = (description: string): OpenApiResponseContract => ({
  description,
  schema: successEnvelope(targetSchema, 'NotificationTargetResponse'),
});

export const notificationContracts = {
  getCapabilities: {
    operationId: 'notifications.getCapabilities',
    tags: ['Notifications'],
    summary: 'Get notification capabilities',
    security: bearerSecurity,
    responses: {
      200: {
        description: 'Notification capabilities',
        schema: successEnvelope(notificationCapabilitiesSchema, 'NotificationCapabilitiesResponse'),
      },
      ...commonErrorResponses,
    },
  },
  createTarget: {
    operationId: 'notifications.createTarget',
    tags: ['Notifications'],
    summary: 'Register a notification delivery target',
    security: bearerSecurity,
    request: { body: createTargetSchema },
    responses: {
      201: targetResponse('Target registered'),
      409: conflictErrorResponse,
      ...commonErrorResponses,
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
      ...commonErrorResponses,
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
      ...commonErrorResponses,
    },
  },
} satisfies Record<string, RouteContract>;
