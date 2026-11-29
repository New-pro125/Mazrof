import { and, desc, eq, gt, isNull, lt, or, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { emailChangeRequests, users } from '@/core/database/schema/index.js';
import {
  PersistenceException,
  RepositoryException,
  UniqueConstraintException,
} from '@/core/errors/repository.error.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { RefreshTokenRevocationWriter } from '@/modules/auth/data/refresh-token-revocation.writer.js';
import type {
  CommitEmailChangeInput,
  EmailChangeRecord,
  EmailChangeRepository,
  IssueEmailChangeInput,
} from '@/modules/auth/logic/ports/email-change.repository.js';

@injectable()
export class PostgresEmailChangeRepository implements EmailChangeRepository {
  private readonly errors = new PostgresErrorInspector();

  constructor(
    @inject(CORE_TYPES.Db) private readonly db: AppDatabase,
    @inject(AUTH_TYPES.RefreshTokenRevocationWriter)
    private readonly revocations: RefreshTokenRevocationWriter,
  ) {}

  findActive(userId: string): Promise<EmailChangeRecord | null> {
    return this.execute('Failed to load email change request', async () => {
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
    });
  }

  lastCreatedAt(userId: string): Promise<Date | null> {
    return this.execute('Failed to load last email change request', async () => {
      const [row] = await this.db
        .select({ createdAt: emailChangeRequests.createdAt })
        .from(emailChangeRequests)
        .where(eq(emailChangeRequests.userId, userId))
        .orderBy(desc(emailChangeRequests.createdAt))
        .limit(1);
      return row?.createdAt ?? null;
    });
  }

  issue(input: IssueEmailChangeInput): Promise<Date> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000);

    return this.transaction(
      'Failed to issue email change request',
      async (tx) => {
        // Expired unconsumed rows still occupy the partial unique index even
        // though findActive() no longer treats them as verifiable. Consume them
        // for every user so an abandoned request stops reserving its address.
        await tx
          .update(emailChangeRequests)
          .set({ consumedAt: now })
          .where(
            and(
              isNull(emailChangeRequests.consumedAt),
              or(
                eq(emailChangeRequests.userId, input.userId),
                lt(emailChangeRequests.expiresAt, now),
              ),
            ),
          );
        await tx.insert(emailChangeRequests).values({
          userId: input.userId,
          email: input.email,
          codeHash: input.codeHash,
          expiresAt,
          requestedIp: input.requestedIp,
        });
        return expiresAt;
      },
      'email_change_requests_email_active_unique',
    );
  }

  incrementAttempts(id: string, maxAttempts: number): Promise<boolean> {
    return this.execute('Failed to record email change attempt', async () => {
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
    });
  }

  commit(id: string, input: CommitEmailChangeInput): Promise<boolean> {
    return this.transaction(
      'Failed to commit email change',
      async (tx) => {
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
        await this.revocations.revokeAllForUser(
          record.userId,
          input.revokeRefreshTokens.reason,
          input.revokeRefreshTokens.revokedAt,
          tx,
        );
        return true;
      },
      'users_email_lower_unique',
    );
  }

  private async execute<T>(operation: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      throw new PersistenceException(operation, { cause: error });
    }
  }

  private async transaction<T>(
    operation: string,
    work: (db: AppDatabase) => Promise<T>,
    fallbackConstraint: string,
  ): Promise<T> {
    try {
      return await this.db.transaction((tx) => work(tx));
    } catch (error) {
      if (error instanceof RepositoryException) {
        throw error;
      }
      if (this.errors.isUniqueViolation(error)) {
        throw new UniqueConstraintException(
          this.errors.constraintName(error) ?? fallbackConstraint,
          { cause: error },
        );
      }
      throw new PersistenceException(operation, { cause: error });
    }
  }
}
