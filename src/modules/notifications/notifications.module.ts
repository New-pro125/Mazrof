import type { Router } from 'express';
import type { Container } from 'inversify';
import type { AppModule } from '@/core/modules/app.module.js';
import type { NotificationDeliveryQueue } from '@/modules/notifications/data/notification-delivery.queue.js';
import { NotificationsContainer } from '@/modules/notifications/notifications.container.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';
import type { NotificationsRouter } from '@/modules/notifications/web/notifications.router.js';

/** Registers the `/api/notifications` router in the application. */
export class NotificationsModule implements AppModule {
  readonly name = 'notifications';
  readonly mountPath = '/api/notifications';
  readonly router: Router;

  private readonly container: NotificationsContainer;

  constructor(root: Container) {
    this.container = new NotificationsContainer(root);
    this.router = this.container.get<NotificationsRouter>(
      NOTIFICATION_TYPES.NotificationsRouter,
    ).router;
  }

  configure(): void {}

  async dispose(): Promise<void> {
    if (this.container.isBound(NOTIFICATION_TYPES.NotificationDeliveryQueue)) {
      await this.container
        .get<NotificationDeliveryQueue>(NOTIFICATION_TYPES.NotificationDeliveryQueue)
        .close();
    }
    this.container.unbindAll();
  }
}
