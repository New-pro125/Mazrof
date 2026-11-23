import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Channel lifecycle', () => {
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

  it('creates public channels, joins open, and preserves preferences on rejoin', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await fixture.createChannel(owner.headers, 'News', 'Daily');

    const list = await app.request.get('/api/chats').set(owner.headers);
    expect(list.body.data).toMatchObject([
      {
        id: chatId,
        type: 'channel',
        title: 'News',
        description: 'Daily',
        visibility: 'public',
      },
    ]);

    const first = await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);
    expect(first.status).toBe(201);
    const repeat = await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);
    expect(repeat.status).toBe(200);

    await app.pool.query(
      `update chat_members set last_read_at = now(), muted_at = now()
       where chat_id = $1 and user_id = $2`,
      [chatId, reader.id],
    );
    await app.request.post(`/api/chats/${chatId}/leave`).set(reader.headers);
    const rejoined = await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);
    expect(rejoined.status).toBe(201);

    const stored = await app.pool.query<{ role: string; muted_at: Date | null }>(
      'select role, muted_at from chat_members where chat_id = $1 and user_id = $2',
      [chatId, reader.id],
    );
    expect(stored.rows[0]).toMatchObject({ role: 'subscriber' });
    expect(stored.rows[0]?.muted_at).toBeInstanceOf(Date);
  });

  it('blocks subscription when the channel owner has blocked the caller', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await fixture.createChannel(owner.headers);

    await fixture.block(owner.id, reader.id);
    const blocked = await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('USER_BLOCKED');
  });

  it('rejects unauthenticated writes and invalid channel ids', async () => {
    const anonymous = await app.request
      .post('/api/chats/00000000-0000-7000-8000-000000000099/subscribe');
    expect(anonymous.status).toBe(401);

    const user = await fixture.verifiedUser('Reader');
    const missing = await app.request
      .post('/api/chats/00000000-0000-7000-8000-000000000099/subscribe')
      .set(user.headers);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('documents subscriber as a member role', async () => {
    const docs = await app.request.get('/api/openapi.json');
    const schemas = docs.body.components.schemas as Record<
      string,
      { properties?: Record<string, { enum?: string[] }> }
    >;

    expect(schemas['GroupMember']?.properties?.['role']?.enum).toEqual([
      'member',
      'admin',
      'owner',
      'subscriber',
    ]);
  });
});
