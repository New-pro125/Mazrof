import type { NotificationEvent } from '@/core/notifications/notification-event.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';

/** Default publisher used until the notifications module provides the real implementation. */
export class NoopNotificationPublisher implements NotificationPublisher {
  publish(_event: NotificationEvent): Promise<void> {
    return Promise.resolve();
  }
}
