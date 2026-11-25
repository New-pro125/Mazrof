import { ErrorCode } from '@/core/errors/error-code.js';
import type { ModuleErrorCatalog } from '@/core/errors/module-error-catalog.js';

/** Target and handle status policy owned by the notifications module. */
export const notificationErrorCatalog: ModuleErrorCatalog = {
  register(mapper) {
    mapper.registerDomainStatus(ErrorCode.NOTIFICATION_TARGET_NOT_FOUND, 404);
    mapper.registerDomainStatus(ErrorCode.NOTIFICATION_TARGET_LIMIT_EXCEEDED, 409);
    mapper.registerDomainStatus(ErrorCode.UNSUPPORTED_HANDLE, 400);
  },
};
