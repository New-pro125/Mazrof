import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { expectError } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';

describe('protected MFA route order (A8)', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await TestApp.create();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
  });

  it('keeps the current limiter-before-auth error precedence', async () => {
    const response = await app.request.post('/api/auth/mfa/recovery-codes/regenerate');

    expectError(response, 401, 'UNAUTHORIZED');
    expect(response.headers).toMatchObject({
      ratelimit: expect.stringContaining('r=19'),
    });
  });
});
