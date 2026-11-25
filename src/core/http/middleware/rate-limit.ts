import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { inject, injectable } from 'inversify';
import { type RedisReply, RedisStore } from 'rate-limit-redis';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { RateLimitedException } from '@/core/errors/http.error.js';
import type { RedisClient } from '@/types/redis.js';

export interface RateLimiterOptions {
  windowMs: number;
  limit: number;
  prefix: string;
  message: string;
}

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

/**
 * Named Redis rate-limiter buckets. Prefixes and limits are intentionally
 * unchanged so upgrading does not reset existing client quotas.
 */
export const RATE_LIMITER_OPTIONS = {
  auth: {
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 20,
    prefix: 'rl:auth:',
    message: 'Too many authentication attempts. Try again later.',
  },
  profile: {
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 30,
    prefix: 'rl:profile:',
    message: 'Too many profile updates. Try again later.',
  },
  stories: {
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 30,
    prefix: 'rl:stories:',
    message: 'Too many story updates. Try again later.',
  },
  messages: {
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 120,
    prefix: 'rl:messages:',
    message: 'Too many messaging actions. Try again later.',
  },
  e2ee: {
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 30,
    prefix: 'rl:e2ee:',
    message: 'Too many E2EE key operations. Try again later.',
  },
  media: {
    windowMs: FIFTEEN_MINUTES_MS,
    limit: 30,
    prefix: 'rl:media:',
    message: 'Too many media operations. Try again later.',
  },
} as const satisfies Record<string, RateLimiterOptions>;

/**
 * Redis-backed fixed-window limiter.
 *
 * The middleware is built lazily in `initialize()` because the Redis store
 * uploads its Lua scripts at construction time, which requires a connection.
 */
export class RedisRateLimiter {
  private middleware: RequestHandler | undefined;

  readonly handle: RequestHandler = (req, res, next) => {
    if (!this.middleware) {
      next(new Error('Rate limiter is not initialized'));
      return;
    }

    this.middleware(req, res, next);
  };

  constructor(
    private readonly client: RedisClient,
    private readonly options: RateLimiterOptions,
  ) {}

  initialize(): void {
    this.middleware ??= rateLimit({
      windowMs: this.options.windowMs,
      limit: this.options.limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      store: new RedisStore({
        prefix: this.options.prefix,
        sendCommand: (...args: string[]) => this.client.sendCommand(args) as Promise<RedisReply>,
      }),
      handler: (_req, _res, next) => {
        next(new RateLimitedException(this.options.message));
      },
    });
  }
}

/** Creates independently configured limiters from one implementation. */
@injectable()
export class RedisRateLimiterFactory {
  constructor(@inject(CORE_TYPES.RedisClient) private readonly client: RedisClient) {}

  create(options: RateLimiterOptions): RedisRateLimiter {
    return new RedisRateLimiter(this.client, options);
  }
}
