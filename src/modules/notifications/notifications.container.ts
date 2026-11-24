import { randomBytes } from 'node:crypto';
import { Container } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { RequestScopeMiddleware } from '@/core/http/middleware/request-scope.js';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import { PostgresNotificationTargetRepository } from '@/modules/notifications/data/postgres-notification-target.repository.js';
import { NotificationTargetService } from '@/modules/notifications/logic/notification-target.service.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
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
    this.bind<NotificationTargetRepository>(NOTIFICATION_TYPES.NotificationTargetRepository)
      .to(PostgresNotificationTargetRepository)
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
  }
}
