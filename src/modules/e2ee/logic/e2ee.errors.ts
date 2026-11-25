import { ErrorCode } from '@/core/errors/error-code.js';
import type { ModuleErrorCatalog } from '@/core/errors/module-error-catalog.js';

/** E2EE device and prekey status policy owned by the E2EE module. */
export const e2eeErrorCatalog: ModuleErrorCatalog = {
  register(mapper) {
    mapper.registerDomainStatus(ErrorCode.E2EE_DEVICE_CONFLICT, 409);
    mapper.registerDomainStatus(ErrorCode.E2EE_DEVICE_NOT_FOUND, 404);
    mapper.registerDomainStatus(ErrorCode.E2EE_PREKEY_EXHAUSTED, 409);
    mapper.registerDomainStatus(ErrorCode.E2EE_NOT_ALLOWED, 403);
  },
};
