import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chats, groupInvites } from '@/core/database/schema/index.js';
import { UniqueConstraintException } from '@/core/errors/repository.error.js';
import type { GroupInviteRepository } from '@/modules/messages/logic/ports/group-invite.repository.js';
import { MessagesContainer } from '@/modules/messages/messages.container.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

const hash = (token: string): string => createHash('sha256').update(token).digest('hex');

describe('GroupInviteRepository', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let invites: GroupInviteRepository;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
    const container = new MessagesContainer(app.container);
    invites = container.get(MESSAGES_TYPES.GroupInviteRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  async function group(): Promise<{ chatId: string; ownerId: string }> {
    const owner = await auth.createUser();
    const rows = await app.db
      .insert(chats)
      .values({ type: 'group', title: 'Team', directKey: null, createdBy: owner.id })
      .returning({ id: chats.id });
    const chatId = rows[0]?.id;

    if (!chatId) {
      throw new Error('Expected a group row');
    }

    return { chatId, ownerId: owner.id };
  }

  it('upserts one row per group, rotates the hash, and deletes idempotently', async () => {
    const { chatId, ownerId } = await group();
    const firstHash = hash('first-token-value-0000000000000000');
    const secondHash = hash('second-token-value-000000000000000');

    const first = await invites.upsert({
      chatId,
      createdById: ownerId,
      tokenHash: firstHash,
      tokenHint: 'st-0',
    });
    expect(first).toMatchObject({ chatId, tokenHash: firstHash, tokenHint: 'st-0' });

    const rotated = await invites.upsert({
      chatId,
      createdById: ownerId,
      tokenHash: secondHash,
      tokenHint: '0000',
    });
    expect(rotated.tokenHash).toBe(secondHash);
    expect(await invites.findByChatId(chatId)).toMatchObject({ tokenHash: secondHash });
    expect(await invites.findByTokenHash(firstHash)).toBeNull();
    expect(await invites.findByTokenHash(secondHash)).toMatchObject({ chatId });

    expect(await invites.delete(chatId)).toBe(true);
    expect(await invites.delete(chatId)).toBe(false);
    expect(await invites.findByChatId(chatId)).toBeNull();
  });

  it('stores only a hash and hint, wraps unique violations, and cascades on group deletion', async () => {
    const { chatId, ownerId } = await group();
    const tokenHash = hash('unique-token-value-00000000000000');

    await invites.upsert({ chatId, createdById: ownerId, tokenHash, tokenHint: '0000' });

    const columns = await app.pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_name = 'group_invites' ORDER BY column_name`,
    );
    expect(columns.rows.map((row) => row.column_name)).not.toContain('token');
    expect(columns.rows.map((row) => row.column_name)).toContain('token_hash');
    expect(columns.rows.map((row) => row.column_name)).toContain('token_hint');

    const other = await group();
    await expect(
      invites.upsert({
        chatId: other.chatId,
        createdById: other.ownerId,
        tokenHash,
        tokenHint: '0000',
      }),
    ).rejects.toBeInstanceOf(UniqueConstraintException);

    const stored = await app.db
      .select({ hash: groupInvites.tokenHash })
      .from(groupInvites)
      .where(eq(groupInvites.tokenHash, tokenHash));
    expect(stored).toHaveLength(1);

    await app.pool.query('DELETE FROM chats WHERE id = $1', [chatId]);
    expect(await invites.findByChatId(chatId)).toBeNull();
  });
});
