import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { expectError } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';

describe('storage preferences', () => {
  let app: TestApp;
  let auth: AuthFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('returns defaults and persists a patch', async () => {
    const user = await auth.createUser({ email: 'storage@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    const initial = await app.request
      .get('/api/auth/me/storage-preferences')
      .set(bearer)
      .expect(200);
    expect(initial.body.data).toEqual({ autoDownloadSizeLimit: 50, maxLimitFileSize: 50 });

    const updated = await app.request
      .patch('/api/auth/me/storage-preferences')
      .set(bearer)
      .send({ autoDownloadSizeLimit: 120, maxLimitFileSize: 80 })
      .expect(200);
    expect(updated.body.data).toEqual({ autoDownloadSizeLimit: 120, maxLimitFileSize: 80 });
  });

  it('rejects out-of-range values and empty bodies', async () => {
    const user = await auth.createUser({ email: 'storage-invalid@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    await app.request
      .patch('/api/auth/me/storage-preferences')
      .set(bearer)
      .send({ maxLimitFileSize: 501 })
      .expect(400);
    await app.request.patch('/api/auth/me/storage-preferences').set(bearer).send({}).expect(400);
  });

  it('requires authentication for GET', async () => {
    const res = await app.request.get('/api/auth/me/storage-preferences');

    expectError(res, 401, 'UNAUTHORIZED');
  });
});
