import { describe, expect, it } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import {
  ChannelAdminRequiredException,
  E2eeDeviceConflictException,
  E2eeNotAllowedException,
  GroupFullException,
  GroupInviteNotFoundException,
  InvalidCredentialsException,
  MediaInfectedException,
  MediaScanUnavailableException,
  NotChatMemberException,
  OwnerCannotLeaveException,
  UserBlockedException,
} from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import { ErrorMapper } from '@/core/errors/error-mapper.js';
import { combineErrorCatalogs } from '@/core/errors/module-error-catalog.js';
import { e2eeErrorCatalog } from '@/modules/e2ee/logic/e2ee.errors.js';
import { mediaErrorCatalog } from '@/modules/media/logic/media.errors.js';
import { messageErrorCatalog } from '@/modules/messages/logic/message.errors.js';
import {
  TargetLimitException,
  TargetNotFoundException,
  UnsupportedHandleException,
} from '@/modules/notifications/data/notification-errors.js';
import { notificationErrorCatalog } from '@/modules/notifications/logic/notification.errors.js';

const config = { nodeEnv: 'test' } as AppConfig;
const unregistered = (): ErrorMapper => new ErrorMapper(config);
const registered = (): ErrorMapper => {
  const mapper = unregistered();
  combineErrorCatalogs(
    messageErrorCatalog,
    e2eeErrorCatalog,
    mediaErrorCatalog,
    notificationErrorCatalog,
  ).register(mapper);

  return mapper;
};

describe('module error catalogs (A13)', () => {
  it('leaves module codes unmapped until their catalog is registered', () => {
    expect(unregistered().map(new GroupFullException()).status).toBe(500);
    expect(unregistered().map(new MediaInfectedException()).status).toBe(500);
  });

  it.each([
    [new UserBlockedException(), 403, ErrorCode.USER_BLOCKED],
    [new NotChatMemberException(), 403, ErrorCode.NOT_CHAT_MEMBER],
    [new GroupFullException(), 409, ErrorCode.GROUP_FULL],
    [new OwnerCannotLeaveException(), 409, ErrorCode.OWNER_CANNOT_LEAVE],
    [new GroupInviteNotFoundException(), 404, ErrorCode.GROUP_INVITE_NOT_FOUND],
    [new ChannelAdminRequiredException(), 403, ErrorCode.CHANNEL_ADMIN_REQUIRED],
    [new E2eeDeviceConflictException(), 409, ErrorCode.E2EE_DEVICE_CONFLICT],
    [new E2eeNotAllowedException(), 403, ErrorCode.E2EE_NOT_ALLOWED],
    [new MediaInfectedException(), 422, ErrorCode.MEDIA_INFECTED],
    [new MediaScanUnavailableException(), 503, ErrorCode.MEDIA_SCAN_UNAVAILABLE],
    [new TargetNotFoundException(), 404, ErrorCode.NOTIFICATION_TARGET_NOT_FOUND],
    [new TargetLimitException(), 409, ErrorCode.NOTIFICATION_TARGET_LIMIT_EXCEEDED],
    [new UnsupportedHandleException('ios'), 400, ErrorCode.UNSUPPORTED_HANDLE],
  ])('registers %s with its existing status and code', (error, status, code) => {
    expect(registered().map(error)).toMatchObject({ status, code });
  });

  it('keeps core auth statuses and rejects conflicting registrations', () => {
    const mapper = registered();
    expect(mapper.map(new InvalidCredentialsException()).status).toBe(401);
    expect(() => mapper.registerDomainStatus(ErrorCode.NOT_CHAT_MEMBER, 404)).toThrow(/conflict/i);
  });
});
