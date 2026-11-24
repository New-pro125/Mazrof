import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DomainException } from '@/core/errors/domain.error.js';
import { NotificationTargetCipher } from '@/modules/notifications/data/notification-target-cipher.js';

const key = Buffer.alloc(32, 11);

describe('NotificationTargetCipher', () => {
  it('round-trips a handle with a fresh IV and a stable hash', () => {
    const cipher = new NotificationTargetCipher(key);
    const first = cipher.encrypt('handle-1234');
    const second = cipher.encrypt('handle-1234');

    expect(first.hash).toBe(second.hash);
    expect(first.iv).not.toBe(second.iv);
    expect(cipher.decrypt(first)).toBe('handle-1234');
    expect(first.hint).toBe('1234');
  });

  it('rejects a tampered auth tag with a domain error', () => {
    const cipher = new NotificationTargetCipher(key);
    const sealed = cipher.encrypt('handle-1234');

    expect(() =>
      cipher.decrypt({ ...sealed, authTag: randomBytes(16).toString('base64url') }),
    ).toThrow(DomainException);
  });

  it('uses an explicit identity for the hash and hint when provided', () => {
    const cipher = new NotificationTargetCipher(key);
    const sealed = cipher.encrypt('canonical-subscription-string', 'https://push.example.com/1234');

    expect(sealed.hint).toBe('1234');
    expect(sealed.hash).toBe(
      createHash('sha256').update('https://push.example.com/1234').digest('hex'),
    );
    expect(cipher.decrypt(sealed)).toBe('canonical-subscription-string');
  });
});
