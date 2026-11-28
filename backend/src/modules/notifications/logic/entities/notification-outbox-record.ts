import type { NotificationEventType } from '@/core/notifications/notification-event.js';

export type NotificationOutboxStatus = 'pending' | 'sent' | 'failed' | 'dead';

/** Durable record of one event delivery to one recipient through one target. */
export class NotificationOutboxRecord {
  constructor(
    readonly id: string,
    readonly eventId: string,
    readonly targetId: string,
    readonly userId: string,
    readonly type: NotificationEventType,
    readonly payload: Record<string, unknown>,
    readonly status: NotificationOutboxStatus,
    readonly attempts: number,
    readonly lastError: string | null,
    readonly nextAttemptAt: Date,
    readonly sentAt: Date | null,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {}
}
