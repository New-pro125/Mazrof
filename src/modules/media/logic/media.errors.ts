import { ErrorCode } from '@/core/errors/error-code.js';
import type { ModuleErrorCatalog } from '@/core/errors/module-error-catalog.js';

/** Upload and scan status policy owned by the media module. */
export const mediaErrorCatalog: ModuleErrorCatalog = {
  register(mapper) {
    mapper.registerDomainStatus(ErrorCode.MEDIA_SCAN_UNAVAILABLE, 503);
    mapper.registerDomainStatus(ErrorCode.MEDIA_INFECTED, 422);
    mapper.registerDomainStatus(ErrorCode.MEDIA_NOT_READY, 409);
    mapper.registerDomainStatus(ErrorCode.MEDIA_IN_USE, 409);
  },
};
