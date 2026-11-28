import type { NotificationEvent } from '@/core/notifications/notification-event.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';

/** Permanent publisher used when notifications are disabled; it intentionally discards events. */
export class NoopNotificationPublisher implements NotificationPublisher {
  publish(_event: NotificationEvent): Promise<void> {
    return Promise.resolve();
  }
}
