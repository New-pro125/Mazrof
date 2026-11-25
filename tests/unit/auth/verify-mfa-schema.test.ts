import { describe, expect, it } from 'vitest';
import { verifyMfaSchema } from '@/modules/auth/web/dto/auth.schemas.js';

describe('verifyMfaSchema (A3)', () => {
  it('rejects a missing challenge token at validation time', () => {
    expect(verifyMfaSchema.safeParse({ code: '123456' }).success).toBe(false);
  });

  it('accepts a complete challenge verification request', () => {
    const result = verifyMfaSchema.safeParse({
      challengeToken: 'a'.repeat(40),
      code: '123456',
    });

    expect(result.success).toBe(true);
  });
});
