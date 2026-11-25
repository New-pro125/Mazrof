import { describe, expect, it, vi } from 'vitest';
import { ActiveSessionRecord } from '@/modules/auth/logic/entities/refresh-token-record.js';
import { TokenService } from '@/modules/auth/logic/token.service.js';

describe('TokenService.revokeSession (A7)', () => {
  it('looks up one session instead of listing all active sessions', async () => {
    const session = new ActiveSessionRecord(
      'session-1',
      null,
      null,
      null,
      null,
      new Date(Date.now() - 60_000),
      null,
      new Date(Date.now() + 60_000),
    );
    const repository = {
      findActiveByIdAndUser: vi.fn().mockResolvedValue(session),
      listActiveForUser: vi.fn().mockResolvedValue([]),
      revokeByIdAndUser: vi.fn().mockResolvedValue(true),
    };
    const denylist = { revokeRefreshToken: vi.fn().mockResolvedValue(undefined) };
    const service = new TokenService(
      {} as never,
      repository as never,
      {} as never,
      {} as never,
      {} as never,
      denylist as never,
      {} as never,
      {} as never,
    );

    await expect(service.revokeSession('user-1', 'session-1')).resolves.toBe(session);

    expect(repository.findActiveByIdAndUser).toHaveBeenCalledWith('user-1', 'session-1');
    expect(repository.listActiveForUser).not.toHaveBeenCalled();
    expect(repository.revokeByIdAndUser).toHaveBeenCalledWith(
      'session-1',
      'user-1',
      'revoked_session',
      expect.any(Date),
    );
    expect(denylist.revokeRefreshToken).toHaveBeenCalledWith('session-1', expect.any(Number));
  });
});
