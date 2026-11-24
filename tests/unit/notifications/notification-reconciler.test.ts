import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationReconciler } from '@/modules/notifications/logic/notification-reconciler.service.js';

function setup(findPending: ReturnType<typeof vi.fn>) {
  const queue = {
    enqueue: vi.fn((outboxId: string): Promise<void> => {
      void outboxId;
      return Promise.resolve();
    }),
  };
  const logger = { warn: vi.fn(), error: vi.fn() };
  const config = { notifications: { reconcileBatchSize: 2, relayIntervalMs: 60000 } };
  const reconciler = new NotificationReconciler(
    { findPending } as never,
    queue as never,
    logger as never,
    config as never,
  );

  return { reconciler, queue, logger };
}

describe('NotificationReconciler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('drains every pending batch with stable outbox ids', async () => {
    const findPending = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'row1' }, { id: 'row2' }])
      .mockResolvedValueOnce([{ id: 'row3' }])
      .mockResolvedValueOnce([]);
    const { reconciler, queue } = setup(findPending);

    expect(await reconciler.requeuePending()).toBe(3);
    expect(findPending).toHaveBeenCalledTimes(3);
    expect(findPending).toHaveBeenCalledWith(2);
    expect(queue.enqueue.mock.calls.map((call) => call[0])).toEqual(['row1', 'row2', 'row3']);
  });

  it('logs individual enqueue failures and continues the drain', async () => {
    const findPending = vi
      .fn()
      .mockResolvedValueOnce([{ id: 'row1' }, { id: 'row2' }])
      .mockResolvedValueOnce([]);
    const queue = {
      enqueue: vi.fn((id: string) =>
        id === 'row1' ? Promise.reject(new Error('redis down')) : Promise.resolve(),
      ),
    };
    const logger = { warn: vi.fn(), error: vi.fn() };
    const config = { notifications: { reconcileBatchSize: 2, relayIntervalMs: 60000 } };
    const reconciler = new NotificationReconciler(
      { findPending } as never,
      queue as never,
      logger as never,
      config as never,
    );

    expect(await reconciler.requeuePending()).toBe(2);
    expect(findPending).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ outboxId: 'row1' }),
      'Notification reconciliation enqueue failed',
    );
  });

  it('stops a drain when no row can be enqueued', async () => {
    const findPending = vi.fn().mockResolvedValue([{ id: 'row1' }, { id: 'row2' }]);
    const queue = { enqueue: vi.fn(async () => Promise.reject(new Error('redis down'))) };
    const logger = { warn: vi.fn(), error: vi.fn() };
    const config = { notifications: { reconcileBatchSize: 2, relayIntervalMs: 60000 } };
    const reconciler = new NotificationReconciler(
      { findPending } as never,
      queue as never,
      logger as never,
      config as never,
    );

    expect(await reconciler.requeuePending()).toBe(2);
    expect(findPending).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ batchSize: 2 }),
      'Notification reconciliation made no progress',
    );
  });

  it('runs periodic drains without overlapping', async () => {
    let release: (() => void) | undefined;
    const blocked = new Promise<unknown[]>((resolve) => {
      release = () => resolve([]);
    });
    const findPending = vi
      .fn()
      .mockImplementationOnce(() => blocked)
      .mockResolvedValue([]);
    const { reconciler } = setup(findPending);

    reconciler.startRelay();
    await vi.advanceTimersByTimeAsync(120000);

    expect(findPending).toHaveBeenCalledTimes(1);

    release?.();
    await Promise.resolve();
    reconciler.stopRelay();
  });

  it('stops the relay timer', async () => {
    const findPending = vi.fn().mockResolvedValue([]);
    const { reconciler } = setup(findPending);

    reconciler.startRelay();
    reconciler.stopRelay();
    await vi.advanceTimersByTimeAsync(120000);

    expect(findPending).not.toHaveBeenCalled();
  });
});
