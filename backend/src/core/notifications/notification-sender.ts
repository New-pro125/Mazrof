import type { NotificationEventType } from '@/core/notifications/notification-event.js';

export interface NotificationDelivery {
  readonly deliveryId: string;
  readonly targetId: string;
  readonly platform: 'web' | 'ios' | 'android' | 'custom';
  readonly handleHash: string;
  readonly handle: string;
  readonly type: NotificationEventType;
  readonly chatId: string;
  readonly messageId: string;
  readonly senderId: string;
  readonly mentionedUserId: string | null;
  readonly occurredAt: string;
}

export interface NotificationSender {
  send(input: NotificationDelivery): Promise<void>;
}
