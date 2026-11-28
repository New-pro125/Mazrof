import type { Job, Queue, Worker } from 'bullmq';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RepeatableCleanupWorker } from '@/modules/messages/logic/repeatable-cleanup.worker.js';

interface FakeQueue {
  name: string;
  upsertJobScheduler: ReturnType<typeof vi.fn>;
  removeJobScheduler: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

interface FakeWorker {
  name: string;
  on: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  isRunning: ReturnType<typeof vi.fn>;
}

const state = vi.hoisted(() => ({ queues: [] as FakeQueue[], workers: [] as FakeWorker[] }));

class TestWorker extends RepeatableCleanupWorker<{ processed: number }> {
  constructor(connection: object) {
    super({
      connection: connection as never,
      queueName: 'test-cleanup',
      jobName: 'run-cleanup',
      repeatKey: 'test-cleanup-run',
      intervalMs: 60_000,
      loggerLabel: 'Test cleanup',
      logger: { error: vi.fn() } as never,
    });
  }

  protected override createQueue(): Queue {
    const queue: FakeQueue = {
      name: 'test-cleanup',
      upsertJobScheduler: vi.fn(async () => undefined),
      removeJobScheduler: vi.fn(async () => true),
      close: vi.fn(async () => undefined),
    };
    state.queues.push(queue);
    return queue as never;
  }

  protected override createWorker(): Worker {
    const worker: FakeWorker = {
      name: 'test-cleanup',
      on: vi.fn(),
      close: vi.fn(async () => undefined),
      isRunning: vi.fn(() => true),
    };
    state.workers.push(worker);
    return worker as never;
  }

  process(_job?: Job): Promise<{ processed: number }> {
    return Promise.resolve({ processed: 1 });
  }
}

describe('RepeatableCleanupWorker (M6)', () => {
  beforeEach(() => {
    state.queues.length = 0;
    state.workers.length = 0;
  });

  it('registers one scheduler and one worker with shared cleanup options', async () => {
    const worker = new TestWorker({});

    await worker.start();
    await worker.start();

    const queue = state.queues[0];
    const runner = state.workers[0];

    expect(state.queues).toHaveLength(1);
    expect(state.workers).toHaveLength(1);
    expect(queue?.upsertJobScheduler).toHaveBeenCalledWith(
      'test-cleanup-run',
      { every: 60_000 },
      {
        name: 'run-cleanup',
        data: {},
        opts: { removeOnComplete: true, removeOnFail: 100 },
      },
    );
    expect(runner?.on).toHaveBeenCalledWith('error', expect.any(Function));
    expect(runner?.on).toHaveBeenCalledWith('failed', expect.any(Function));
    expect(worker.isRunning()).toBe(true);
  });

  it('closes both worker and queue once and reports stopped', async () => {
    const worker = new TestWorker({});
    await worker.start();
    const queue = state.queues[0];
    const runner = state.workers[0];

    await worker.close();
    await worker.close();

    expect(runner?.close).toHaveBeenCalledTimes(1);
    expect(queue?.close).toHaveBeenCalledTimes(1);
    expect(worker.isRunning()).toBe(false);
  });

  it('removes the job scheduler before closing worker and queue for tests', async () => {
    const worker = new TestWorker({});
    await worker.start();
    const queue = state.queues[0];
    const runner = state.workers[0];

    await worker.closeForTests();

    expect(queue?.removeJobScheduler).toHaveBeenCalledWith('test-cleanup-run');

    const order = [
      queue?.removeJobScheduler.mock.invocationCallOrder[0] ?? 0,
      runner?.close.mock.invocationCallOrder[0] ?? 0,
      queue?.close.mock.invocationCallOrder[0] ?? 0,
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
