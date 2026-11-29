import { and, eq, isNull, sql } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { refreshTokens } from '@/core/database/schema/index.js';

/**
 * Shared refresh-token revocation query.
 *
 * The database handle is a parameter so a caller can revoke inside a larger
 * transaction (for example an email change) without duplicating the query.
 */
@injectable()
export class RefreshTokenRevocationWriter {
  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async revokeAllForUser(
    userId: string,
    reason: string,
    revokedAt: Date,
    database: AppDatabase = this.db,
  ): Promise<number> {
    const rows = await database
      .update(refreshTokens)
      .set({ revokedAt, revokedReason: reason, updatedAt: sql`now()` })
      .where(
        and(
          eq(refreshTokens.userId, userId),
          isNull(refreshTokens.rotatedAt),
          isNull(refreshTokens.revokedAt),
        ),
      )
      .returning({ id: refreshTokens.id });

    return rows.length;
  }
}
