import { describe, expect, it } from 'vitest';
import { SelfDestructTimer } from '@/modules/messages/logic/entities/self-destruct-timer.js';

describe('SelfDestructTimer', () => {
  it('preserves the preset deadlines and null handling as an instance service', () => {
    const timer = new SelfDestructTimer();
    const now = new Date('2026-11-25T10:00:00.000Z');

    expect(timer.expiryFor(null, now)).toBeNull();
    expect(timer.expiryFor('24h', now)).toEqual(new Date('2026-11-26T10:00:00.000Z'));
    expect(timer.expiryFor('7d', now)).toEqual(new Date('2026-12-02T10:00:00.000Z'));
    expect(timer.expiryFor('90d', now)).toEqual(new Date('2027-02-23T10:00:00.000Z'));
  });
});
