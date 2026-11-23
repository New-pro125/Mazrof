import { eq } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { PostgresErrorInspector } from '@/core/database/database.error-inspector.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { groupInvites } from '@/core/database/schema/index.js';
import { PersistenceException, UniqueConstraintException } from '@/core/errors/repository.error.js';
import {
  ChatInviteMapper,
  chatInviteSelection,
} from '@/modules/messages/data/chat-invite.mapper.js';
import type { ChatInviteRecord } from '@/modules/messages/logic/entities/chat-invite-record.js';
import type {
  ChatInviteRepository,
  ChatInviteUpsertInput,
} from '@/modules/messages/logic/ports/chat-invite.repository.js';

/** PostgreSQL persistence for the single active invite per group or channel. */
@injectable()
export class PostgresChatInviteRepository implements ChatInviteRepository {
  private readonly mapper = new ChatInviteMapper();
  private readonly inspector = new PostgresErrorInspector();

  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async findByChatId(chatId: string): Promise<ChatInviteRecord | null> {
    try {
      const rows = await this.db
        .select(chatInviteSelection)
        .from(groupInvites)
        .where(eq(groupInvites.chatId, chatId))
        .limit(1);

      return rows[0] ? this.mapper.toRecord(rows[0]) : null;
    } catch (error) {
      throw new PersistenceException('Failed to load group invite', { cause: error });
    }
  }

  async findByTokenHash(tokenHash: string): Promise<ChatInviteRecord | null> {
    try {
      const rows = await this.db
        .select(chatInviteSelection)
        .from(groupInvites)
        .where(eq(groupInvites.tokenHash, tokenHash))
        .limit(1);

      return rows[0] ? this.mapper.toRecord(rows[0]) : null;
    } catch (error) {
      throw new PersistenceException('Failed to resolve group invite', { cause: error });
    }
  }

  async upsert(input: ChatInviteUpsertInput): Promise<ChatInviteRecord> {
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
        .returning(chatInviteSelection);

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
