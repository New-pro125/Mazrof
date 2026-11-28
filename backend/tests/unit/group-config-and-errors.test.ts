import { describe, expect, it } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import { GroupConfig } from '@/core/config/app.config.js';
import {
  ChannelAdminRequiredException,
  GroupFullException,
  GroupInviteInvalidException,
  GroupInviteNotFoundException,
  OwnerCannotLeaveException,
  OwnerRoleImmutableException,
} from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import { ErrorMapper } from '@/core/errors/error-mapper.js';
import { messageErrorCatalog } from '@/modules/messages/logic/message.errors.js';

const mapper = new ErrorMapper({ nodeEnv: 'test' } as AppConfig);
messageErrorCatalog.register(mapper);

describe('GroupConfig', () => {
  it('accepts a positive integer limit', () => {
    expect(new GroupConfig(256).maxMembers).toBe(256);
  });

  it('rejects zero, negative, and fractional limits', () => {
    for (const value of [0, -1, 1.5]) {
      expect(() => new GroupConfig(value)).toThrow('GROUP_MAX_MEMBERS must be a positive integer');
    }
  });
});

describe('group error mapping', () => {
  it('maps group-full and owner-cannot-leave to 409 with distinct codes', () => {
    expect(mapper.map(new GroupFullException())).toMatchObject({
      status: 409,
      code: ErrorCode.GROUP_FULL,
    });
    expect(mapper.map(new OwnerCannotLeaveException())).toMatchObject({
      status: 409,
      code: ErrorCode.OWNER_CANNOT_LEAVE,
    });
  });

  it('maps owner-role-immutable to 409 with a distinct code', () => {
    expect(mapper.map(new OwnerRoleImmutableException())).toMatchObject({
      status: 409,
      code: ErrorCode.OWNER_ROLE_IMMUTABLE,
    });
  });

  it('maps invite read and redeem failures to distinct 404 codes', () => {
    expect(mapper.map(new GroupInviteNotFoundException())).toMatchObject({
      status: 404,
      code: ErrorCode.GROUP_INVITE_NOT_FOUND,
    });
    expect(mapper.map(new GroupInviteInvalidException())).toMatchObject({
      status: 404,
      code: ErrorCode.GROUP_INVITE_INVALID,
    });
  });

  it('maps a subscriber post attempt to CHANNEL_ADMIN_REQUIRED', () => {
    expect(mapper.map(new ChannelAdminRequiredException())).toMatchObject({
      status: 403,
      code: ErrorCode.CHANNEL_ADMIN_REQUIRED,
    });
  });
});
