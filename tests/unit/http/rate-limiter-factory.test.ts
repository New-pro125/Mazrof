import { describe, expect, it, vi } from 'vitest';
import {
  RATE_LIMITER_OPTIONS,
  RedisRateLimiter,
  RedisRateLimiterFactory,
} from '@/core/http/middleware/rate-limit.js';
import type { RedisClient } from '@/types/redis.js';

describe('rate limiter factory (R11)', () => {
  it('creates named limiters from one implementation without changing buckets', () => {
    const client = { sendCommand: vi.fn() } as unknown as RedisClient;
    const factory = new RedisRateLimiterFactory(client);

    expect(factory.create(RATE_LIMITER_OPTIONS.auth)).toBeInstanceOf(RedisRateLimiter);
    expect(RATE_LIMITER_OPTIONS.auth).toEqual({
      windowMs: 900_000,
      limit: 20,
      prefix: 'rl:auth:',
      message: 'Too many authentication attempts. Try again later.',
    });
    expect(RATE_LIMITER_OPTIONS.profile.prefix).toBe('rl:profile:');
    expect(RATE_LIMITER_OPTIONS.stories.prefix).toBe('rl:stories:');
    expect(RATE_LIMITER_OPTIONS.messages.prefix).toBe('rl:messages:');
    expect(RATE_LIMITER_OPTIONS.e2ee.prefix).toBe('rl:e2ee:');
    expect(RATE_LIMITER_OPTIONS.media.prefix).toBe('rl:media:');
  });
});
