import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';

export interface CreateNotificationTargetInput {
  userId: string;
  platform: NotificationTargetRecord['platform'];
  handleCiphertext: string;
  handleIv: string;
  handleAuthTag: string;
  handleHash: string;
  handleHint: string;
  label: string | null;
}

export interface NotificationTargetRepository {
  create(input: CreateNotificationTargetInput): Promise<NotificationTargetRecord>;
  createWithinLimit(
    userId: string,
    maxActive: number,
    input: CreateNotificationTargetInput,
  ): Promise<NotificationTargetRecord | null>;
  listActive(userId: string): Promise<NotificationTargetRecord[]>;
  listActiveByUsers(userIds: readonly string[]): Promise<NotificationTargetRecord[]>;
  findActiveById(userId: string, id: string): Promise<NotificationTargetRecord | null>;
  countActive(userId: string): Promise<number>;
  revoke(userId: string, id: string, at: Date): Promise<boolean>;
}
