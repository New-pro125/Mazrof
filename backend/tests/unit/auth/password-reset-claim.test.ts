import { describe, expect, it, vi } from 'vitest';
import { PasswordResetCodeRecord } from '@/modules/auth/logic/entities/password-reset-code.js';
import { PasswordResetService } from '@/modules/auth/logic/password-reset.service.js';

describe('PasswordResetService.reset (A1)', () => {
  it('lets only one of two concurrent claims change the password', async () => {
    const now = Date.now();
    const code = new PasswordResetCodeRecord(
      'code-1',
      'user-1',
      'code-hash',
      new Date(now + 60_000),
      0,
      new Date(now - 60_000),
      'token-hash',
      new Date(now + 60_000),
      null,
      new Date(now - 120_000),
    );
    const codes = {
      findByTokenHash: vi.fn().mockResolvedValue(code),
      claimResetToken: vi
        .fn()
        .mockResolvedValueOnce({ userId: 'user-1' })
        .mockResolvedValueOnce(null),
      markTokenUsed: vi.fn(),
    };
    const users = { updatePassword: vi.fn().mockResolvedValue(undefined) };
    const refreshTokens = { revokeAllForUser: vi.fn().mockResolvedValue(undefined) };
    const hasher = { hash: vi.fn().mockResolvedValue('new-password-hash') };
    const tokens = { hashResetToken: vi.fn().mockReturnValue('token-hash') };
    const service = new PasswordResetService(
      users as never,
      codes as never,
      refreshTokens as never,
      hasher as never,
      tokens as never,
      {} as never,
      {} as never,
      {} as never,
    );

    const results = await Promise.allSettled([
      service.reset('raw-token', 'NewPassword123!'),
      service.reset('raw-token', 'NewPassword123!'),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(codes.claimResetToken).toHaveBeenCalledTimes(2);
    expect(users.updatePassword).toHaveBeenCalledTimes(1);
    expect(refreshTokens.revokeAllForUser).toHaveBeenCalledTimes(1);
    expect(codes.markTokenUsed).not.toHaveBeenCalled();
  });
});
