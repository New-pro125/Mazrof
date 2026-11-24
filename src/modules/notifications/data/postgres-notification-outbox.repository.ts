import { and, eq, lte, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { notificationOutbox } from '@/core/database/schema/index.js';
import { PersistenceException, UniqueConstraintException } from '@/core/errors/repository.error.js';
import type { NotificationEventType } from '@/core/notifications/notification-event.js';
import {
  NotificationOutboxRecord,
  type NotificationOutboxStatus,
} from '@/modules/notifications/logic/entities/notification-outbox-record.js';
import type {
  CreateOutboxRow,
  NotificationOutboxRepository,
} from '@/modules/notifications/logic/ports/notification-outbox.repository.js';

@injectable()
export class PostgresNotificationOutboxRepository implements NotificationOutboxRepository {
  private readonly inspector = new PostgresErrorInspector();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async nextEventId(): Promise<string> {
    try {
      const result = await this.db.execute<{ id: string }>(sql`select uuidv7() as id`);
      const id = result.rows[0]?.id;

      if (id === undefined) {
        throw new PersistenceException('PostgreSQL did not generate an event ID');
      }

      return id;
    } catch (error) {
      throw new PersistenceException('Failed to generate notification event ID', { cause: error });
    }
  }

  async createMany(rows: readonly CreateOutboxRow[]): Promise<NotificationOutboxRecord[]> {
    if (rows.length === 0) {
      return [];
    }

    try {
      const inserted = await this.db
        .insert(notificationOutbox)
        .values([...rows])
        .onConflictDoNothing({
          target: [notificationOutbox.eventId, notificationOutbox.userId, notificationOutbox.type],
        })
        .returning();

      return inserted.map((row) => this.toRecord(row));
    } catch (error) {
      if (this.inspector.isUniqueViolation(error)) {
        throw new UniqueConstraintException(
          this.inspector.constraintName(error) ?? 'notification_outbox_event_user_type_unique',
          { cause: error },
        );
      }
      throw new PersistenceException('Failed to create notification outbox rows', { cause: error });
    }
  }

  async findById(id: string): Promise<NotificationOutboxRecord | null> {
    try {
      const [row] = await this.db
        .select()
        .from(notificationOutbox)
        .where(eq(notificationOutbox.id, id))
        .limit(1);

      return row ? this.toRecord(row) : null;
    } catch (error) {
      throw new PersistenceException('Failed to find notification outbox row', { cause: error });
    }
  }

  async findPending(limit: number): Promise<NotificationOutboxRecord[]> {
    try {
      const rows = await this.db
        .select()
        .from(notificationOutbox)
        .where(
          and(
            eq(notificationOutbox.status, 'pending'),
            lte(notificationOutbox.nextAttemptAt, new Date()),
          ),
        )
        .orderBy(notificationOutbox.nextAttemptAt)
        .limit(limit);

      return rows.map((row) => this.toRecord(row));
    } catch (error) {
      throw new PersistenceException('Failed to list pending notification outbox rows', {
        cause: error,
      });
    }
  }

  async markSent(id: string, at: Date): Promise<void> {
    try {
      await this.db
        .update(notificationOutbox)
        .set({ status: 'sent', sentAt: at, updatedAt: at })
        .where(eq(notificationOutbox.id, id));
    } catch (error) {
      throw new PersistenceException('Failed to mark notification outbox row sent', {
        cause: error,
      });
    }
  }

  async markFailed(
    id: string,
    attempts: number,
    nextAttemptAt: Date,
    error: string,
    at: Date,
  ): Promise<void> {
    try {
      await this.db
        .update(notificationOutbox)
        .set({ status: 'failed', attempts, nextAttemptAt, lastError: error, updatedAt: at })
        .where(eq(notificationOutbox.id, id));
    } catch (cause) {
      throw new PersistenceException('Failed to mark notification outbox row failed', { cause });
    }
  }

  async markDead(id: string, attempts: number, error: string, at: Date): Promise<void> {
    try {
      await this.db
        .update(notificationOutbox)
        .set({ status: 'dead', attempts, lastError: error, updatedAt: at })
        .where(eq(notificationOutbox.id, id));
    } catch (cause) {
      throw new PersistenceException('Failed to mark notification outbox row dead', { cause });
    }
  }

  private toRecord(row: typeof notificationOutbox.$inferSelect): NotificationOutboxRecord {
    return new NotificationOutboxRecord(
      row.id,
      row.eventId,
      row.targetId,
      row.userId,
      row.type as NotificationEventType,
      row.payload as Record<string, unknown>,
      row.status as NotificationOutboxStatus,
      row.attempts,
      row.lastError,
      row.nextAttemptAt,
      row.sentAt,
      row.createdAt,
      row.updatedAt,
    );
  }
}
