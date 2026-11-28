import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';

/** Deliberately raised notification failures; HTTP status mapping stays in `ErrorMapper`. */
export class UnsupportedHandleException extends DomainException {
  readonly code = ErrorCode.UNSUPPORTED_HANDLE;

  constructor(platform: NotificationTargetRecord['platform']) {
    super(
      `UNSUPPORTED_HANDLE: notification handle platform "${platform}" is not supported by this provider`,
    );
  }
}

export class TargetLimitException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_LIMIT_EXCEEDED;

  constructor() {
    super('Notification target limit reached');
  }
}

export class TargetNotFoundException extends DomainException {
  readonly code = ErrorCode.NOTIFICATION_TARGET_NOT_FOUND;

  constructor() {
    super('Notification target not found');
  }
}

export class ProviderDeliveryFailedException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(cause: unknown) {
    super('Notification provider delivery failed', { cause });
  }
}

export class StoredHandleInvalidException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(cause: unknown) {
    super('Stored notification handle is invalid', { cause });
  }
}

export class StoredPayloadInvalidException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(fields: string, cause: unknown) {
    super(`Stored notification payload is invalid (${fields})`, { cause });
  }
}
