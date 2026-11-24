import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type {
  NotificationDelivery,
  NotificationSender,
} from '@/core/notifications/notification-sender.js';

/** Provider-agnostic fake: records dispatch metadata without exposing handles or bodies. */
@injectable()
export class LoggingNotificationSender implements NotificationSender {
  constructor(@inject(CORE_TYPES.Logger) private readonly logger: Logger) {}

  send(input: NotificationDelivery): Promise<void> {
    this.logger.debug(
      {
        deliveryId: input.deliveryId,
        targetId: input.targetId,
        platform: input.platform,
        handleHash: input.handleHash,
        type: input.type,
      },
      'Notification dispatched by logging sender',
    );

    return Promise.resolve();
  }
}
