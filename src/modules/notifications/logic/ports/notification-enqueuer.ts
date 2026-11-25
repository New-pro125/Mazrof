/** Hands a durable outbox row to the delivery queue. */
export interface NotificationEnqueuer {
  enqueue(outboxId: string): Promise<void>;
}
