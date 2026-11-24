import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import * as webpush from 'web-push';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import type {
  NotificationDelivery,
  NotificationSender,
} from '@/core/notifications/notification-sender.js';
import type { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';

const PUSH_TTL_SECONDS = 86_400;

class WebPushDeliveryException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(message: string, cause: unknown) {
    super(message, { cause });
  }
}

/** Sends IDs-only Web Push messages through the provider-agnostic sender port. */
@injectable()
export class WebPushNotificationSender implements NotificationSender {
  constructor(
    @inject(CORE_TYPES.Config) config: AppConfig,
    @inject(NOTIFICATION_TYPES.WebPushSubscriptionCodec)
    private readonly codec: WebPushSubscriptionCodec,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
  ) {
    const { vapidSubject, vapidPublicKey, vapidPrivateKey } = config.notifications;

    if (!(vapidSubject && vapidPublicKey && vapidPrivateKey)) {
      throw new Error('Web Push sender requires VAPID configuration');
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  async send(input: NotificationDelivery): Promise<void> {
    const subscription = this.codec.decode(input.handle);
    const payload = JSON.stringify({
      type: input.type,
      chatId: input.chatId,
      messageId: input.messageId,
      senderId: input.senderId,
      ...(input.mentionedUserId === null ? {} : { mentionedUserId: input.mentionedUserId }),
      occurredAt: input.occurredAt,
    });

    try {
      await webpush.sendNotification(subscription, payload, {
        TTL: PUSH_TTL_SECONDS,
        topic: input.deliveryId.replaceAll('-', ''),
      });
    } catch (error) {
      const statusCode = this.statusCodeOf(error);
      const context: Record<string, unknown> = {
        deliveryId: input.deliveryId,
        targetId: input.targetId,
        handleHash: input.handleHash,
        platform: input.platform,
      };

      if (statusCode !== undefined) {
        context['statusCode'] = statusCode;
      }

      this.logger.warn(context, 'Web Push delivery failed');
      throw new WebPushDeliveryException('Web Push delivery failed', error);
    }
  }

  private statusCodeOf(error: unknown): number | undefined {
    return error instanceof webpush.WebPushError ? error.statusCode : undefined;
  }
}
