import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Channel routes', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    fixture = new MessagingApiFixture(app);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    fixture.auth.emails.clear();
  });

  it('requires authentication and validated bodies', async () => {
    const anonymous = await app.request.post('/api/chats/channel').send({ title: 'News' });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe('UNAUTHORIZED');

    const user = await fixture.verifiedUser('Owner');
    const invalid = await app.request
      .post('/api/chats/channel')
      .set(user.headers)
      .send({ title: '' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('creates a channel and subscribes through the documented routes', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const reader = await fixture.verifiedUser('Reader');

    const created = await app.request
      .post('/api/chats/channel')
      .set(owner.headers)
      .send({ title: 'News', description: 'Daily' });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      type: 'channel',
      title: 'News',
      description: 'Daily',
      visibility: 'public',
    });

    const chatId = created.body.data.id as string;
    const first = await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);
    expect(first.status).toBe(201);
    const repeat = await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);
    expect(repeat.status).toBe(200);

    const operations = await app.request.get('/api/openapi.json');
    expect(operations.body.paths['/api/chats/channel'].post.operationId).toBe(
      'chats.createChannel',
    );
    expect(operations.body.paths['/api/chats/:chatId/subscribe'].post.operationId).toBe(
      'chats.subscribe',
    );
  });
});
