import { describe, expect, it, vi } from 'vitest';
import { LoggingNotificationSender } from '@/modules/notifications/data/logging-notification-sender.js';
import { UnsupportedHandleException } from '@/modules/notifications/data/notification-errors.js';
import { NotificationDeliveryWorker } from '@/modules/notifications/logic/notification-delivery.worker.js';
import { NotificationPayloadCodec } from '@/modules/notifications/logic/notification-payload.codec.js';

const row = {
  id: 'row1',
  eventId: 'event1',
  targetId: 'target1',
  userId: 'alice',
  type: 'message_created',
  payload: {
    chatId: 'chat1',
    messageId: 'msg1',
    senderId: 'bob',
    occurredAt: '2026-11-24T10:00:00.000Z',
  },
  status: 'pending',
  attempts: 0,
  lastError: null,
  nextAttemptAt: new Date('2026-11-24T10:00:00.000Z'),
  sentAt: null,
  createdAt: new Date('2026-11-24T10:00:00.000Z'),
  updatedAt: new Date('2026-11-24T10:00:00.000Z'),
};

const target = {
  id: 'target1',
  userId: 'alice',
  platform: 'web',
  handleCiphertext: 'cipher',
  handleIv: 'iv',
  handleAuthTag: 'tag',
  handleHash: 'a'.repeat(64),
  handleHint: '1234',
  label: null,
};

function setup() {
  const outbox = {
    findById: vi.fn(async () => row),
    markSent: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    markDead: vi.fn(async () => undefined),
  };
  const targets = {
    findActiveById: vi.fn(async (): Promise<typeof target | null> => target),
  };
  const cipher = { decrypt: vi.fn(() => 'endpoint-1234') };
  const mute = { isMuted: vi.fn(async () => false) };
  const sender = { send: vi.fn(async () => undefined) };
  const logger = { error: vi.fn(), warn: vi.fn() };
  const config = { notifications: { maxAttempts: 3, backoffMs: 1000, queueConcurrency: 1 } };
  const worker = new NotificationDeliveryWorker(
    outbox as never,
    targets as never,
    cipher as never,
    mute as never,
    sender as never,
    logger as never,
    config as never,
    {} as never,
    new NotificationPayloadCodec(),
  );

  return { worker, outbox, targets, mute, sender, logger };
}

function job(attemptsMade: number) {
  return { id: 'job1', data: { outboxId: 'row1' }, attemptsMade } as never;
}

describe('NotificationDeliveryWorker', () => {
  it('delivers and marks sent', async () => {
    const { worker, outbox, sender } = setup();

    await worker.process(job(0));

    expect(sender.send).toHaveBeenCalledWith(
      expect.objectContaining({
        deliveryId: 'row1',
        targetId: 'target1',
        handle: 'endpoint-1234',
        chatId: 'chat1',
        messageId: 'msg1',
        senderId: 'bob',
        mentionedUserId: null,
      }),
    );
    expect(outbox.markSent).toHaveBeenCalledWith('row1', expect.any(Date));
  });

  it('suppresses delivery when the recipient muted after publish', async () => {
    const { worker, mute, sender, outbox } = setup();
    mute.isMuted.mockResolvedValue(true);

    await worker.process(job(0));

    expect(sender.send).not.toHaveBeenCalled();
    expect(outbox.markSent).toHaveBeenCalledWith('row1', expect.any(Date));
  });

  it('suppresses delivery when the target was revoked', async () => {
    const { worker, targets, sender, outbox } = setup();
    targets.findActiveById.mockResolvedValue(null);

    await worker.process(job(0));

    expect(sender.send).not.toHaveBeenCalled();
    expect(outbox.markSent).toHaveBeenCalledWith('row1', expect.any(Date));
  });

  it('rejects an invalid stored payload before calling the sender', async () => {
    const { worker, outbox, sender } = setup();
    outbox.findById.mockResolvedValueOnce({
      ...row,
      payload: { ...row.payload, body: 'secret' } as never,
    });

    await expect(worker.process(job(0))).rejects.toThrow();
    expect(sender.send).not.toHaveBeenCalled();
    expect(outbox.markSent).not.toHaveBeenCalled();
  });

  it('marks an unsupported legacy handle sent without retrying or dead-lettering', async () => {
    const { worker, targets, sender, outbox, logger } = setup();
    targets.findActiveById.mockResolvedValueOnce({ ...target, platform: 'ios' });
    sender.send.mockRejectedValueOnce(new UnsupportedHandleException('ios'));

    await expect(worker.process(job(0))).resolves.toBeUndefined();

    expect(outbox.markSent).toHaveBeenCalledWith('row1', expect.any(Date));
    expect(outbox.markFailed).not.toHaveBeenCalled();
    expect(outbox.markDead).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        deliveryId: 'row1',
        targetId: 'target1',
        platform: 'ios',
        handleHash: target.handleHash,
      }),
      'Skipping unsupported notification target',
    );
  });

  it('retries then dead-letters provider failures', async () => {
    const { worker, sender, outbox } = setup();
    sender.send.mockRejectedValue(new Error('provider down'));

    await expect(worker.process(job(1))).rejects.toThrow('provider down');
    expect(outbox.markFailed).toHaveBeenCalledWith(
      'row1',
      2,
      expect.any(Date),
      'provider down',
      expect.any(Date),
    );

    await expect(worker.process(job(2))).resolves.toBeUndefined();
    expect(outbox.markDead).toHaveBeenCalledWith('row1', 3, 'provider down', expect.any(Date));
  });
});

describe('LoggingNotificationSender', () => {
  it('logs identifiers and the hash without the decrypted handle or a message body', async () => {
    const debug = vi.fn();
    const sender = new LoggingNotificationSender({ debug } as never);

    await sender.send({
      deliveryId: 'row1',
      targetId: 'target1',
      platform: 'web',
      handleHash: 'a'.repeat(64),
      handle: 'endpoint-1234',
      type: 'message_created',
      chatId: 'chat1',
      messageId: 'msg1',
      senderId: 'bob',
      mentionedUserId: null,
      occurredAt: '2026-11-24T10:00:00.000Z',
    });

    const logged = JSON.stringify(debug.mock.calls[0]?.[0]);
    expect(logged).toContain('row1');
    expect(logged).toContain('a'.repeat(64));
    expect(logged).not.toContain('endpoint-1234');
    expect(logged).not.toContain('message body');
  });
});
