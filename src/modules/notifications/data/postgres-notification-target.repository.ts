import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { notificationTargets, users } from '@/core/database/schema/index.js';
import { PersistenceException, UniqueConstraintException } from '@/core/errors/repository.error.js';
import { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type {
  CreateNotificationTargetInput,
  NotificationTargetRepository,
} from '@/modules/notifications/logic/ports/notification-target.repository.js';

type TargetTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

@injectable()
export class PostgresNotificationTargetRepository implements NotificationTargetRepository {
  private readonly inspector = new PostgresErrorInspector();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async createWithinLimit(
    userId: string,
    maxActive: number,
    input: CreateNotificationTargetInput,
  ): Promise<NotificationTargetRecord | null> {
    try {
      return await this.db.transaction(async (tx) => {
        await tx.execute(
          sql`select ${users.id} from ${users} where ${users.id} = ${userId} for update`,
        );

        const [countRow] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(notificationTargets)
          .where(this.activeForUser(userId));

        if ((countRow?.count ?? 0) >= maxActive) {
          return null;
        }

        return this.insertTarget(tx, input);
      });
    } catch (error) {
      this.throwCreateFailure(error, 'Failed to create notification target within limit');
    }
  }

  async listActive(userId: string): Promise<NotificationTargetRecord[]> {
    try {
      const rows = await this.db
        .select()
        .from(notificationTargets)
        .where(this.activeForUser(userId))
        .orderBy(desc(notificationTargets.createdAt));

      return rows.map((row) => this.toRecord(row));
    } catch (error) {
      throw new PersistenceException('Failed to list notification targets', { cause: error });
    }
  }

  async listActiveByUsers(userIds: readonly string[]): Promise<NotificationTargetRecord[]> {
    if (userIds.length === 0) {
      return [];
    }

    try {
      const rows = await this.db
        .select()
        .from(notificationTargets)
        .where(
          and(
            inArray(notificationTargets.userId, [...userIds]),
            isNull(notificationTargets.revokedAt),
          ),
        )
        .orderBy(desc(notificationTargets.createdAt));

      return rows.map((row) => this.toRecord(row));
    } catch (error) {
      throw new PersistenceException('Failed to list notification targets', { cause: error });
    }
  }

  async findActiveById(userId: string, id: string): Promise<NotificationTargetRecord | null> {
    try {
      const [row] = await this.db
        .select()
        .from(notificationTargets)
        .where(and(eq(notificationTargets.id, id), this.activeForUser(userId)))
        .limit(1);

      return row ? this.toRecord(row) : null;
    } catch (error) {
      throw new PersistenceException('Failed to find notification target', { cause: error });
    }
  }

  async revoke(userId: string, id: string, at: Date): Promise<boolean> {
    try {
      const rows = await this.db
        .update(notificationTargets)
        .set({ revokedAt: at, updatedAt: at })
        .where(and(eq(notificationTargets.id, id), this.activeForUser(userId)))
        .returning({ id: notificationTargets.id });

      return rows.length > 0;
    } catch (error) {
      throw new PersistenceException('Failed to revoke notification target', { cause: error });
    }
  }

  private async insertTarget(
    tx: TargetTransaction,
    input: CreateNotificationTargetInput,
  ): Promise<NotificationTargetRecord> {
    const [row] = await tx.insert(notificationTargets).values(input).returning();

    if (!row) {
      throw new PersistenceException('PostgreSQL did not return the created target');
    }

    return this.toRecord(row);
  }

  private activeForUser(userId: string) {
    return and(eq(notificationTargets.userId, userId), isNull(notificationTargets.revokedAt));
  }

  private throwCreateFailure(error: unknown, message: string): never {
    if (error instanceof PersistenceException) {
      throw error;
    }
    if (this.inspector.isUniqueViolation(error)) {
      throw new UniqueConstraintException(
        this.inspector.constraintName(error) ?? 'notification_targets_user_hash_active_unique',
        { cause: error },
      );
    }
    throw new PersistenceException(message, { cause: error });
  }

  private toRecord(row: typeof notificationTargets.$inferSelect): NotificationTargetRecord {
    return new NotificationTargetRecord(
      row.id,
      row.userId,
      row.platform as NotificationTargetRecord['platform'],
      row.handleCiphertext,
      row.handleIv,
      row.handleAuthTag,
      row.handleHash,
      row.handleHint,
      row.label,
      row.createdAt,
      row.updatedAt,
    );
  }
}
