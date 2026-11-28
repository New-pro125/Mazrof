import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ApiResponse } from '@/core/http/response/api-response.js';
import { MetricsRouter } from '@/core/metrics/metrics.router.js';

function createApp(apiResponse: ApiResponse) {
  const metrics = {
    metrics: vi.fn().mockResolvedValue('# HELP messenger_http_requests_total Total requests\n'),
    contentType: 'text/plain; version=0.0.4; charset=utf-8',
  };
  const config = { http: { metricsToken: 'secret' } };
  const router = new MetricsRouter(metrics as never, config as never, apiResponse);

  return express()
    .use((req, _res, next) => {
      req.requestId = 'request-1';
      next();
    })
    .use('/metrics', router.router);
}

describe('metrics authorization envelope (A9, R10)', () => {
  it('uses ApiResponse.fail while preserving WWW-Authenticate', async () => {
    const fail = vi.spyOn(ApiResponse.prototype, 'fail');
    const app = createApp(new ApiResponse());

    const response = await request(app).get('/metrics');

    expect(response.status).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    expect(response.body).toEqual({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Metrics access requires a bearer token' },
      meta: { requestId: 'request-1' },
    });
    expect(fail).toHaveBeenCalledTimes(1);
  });

  it('still serves plain-text metrics to the configured bearer token', async () => {
    const app = createApp(new ApiResponse());

    const response = await request(app).get('/metrics').set('Authorization', 'Bearer secret');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('messenger_http_requests_total');
  });
});
