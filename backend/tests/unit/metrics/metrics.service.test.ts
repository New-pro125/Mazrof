import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { MetricsService } from '@/core/metrics/metrics.service.js';

describe('metrics route labels (R2)', () => {
  it('uses the canonical path captured when the route matched', () => {
    const request = {
      method: 'GET',
      baseUrl: '',
      route: { path: '/:id' },
      canonicalRoutePath: '/api/chats/:id',
    } as unknown as Request;

    expect(MetricsService.routeLabel(request)).toBe('/api/chats/:id');
  });

  it('falls back to unmatched when no documented route captured a path', () => {
    const request = {
      method: 'GET',
      baseUrl: '/api',
      route: { path: '/:id' },
    } as unknown as Request;

    expect(MetricsService.routeLabel(request)).toBe('unmatched');
  });
});
