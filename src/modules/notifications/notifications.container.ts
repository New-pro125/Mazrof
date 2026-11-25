import { randomBytes } from 'node:crypto';
import { Container } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { RequestScopeMiddleware } from '@/core/http/middleware/request-scope.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';
import type { NotificationSender } from '@/core/notifications/notification-sender.js';
import { LoggingNotificationSender } from '@/modules/notifications/data/logging-notification-sender.js';
import { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import { PostgresNotificationOutboxRepository } from '@/modules/notifications/data/postgres-notification-outbox.repository.js';
import { PostgresNotificationTargetRepository } from '@/modules/notifications/data/postgres-notification-target.repository.js';
import { WebPushClient } from '@/modules/notifications/data/web-push.client.js';
import { WebPushNotificationSender } from '@/modules/notifications/data/web-push-notification-sender.js';
import { WebPushSubscriptionCodec } from '@/modules/notifications/data/web-push-subscription.codec.js';
import { NotificationDeliveryWorker } from '@/modules/notifications/logic/notification-delivery.worker.js';
import { NotificationPayloadCodec } from '@/modules/notifications/logic/notification-payload.codec.js';
import { NotificationPublisherService } from '@/modules/notifications/logic/notification-publisher.service.js';
import { NotificationReconciler } from '@/modules/notifications/logic/notification-reconciler.service.js';
import { NotificationTargetService } from '@/modules/notifications/logic/notification-target.service.js';
import type { NotificationEnqueuer } from '@/modules/notifications/logic/ports/notification-enqueuer.js';
import type { NotificationOutboxRepository } from '@/modules/notifications/logic/ports/notification-outbox.repository.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
import { TargetHandleAdapter } from '@/modules/notifications/logic/target-handle.adapter.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';
import { NotificationTargetController } from '@/modules/notifications/web/notification-target.controller.js';
import { NotificationsRouter } from '@/modules/notifications/web/notifications.router.js';

/** Child container for the notifications module. */
export class NotificationsContainer extends Container {
  constructor(root: Container) {
    super({ parent: root });

    const config = root.get<AppConfig>(CORE_TYPES.Config);
    const key = config.notifications.encryptionKey ?? randomBytes(32);

    this.bind<RequestScopeMiddleware>(NOTIFICATION_TYPES.RequestScope).toConstantValue(
      new RequestScopeMiddleware(this),
    );
    this.bind<NotificationTargetCipher>(
      NOTIFICATION_TYPES.NotificationTargetCipher,
    ).toConstantValue(new NotificationTargetCipher(key));
    this.bind<WebPushSubscriptionCodec>(
      NOTIFICATION_TYPES.WebPushSubscriptionCodec,
    ).toConstantValue(new WebPushSubscriptionCodec());
    this.bind<NotificationPayloadCodec>(NOTIFICATION_TYPES.NotificationPayloadCodec)
      .to(NotificationPayloadCodec)
      .inSingletonScope();
    this.bind<WebPushClient>(NOTIFICATION_TYPES.WebPushClient).to(WebPushClient).inSingletonScope();
    this.bind<TargetHandleAdapter>(NOTIFICATION_TYPES.TargetHandleAdapter)
      .to(TargetHandleAdapter)
      .inSingletonScope();
    this.bind<NotificationTargetRepository>(NOTIFICATION_TYPES.NotificationTargetRepository)
      .to(PostgresNotificationTargetRepository)
      .inSingletonScope();
    this.bind<NotificationOutboxRepository>(NOTIFICATION_TYPES.NotificationOutboxRepository)
      .to(PostgresNotificationOutboxRepository)
      .inSingletonScope();
    this.bind<NotificationDeliveryQueue>(NOTIFICATION_TYPES.NotificationDeliveryQueue)
      .to(NotificationDeliveryQueue)
      .inSingletonScope();
    this.bind<NotificationEnqueuer>(NOTIFICATION_TYPES.NotificationEnqueuer).toDynamicValue(() =>
      this.get<NotificationDeliveryQueue>(NOTIFICATION_TYPES.NotificationDeliveryQueue),
    );
    this.bind<NotificationPublisherService>(NOTIFICATION_TYPES.NotificationPublisherService)
      .to(NotificationPublisherService)
      .inSingletonScope();
    this.bind<LoggingNotificationSender>(NOTIFICATION_TYPES.LoggingNotificationSender)
      .to(LoggingNotificationSender)
      .inSingletonScope();
    this.bind<WebPushNotificationSender>(NOTIFICATION_TYPES.WebPushNotificationSender)
      .to(WebPushNotificationSender)
      .inSingletonScope();

    const sender =
      config.notifications.provider === 'webpush'
        ? this.get<WebPushNotificationSender>(NOTIFICATION_TYPES.WebPushNotificationSender)
        : this.get<LoggingNotificationSender>(NOTIFICATION_TYPES.LoggingNotificationSender);

    this.bind<NotificationSender>(CORE_TYPES.NotificationSender).toConstantValue(sender);
    this.bind<NotificationDeliveryWorker>(NOTIFICATION_TYPES.NotificationDeliveryWorker)
      .to(NotificationDeliveryWorker)
      .inSingletonScope();
    this.bind<NotificationReconciler>(NOTIFICATION_TYPES.NotificationReconciler)
      .to(NotificationReconciler)
      .inSingletonScope();
    this.bind<NotificationTargetService>(NOTIFICATION_TYPES.NotificationTargetService)
      .to(NotificationTargetService)
      .inSingletonScope();
    this.bind<NotificationTargetController>(NOTIFICATION_TYPES.NotificationTargetController).to(
      NotificationTargetController,
    );
    this.bind<NotificationsRouter>(NOTIFICATION_TYPES.NotificationsRouter)
      .to(NotificationsRouter)
      .inSingletonScope();

    if (root.isBound(CORE_TYPES.NotificationPublisher)) {
      root.unbind(CORE_TYPES.NotificationPublisher);
    }
    root
      .bind<NotificationPublisher>(CORE_TYPES.NotificationPublisher)
      .toConstantValue(
        this.get<NotificationPublisherService>(NOTIFICATION_TYPES.NotificationPublisherService),
      );
  }
}
