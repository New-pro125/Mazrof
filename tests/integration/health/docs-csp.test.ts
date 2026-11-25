import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';

describe('docs CSP scoping (R9)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await TestApp.create();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows Scalar assets only on documentation routes', async () => {
    const docs = await app.request.get('/api/openapi.json');
    expect(docs.status).toBe(200);
    expect(docs.headers['content-security-policy']).toContain('https://cdn.jsdelivr.net');

    const health = await app.request.get('/health/live');
    expect(health.status).toBe(200);
    expect(health.headers['content-security-policy']).toContain("default-src 'none'");
    expect(health.headers['content-security-policy']).not.toContain('cdn.jsdelivr.net');
  });
});
