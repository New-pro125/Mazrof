import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GroupInviteTokenFactory } from '@/modules/messages/logic/group-invite-token.factory.js';

describe('GroupInviteTokenFactory', () => {
  const factory = new GroupInviteTokenFactory();

  it('generates a 32-character base64url token, lowercase hash, and 4-character hint', () => {
    const generated = factory.generate();

    expect(generated.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(generated.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(generated.tokenHint).toHaveLength(4);
    expect(generated.tokenHint).toBe(generated.token.slice(-4));
    expect(generated.tokenHash).toBe(createHash('sha256').update(generated.token).digest('hex'));
  });

  it('generates different tokens on repeated calls and hashes arbitrary path values', () => {
    const first = factory.generate();
    const second = factory.generate();

    expect(first.token).not.toBe(second.token);
    expect(factory.hash('rotated-or-invalid-token')).toMatch(/^[0-9a-f]{64}$/);
    expect(factory.hash('rotated-or-invalid-token')).not.toBe('rotated-or-invalid-token');
  });
});
