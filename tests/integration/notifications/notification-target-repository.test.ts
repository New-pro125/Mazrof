import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { UniqueConstraintException } from '@/core/errors/repository.error.js';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';
import { PostgresNotificationTargetRepository } from '@/modules/notifications/data/postgres-notification-target.repository.js';
import type { NotificationTargetRepository } from '@/modules/notifications/logic/ports/notification-target.repository.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

function required<T>(value: T | null): T {
  if (value === null) {
    throw new Error('Expected a notification target record');
  }

  return value;
}

describe('PostgresNotificationTargetRepository', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let repository: NotificationTargetRepository;
  const cipher = new NotificationTargetCipher(Buffer.alloc(32, 11));

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
    repository = new PostgresNotificationTargetRepository(app.db);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('creates a UUIDv7 target, lists it active, and never returns the raw handle', async () => {
    const user = await auth.createUser();
    const sealed = cipher.encrypt('opaque-handle-abcd');
    const record = required(
      await repository.createWithinLimit(user.id, 20, {
        userId: user.id,
        platform: 'web',
        handleCiphertext: sealed.ciphertext,
        handleIv: sealed.iv,
        handleAuthTag: sealed.authTag,
        handleHash: sealed.hash,
        handleHint: sealed.hint,
        label: 'Browser',
      }),
    );

    expect(() => z.uuid({ version: 'v7' }).parse(record.id)).not.toThrow();
    expect(record).toMatchObject({
      userId: user.id,
      platform: 'web',
      handleHash: sealed.hash,
      handleHint: 'abcd',
      label: 'Browser',
    });
    expect(JSON.stringify(record)).not.toContain('opaque-handle-abcd');
    expect((await repository.listActive(user.id)).map((item) => item.id)).toEqual([record.id]);
  });

  it('scopes lookup, revokes idempotently, and counts only active rows', async () => {
    const owner = await auth.createUser();
    const other = await auth.createUser();
    const sealed = cipher.encrypt('scoped-handle-0001');
    const record = required(
      await repository.createWithinLimit(owner.id, 20, {
        userId: owner.id,
        platform: 'ios',
        handleCiphertext: sealed.ciphertext,
        handleIv: sealed.iv,
        handleAuthTag: sealed.authTag,
        handleHash: sealed.hash,
        handleHint: sealed.hint,
        label: null,
      }),
    );

    expect(await repository.findActiveById(owner.id, record.id)).toMatchObject({ id: record.id });
    expect(await repository.findActiveById(other.id, record.id)).toBeNull();
    expect(await repository.listActive(owner.id)).toHaveLength(1);

    expect(await repository.revoke(owner.id, record.id, new Date())).toBe(true);
    expect(await repository.revoke(owner.id, record.id, new Date())).toBe(false);
    expect(await repository.findActiveById(owner.id, record.id)).toBeNull();
    expect(await repository.listActive(owner.id)).toEqual([]);
    expect(await repository.listActive(owner.id)).toHaveLength(0);
  });

  it('wraps duplicate active handles as a unique constraint exception', async () => {
    const user = await auth.createUser();
    const sealed = cipher.encrypt('duplicate-handle-01');
    const input = {
      userId: user.id,
      platform: 'custom' as const,
      handleCiphertext: sealed.ciphertext,
      handleIv: sealed.iv,
      handleAuthTag: sealed.authTag,
      handleHash: sealed.hash,
      handleHint: sealed.hint,
      label: null,
    };

    expect(await repository.createWithinLimit(user.id, 20, input)).not.toBeNull();

    await expect(repository.createWithinLimit(user.id, 20, input)).rejects.toBeInstanceOf(
      UniqueConstraintException,
    );
    expect(await repository.listActive(user.id)).toHaveLength(1);
  });

  it('allows only one concurrent target when the active limit is one', async () => {
    const user = await auth.createUser();
    const attempts = [1, 2, 3, 4, 5].map((value) =>
      repository.createWithinLimit(user.id, 1, {
        userId: user.id,
        platform: 'custom',
        handleCiphertext: `cipher-${value}`,
        handleIv: `iv-${value}`,
        handleAuthTag: `tag-${value}`,
        handleHash: `${value}`.padStart(64, '0'),
        handleHint: `000${value}`,
        label: null,
      }),
    );

    const results = await Promise.all(attempts);
    const created = results.filter((result) => result !== null);

    expect(created).toHaveLength(1);
    expect(results.filter((result) => result === null)).toHaveLength(4);
    expect(await repository.listActive(user.id)).toHaveLength(1);
  });
});
