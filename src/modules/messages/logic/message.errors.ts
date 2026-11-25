import { ErrorCode } from '@/core/errors/error-code.js';
import type { ModuleErrorCatalog } from '@/core/errors/module-error-catalog.js';

/** Chat, group, and channel status policy owned by the messages module. */
export const messageErrorCatalog: ModuleErrorCatalog = {
  register(mapper) {
    mapper.registerDomainStatus(ErrorCode.USER_BLOCKED, 403);
    mapper.registerDomainStatus(ErrorCode.NOT_CHAT_MEMBER, 403);
    mapper.registerDomainStatus(ErrorCode.GROUP_FULL, 409);
    mapper.registerDomainStatus(ErrorCode.OWNER_CANNOT_LEAVE, 409);
    mapper.registerDomainStatus(ErrorCode.OWNER_ROLE_IMMUTABLE, 409);
    mapper.registerDomainStatus(ErrorCode.GROUP_INVITE_NOT_FOUND, 404);
    mapper.registerDomainStatus(ErrorCode.GROUP_INVITE_INVALID, 404);
    mapper.registerDomainStatus(ErrorCode.CHANNEL_ADMIN_REQUIRED, 403);
  },
};
