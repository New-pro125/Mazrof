import { eq } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { groupInvites } from '@/core/database/schema/index.js';
import { PersistenceException, UniqueConstraintException } from '@/core/errors/repository.error.js';
import {
  GroupInviteMapper,
  groupInviteSelection,
} from '@/modules/messages/data/group-invite.mapper.js';
import type { GroupInviteRecord } from '@/modules/messages/logic/entities/group-invite-record.js';
import type {
  GroupInviteRepository,
  GroupInviteUpsertInput,
} from '@/modules/messages/logic/ports/group-invite.repository.js';

/** PostgreSQL persistence for the single active invite per group. */
@injectable()
export class PostgresGroupInviteRepository implements GroupInviteRepository {
  private readonly mapper = new GroupInviteMapper();
  private readonly inspector = new PostgresErrorInspector();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async findByChatId(chatId: string): Promise<GroupInviteRecord | null> {
    try {
      const rows = await this.db
        .select(groupInviteSelection)
        .from(groupInvites)
        .where(eq(groupInvites.chatId, chatId))
        .limit(1);

      return rows[0] ? this.mapper.toRecord(rows[0]) : null;
    } catch (error) {
      throw new PersistenceException('Failed to load group invite', { cause: error });
    }
  }

  async findByTokenHash(tokenHash: string): Promise<GroupInviteRecord | null> {
    try {
      const rows = await this.db
        .select(groupInviteSelection)
        .from(groupInvites)
        .where(eq(groupInvites.tokenHash, tokenHash))
        .limit(1);

      return rows[0] ? this.mapper.toRecord(rows[0]) : null;
    } catch (error) {
      throw new PersistenceException('Failed to resolve group invite', { cause: error });
    }
  }

  async upsert(input: GroupInviteUpsertInput): Promise<GroupInviteRecord> {
    try {
      const rows = await this.db
        .insert(groupInvites)
        .values({
          chatId: input.chatId,
          tokenHash: input.tokenHash,
          tokenHint: input.tokenHint,
          createdBy: input.createdById,
        })
        .onConflictDoUpdate({
          target: groupInvites.chatId,
          set: {
            tokenHash: input.tokenHash,
            tokenHint: input.tokenHint,
            updatedAt: new Date(),
          },
        })
        .returning(groupInviteSelection);

      const row = rows[0];

      if (!row) {
        throw new PersistenceException('PostgreSQL did not return the group invite');
      }

      return this.mapper.toRecord(row);
    } catch (error) {
      if (error instanceof PersistenceException) {
        throw error;
      }

      if (this.inspector.isUniqueViolation(error)) {
        throw new UniqueConstraintException(
          this.inspector.constraintName(error) ?? 'group_invites_token_hash_unique',
          { cause: error },
        );
      }

      throw new PersistenceException('Failed to store group invite', { cause: error });
    }
  }

  async delete(chatId: string): Promise<boolean> {
    try {
      const rows = await this.db
        .delete(groupInvites)
        .where(eq(groupInvites.chatId, chatId))
        .returning({ chatId: groupInvites.chatId });

      return rows.length > 0;
    } catch (error) {
      throw new PersistenceException('Failed to revoke group invite', { cause: error });
    }
  }
}
