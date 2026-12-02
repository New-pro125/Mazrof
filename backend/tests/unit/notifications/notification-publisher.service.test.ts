import { describe, expect, it, vi } from 'vitest';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import { NotificationPayloadCodec } from '@/modules/notifications/logic/notification-payload.codec.js';
import { NotificationPublisherService } from '@/modules/notifications/logic/notification-publisher.service.js';

const ids = {
  chatId: '019a0000-0000-7000-8000-000000000001',
  messageId: '019a0000-0000-7000-8000-000000000002',
  senderId: '019a0000-0000-7000-8000-000000000003',
} as const;
const aliceId = '019a0000-0000-7000-8000-000000000011';
const bobId = '019a0000-0000-7000-8000-000000000012';
const at = new Date('2026-11-24T10:00:00.000Z').toISOString();

function target(userId: string, id = `target-${userId}`, createdAt = at): NotificationTargetRecord {
  return {
    id,
    userId,
    platform: 'web',
    handleCiphertext: 'cipher',
    handleIv: 'iv',
    handleAuthTag: 'tag',
    handleHash: `hash-${id}`,
    handleHint: '1234',
    label: null,
    createdAt: new Date(createdAt),
    updatedAt: new Date(createdAt),
  } as NotificationTargetRecord;
}

function setup() {
  const recipients = {
    listActiveUserIds: vi.fn(async () => [ids.senderId, aliceId, bobId]),
  };
  const mute = { isMuted: vi.fn(async (userId: string) => userId === bobId) };
  const targets = {
    listActiveByUsers: vi.fn(async (userIds: readonly string[]) =>
      userIds.map((userId) => target(userId)),
    ),
  };
  const outbox = {
    nextEventId: vi.fn(async () => 'event1'),
    createMany: vi.fn(
      async (
        _rows: readonly {
          eventId?: string;
          userId: string;
          targetId: string;
          type?: string;
          payload?: Record<string, unknown>;
        }[],
      ) => [{ id: 'row1' }, { id: 'row2' }] as never[],
    ),
  };
  const queue = { enqueue: vi.fn(async () => undefined) };
  const logger = { warn: vi.fn() };
  const service = new NotificationPublisherService(
    recipients as never,
    mute as never,
    targets as never,
    outbox as never,
    queue as never,
    logger as never,
    new NotificationPayloadCodec(),
  );

  return { service, recipients, mute, targets, outbox, queue, logger };
}

describe('NotificationPublisherService', () => {
  it('fans out message events to unmuted non-sender targets', async () => {
    const { service, outbox, queue } = setup();

    await service.publish({ type: 'message_created', ...ids, occurredAt: at });

    expect(outbox.createMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ userId: aliceId, targetId: `target-${aliceId}` }),
      ]),
    );
    const rows = outbox.createMany.mock.calls[0]?.[0] ?? [];
    expect(rows.map((row) => row.userId)).not.toContain(ids.senderId);
    expect(rows.map((row) => row.userId)).not.toContain(bobId);
    expect(queue.enqueue).toHaveBeenCalledWith('row1');
    expect(queue.enqueue).toHaveBeenCalledWith('row2');
  });

  it('uses only mentioned users for mention events', async () => {
    const { service, outbox, mute } = setup();
    mute.isMuted.mockResolvedValue(false);

    await service.publish({
      type: 'mention_created',
      ...ids,
      mentionedUserIds: [bobId, ids.senderId],
      occurredAt: at,
    });

    const rows = outbox.createMany.mock.calls[0]?.[0] ?? [];
    expect(rows.map((row) => row.userId)).toEqual([bobId]);
  });

  it('stores reply events without reply metadata', async () => {
    const { service, outbox } = setup();

    await service.publish({
      type: 'message_reply',
      ...ids,
      replyToMessageId: '019a0000-0000-7000-8000-000000000004',
      occurredAt: at,
    });

    const rows = outbox.createMany.mock.calls[0]?.[0] ?? [];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).not.toHaveProperty('replyToMessageId');
    expect(rows[0]?.type).toBe('message_reply');
  });

  it('creates one outbox row per active target for each user', async () => {
    const { service, outbox, queue, targets } = setup();
    targets.listActiveByUsers.mockResolvedValue([
      target(aliceId, 'alice-browser', '2026-11-01T00:00:00.000Z'),
      target(aliceId, 'alice-phone', '2026-11-20T00:00:00.000Z'),
    ]);

    await service.publish({ type: 'message_created', ...ids, occurredAt: at });

    const rows = outbox.createMany.mock.calls[0]?.[0] ?? [];
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.targetId)).toEqual(['alice-browser', 'alice-phone']);
    expect(new Set(rows.map((row) => row.eventId)).size).toBe(1);
    expect(queue.enqueue).toHaveBeenCalledWith('row1');
    expect(queue.enqueue).toHaveBeenCalledWith('row2');
  });

  it('logs enqueue failures without failing publish', async () => {
    const { service, logger, queue } = setup();
    queue.enqueue.mockRejectedValue(new Error('redis down'));

    await expect(
      service.publish({ type: 'message_created', ...ids, occurredAt: at }),
    ).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ outboxId: 'row1' }),
      'Notification enqueue failed',
    );
  });

  it('rejects an invalid event before resolving recipients', async () => {
    const { service, recipients } = setup();

    await expect(
      service.publish({
        type: 'message_created',
        chatId: 'not-a-uuid',
        messageId: ids.messageId,
        senderId: ids.senderId,
        occurredAt: at,
      } as never),
    ).rejects.toThrow();
    expect(recipients.listActiveUserIds).not.toHaveBeenCalled();
  });
});
