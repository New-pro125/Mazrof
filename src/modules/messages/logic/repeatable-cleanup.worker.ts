import { type Job, Queue, Worker } from 'bullmq';
import type { Logger } from 'pino';
import type { RedisClient } from '@/types/redis.js';

/** Shared BullMQ setup for the messages module's repeatable cleanup jobs. */
export interface RepeatableCleanupWorkerOptions {
  readonly connection: RedisClient;
  readonly queueName: string;
  readonly jobName: string;
  readonly repeatKey: string;
  readonly intervalMs: number;
  readonly loggerLabel: string;
  readonly logger: Logger;
}

export interface RepeatableCleanupCloseOptions {
  readonly removeScheduler?: boolean | undefined;
}

/**
 * Owns queue/worker lifecycle and repeat scheduling. Subclasses keep only
 * their batch process rules, which may differ between cleanup jobs.
 */
export abstract class RepeatableCleanupWorker<TResult = void> {
  private queue: Queue | null = null;
  private worker: Worker | null = null;

  constructor(private readonly options: RepeatableCleanupWorkerOptions) {}

  async start(): Promise<void> {
    if (this.queue !== null) {
      return;
    }

    this.queue = this.createQueue();
    this.worker = this.createWorker();
    this.worker.on('error', (error: Error) => {
      this.options.logger.error({ err: error }, `${this.options.loggerLabel} worker error`);
    });
    this.worker.on('failed', (job, error) => {
      this.options.logger.error(
        { err: error, jobId: job?.id },
        `${this.options.loggerLabel} job failed`,
      );
    });

    await this.queue.upsertJobScheduler(
      this.options.repeatKey,
      { every: this.options.intervalMs },
      {
        name: this.options.jobName,
        data: {},
        opts: { removeOnComplete: true, removeOnFail: 100 },
      },
    );
  }

  isRunning(): boolean {
    return this.worker?.isRunning() ?? false;
  }

  /** Factory seams keep lifecycle tests off Redis without mocking bullmq globally. */
  protected createQueue(): Queue {
    return new Queue(this.options.queueName, { connection: this.options.connection });
  }

  protected createWorker(): Worker {
    return new Worker(this.options.queueName, (job: Job) => this.process(job), {
      connection: this.options.connection,
      concurrency: 1,
    });
  }

  abstract process(job?: Job): Promise<TResult>;

  async close(options: RepeatableCleanupCloseOptions = {}): Promise<void> {
    const worker = this.worker;
    const queue = this.queue;
    this.worker = null;
    this.queue = null;

    if (options.removeScheduler === true && queue) {
      await queue.removeJobScheduler(this.options.repeatKey);
    }

    if (worker) {
      await worker.close();
    }

    if (queue) {
      await queue.close();
    }
  }

  /** Test-only: remove the repeat scheduler before closing the worker to avoid stale repeat jobs. */
  async closeForTests(): Promise<void> {
    await this.close({ removeScheduler: true });
  }
}
