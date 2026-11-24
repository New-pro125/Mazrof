import { describe, expect, it, vi } from 'vitest';
import { NotificationReconciler } from '@/modules/notifications/logic/notification-reconciler.service.js';

describe('NotificationReconciler', () => {
  it('re-enqueues pending rows with their stable outbox id', async () => {
    const outbox = { findPending: vi.fn(async () => [{ id: 'row1' }, { id: 'row2' }]) };
    const queue = { enqueue: vi.fn(async () => undefined) };
    const logger = { warn: vi.fn() };
    const reconciler = new NotificationReconciler(outbox as never, queue as never, logger as never);

    expect(await reconciler.requeuePending()).toBe(2);
    expect(queue.enqueue).toHaveBeenCalledWith('row1');
    expect(queue.enqueue).toHaveBeenCalledWith('row2');
  });

  it('logs enqueue failures without aborting the batch', async () => {
    const outbox = { findPending: vi.fn(async () => [{ id: 'row1' }, { id: 'row2' }]) };
    const queue = {
      enqueue: vi.fn((id: string) =>
        id === 'row1' ? Promise.reject(new Error('redis down')) : Promise.resolve(),
      ),
    };
    const logger = { warn: vi.fn() };
    const reconciler = new NotificationReconciler(outbox as never, queue as never, logger as never);

    expect(await reconciler.requeuePending()).toBe(2);
    expect(queue.enqueue).toHaveBeenCalledWith('row2');
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ outboxId: 'row1' }),
      'Notification reconciliation enqueue failed',
    );
  });
});
