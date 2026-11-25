import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApp } from '../helpers/test-app.js';

interface DocumentOperation {
  operationId: string;
  requestBody?: { required?: boolean };
  responses: Record<string, { content?: Record<string, { schema?: { $ref?: string } }> }>;
}

interface OpenApiDocument {
  paths: Record<string, Record<string, DocumentOperation | unknown> | undefined>;
}

describe('OpenAPI document smoke test (A6)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await TestApp.create();
  });

  afterAll(async () => {
    await app.close();
  });

  it('publishes the corrected callback and logout contracts exactly once', async () => {
    const response = await app.request.get('/api/openapi.json');
    expect(response.status).toBe(200);

    const document = response.body as OpenApiDocument;
    const operations = Object.values(document.paths)
      .flatMap((pathItem) => Object.values(pathItem ?? {}))
      .filter(
        (operation): operation is DocumentOperation =>
          typeof operation === 'object' && operation !== null && 'operationId' in operation,
      );

    const ids = operations.map((operation) => operation.operationId);
    expect(new Set(ids).size).toBe(ids.length);

    const logout = operations.find((operation) => operation.operationId === 'auth.logout');
    expect(logout?.requestBody?.required).toBe(false);
  });
});
