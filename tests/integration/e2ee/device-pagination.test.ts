import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeE2eeRegistration } from '../../helpers/e2ee-keys.js';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from '../messages/messaging-api.fixture.js';

describe('E2EE device pagination (R3)', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;

  beforeEach(async () => {
    app = await TestApp.create();
    await app.clearDatabase();
    fixture = new MessagingApiFixture(app);
  });

  afterEach(async () => {
    await app.close();
  });

  it('caps the default page and returns a keyset nextCursor', async () => {
    const user = await fixture.auth.createUser({
      displayName: 'E2EE Pagination User',
      emailVerifiedAt: new Date(),
    });
    const headers: Record<string, string>[] = [];

    for (let index = 0; index < 3; index += 1) {
      const tokens = await fixture.auth.mintTokens(user);
      const userHeaders = fixture.auth.bearerHeader(tokens.accessToken);
      const response = await app.request
        .post('/api/e2ee/devices')
        .set(userHeaders)
        .send(makeE2eeRegistration(1));

      expect(response.status).toBe(201);
      headers.push(userHeaders);
    }

    const first = await app.request.get('/api/e2ee/devices?limit=2').set(headers[0] ?? {});
    expect(first.status).toBe(200);
    expect(first.body.data).toHaveLength(2);
    expect(first.body.meta.pagination).toMatchObject({ pageSize: 2 });
    expect(first.body.meta.pagination.nextCursor).toBeTypeOf('string');

    const cursor = first.body.meta.pagination.nextCursor as string;
    const second = await app.request
      .get(`/api/e2ee/devices?limit=2&cursor=${cursor}`)
      .set(headers[0] ?? {});
    expect(second.status).toBe(200);
    expect(second.body.data).toHaveLength(1);
    expect(second.body.data[0].deviceId).not.toBe(first.body.data[0].deviceId);
    expect(second.body.meta.pagination.nextCursor).toBeNull();
  });

  it('rejects an invalid page size instead of returning an unbounded list', async () => {
    const user = await fixture.verifiedUser('E2EE Invalid Page User');

    const response = await app.request.get('/api/e2ee/devices?limit=0').set(user.headers);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
