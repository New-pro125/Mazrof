import type { NotificationEvent } from '@/core/notifications/notification-event.js';

export interface NotificationPublisher {
  publish(event: NotificationEvent): Promise<void>;
}
