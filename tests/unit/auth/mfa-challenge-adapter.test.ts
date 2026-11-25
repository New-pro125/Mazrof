import { describe, expect, it, vi } from 'vitest';
import { ErrorCode } from '@/core/errors/error-code.js';
import { MfaChallengeRecord } from '@/modules/auth/logic/entities/mfa-record.js';
import { MfaService } from '@/modules/auth/logic/mfa.service.js';

interface AdapterOutcome {
  outcome: 'consumed' | 'invalid' | 'locked' | 'already-consumed' | 'expired';
}

function createService(outcome: AdapterOutcome) {
  const now = Date.now();
  const challenge = new MfaChallengeRecord(
    'challenge-1',
    'user-1',
    new Date(now + 60_000),
    0,
    null,
    new Date(now - 60_000),
  );
  const user = {
    id: 'user-1',
    email: 'mfa@example.com',
    mfaEnabled: true,
    mfaSecretCiphertext: 'encrypted-secret',
  };
  const mfa = {
    findChallengeByTokenHash: vi.fn().mockResolvedValue(challenge),
    recordFailureOrConsumeChallenge: vi.fn().mockResolvedValue(outcome),
    consumeTotpStep: vi.fn().mockResolvedValue(true),
  };
  const service = new MfaService(
    { findById: vi.fn().mockResolvedValue(user) } as never,
    mfa as never,
    { decrypt: vi.fn().mockReturnValue('secret') } as never,
    { validate: vi.fn().mockReturnValue(42) } as never,
    { hashMfaChallengeToken: vi.fn().mockReturnValue('challenge-hash') } as never,
    {
      mfa: { enabled: true, challengeMaxAttempts: 3 },
    } as never,
  );

  return { service, mfa };
}

describe('MfaService.verifyChallenge (A2)', () => {
  it('accepts only the first correct concurrent code', async () => {
    const challenge = new MfaChallengeRecord(
      'challenge-1',
      'user-1',
      new Date(Date.now() + 60_000),
      0,
      null,
      new Date(Date.now() - 60_000),
    );
    const user = { id: 'user-1', mfaEnabled: true, mfaSecretCiphertext: 'encrypted-secret' };
    const mfa = {
      findChallengeByTokenHash: vi.fn().mockResolvedValue(challenge),
      recordFailureOrConsumeChallenge: vi
        .fn()
        .mockResolvedValueOnce({ outcome: 'consumed' })
        .mockResolvedValueOnce({ outcome: 'already-consumed' }),
      consumeTotpStep: vi.fn().mockResolvedValue(true),
    };
    const service = new MfaService(
      { findById: vi.fn().mockResolvedValue(user) } as never,
      mfa as never,
      { decrypt: vi.fn().mockReturnValue('secret') } as never,
      { validate: vi.fn().mockReturnValue(42) } as never,
      { hashMfaChallengeToken: vi.fn().mockReturnValue('challenge-hash') } as never,
      { mfa: { enabled: true, challengeMaxAttempts: 3 } } as never,
    );

    const results = await Promise.allSettled([
      service.verifyChallenge('challenge-token', '123456'),
      service.verifyChallenge('challenge-token', '123456'),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(mfa.recordFailureOrConsumeChallenge).toHaveBeenCalledTimes(2);
    expect(mfa.recordFailureOrConsumeChallenge).toHaveBeenCalledWith({
      challengeId: 'challenge-1',
      valid: true,
      maxAttempts: 3,
    });
  });

  it.each([
    ['invalid', ErrorCode.MFA_INVALID_CODE],
    ['locked', ErrorCode.MFA_CHALLENGE_EXPIRED],
    ['already-consumed', ErrorCode.MFA_CHALLENGE_EXPIRED],
    ['expired', ErrorCode.MFA_CHALLENGE_EXPIRED],
  ] as const)('maps the %s adapter outcome to the matching domain error', async (outcome, code) => {
    const { service, mfa } = createService({ outcome });

    await expect(service.verifyChallenge('challenge-token', '123456')).rejects.toMatchObject({
      code,
    });
    expect(mfa.recordFailureOrConsumeChallenge).toHaveBeenCalledTimes(1);
  });
});
