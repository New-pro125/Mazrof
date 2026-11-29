import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { emailChangeRequests, users } from '@/core/database/schema/index.js';
import { PersistenceException, UniqueConstraintException } from '@/core/errors/repository.error.js';
import type {
  EmailChangeRecord,
  EmailChangeRepository,
  IssueEmailChangeInput,
} from '@/modules/auth/logic/ports/email-change.repository.js';

@injectable()
export class PostgresEmailChangeRepository implements EmailChangeRepository {
  private readonly errors = new PostgresErrorInspector();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async findActive(userId: string): Promise<EmailChangeRecord | null> {
    const [row] = await this.db
      .select()
      .from(emailChangeRequests)
      .where(
        and(
          eq(emailChangeRequests.userId, userId),
          isNull(emailChangeRequests.consumedAt),
          gt(emailChangeRequests.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(emailChangeRequests.createdAt))
      .limit(1);
    return row ?? null;
  }

  async lastCreatedAt(userId: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ createdAt: emailChangeRequests.createdAt })
      .from(emailChangeRequests)
      .where(eq(emailChangeRequests.userId, userId))
      .orderBy(desc(emailChangeRequests.createdAt))
      .limit(1);
    return row?.createdAt ?? null;
  }

  async issue(input: IssueEmailChangeInput): Promise<Date> {
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);

    try {
      await this.db.transaction(async (tx) => {
        await tx
          .update(emailChangeRequests)
          .set({ consumedAt: new Date() })
          .where(
            and(
              eq(emailChangeRequests.userId, input.userId),
              isNull(emailChangeRequests.consumedAt),
            ),
          );
        await tx.insert(emailChangeRequests).values({
          userId: input.userId,
          email: input.email,
          codeHash: input.codeHash,
          expiresAt,
          requestedIp: input.requestedIp,
        });
      });
    } catch (error) {
      if (this.errors.isUniqueViolation(error)) {
        throw new UniqueConstraintException(
          this.errors.constraintName(error) ?? 'email_change_requests_email_active_unique',
          { cause: error },
        );
      }

      throw new PersistenceException('Failed to issue email change request', { cause: error });
    }

    return expiresAt;
  }

  async incrementAttempts(id: string, maxAttempts: number): Promise<boolean> {
    const updated = await this.db
      .update(emailChangeRequests)
      .set({ attempts: sql`${emailChangeRequests.attempts} + 1` })
      .where(
        and(
          eq(emailChangeRequests.id, id),
          isNull(emailChangeRequests.consumedAt),
          lt(emailChangeRequests.attempts, maxAttempts),
        ),
      )
      .returning({ id: emailChangeRequests.id });
    return updated.length > 0;
  }

  commit(
    id: string,
    input: { email: string; verifiedAt: Date; sessionVersion: number },
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(emailChangeRequests)
        .where(and(eq(emailChangeRequests.id, id), isNull(emailChangeRequests.consumedAt)))
        .limit(1);
      if (!record) {
        return false;
      }

      await tx
        .update(users)
        .set({
          email: input.email,
          emailVerifiedAt: input.verifiedAt,
          sessionVersion: input.sessionVersion,
          updatedAt: new Date(),
        })
        .where(eq(users.id, record.userId));
      await tx
        .update(emailChangeRequests)
        .set({ consumedAt: new Date() })
        .where(eq(emailChangeRequests.id, id));
      return true;
    });
  }
}
