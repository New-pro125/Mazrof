import express from 'express';
import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { RequestLoggerMiddleware } from '@/core/http/logging/request-logger.js';

const captureLogs = () => {
  const lines: string[] = [];
  const logger = pino(
    { level: 'info' },
    {
      write: (line: string) => {
        lines.push(line);
      },
    },
  );

  return { lines, logger };
};

describe('request logger probe filtering (R12)', () => {
  it('ignores probe paths even when they carry a query string', async () => {
    const { lines, logger } = captureLogs();
    const app = express()
      .use((req, _res, next) => {
        req.requestId = 'request-1';
        next();
      })
      .use(new RequestLoggerMiddleware(logger).handle)
      .get('/metrics', (_req, res) => res.status(200).send('ok'))
      .get('/health/live', (_req, res) => res.status(200).send('ok'))
      .get('/api/ping', (_req, res) => res.status(200).json({ ok: true }));

    await request(app).get('/metrics?from=1');
    await request(app).get('/health/live?probe=1');
    await request(app).get('/api/ping');

    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('/api/ping');
  });
});
