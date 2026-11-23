import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Channel members', () => {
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

  async function createChannel(user: { headers: Record<string, string> }): Promise<string> {
    const response = await app.request
      .post('/api/chats/channel')
      .set(user.headers)
      .send({ title: 'News' });
    return response.body.data.id as string;
  }

  it('lets the owner manage subscribers and channel admins', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await createChannel(owner);
    await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);

    const promote = await app.request
      .post(`/api/chats/${chatId}/members/${reader.id}/admin`)
      .set(owner.headers);
    expect(promote.status).toBe(200);
    expect(promote.body.data.role).toBe('admin');

    const demote = await app.request
      .delete(`/api/chats/${chatId}/members/${reader.id}/admin`)
      .set(owner.headers);
    expect(demote.status).toBe(200);
    expect(demote.body.data.role).toBe('subscriber');

    const listed = await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers);
    expect(listed.body.data.map((member: { role: string }) => member.role)).toEqual([
      'owner',
      'subscriber',
    ]);
  });

  it('rejects non-owners, outsiders, and owner removal in channels', async () => {
    const [owner, reader, outsider] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
      await fixture.verifiedUser('Outsider'),
    ];
    const chatId = await createChannel(owner);

    const outsiderList = await app.request.get(`/api/chats/${chatId}/members`).set(outsider.headers);
    expect(outsiderList.status).toBe(403);
    expect(outsiderList.body.error.code).toBe('NOT_CHAT_MEMBER');

    await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);
    const nonOwner = await app.request
      .post(`/api/chats/${chatId}/members/${reader.id}/admin`)
      .set(reader.headers);
    expect(nonOwner.status).toBe(403);
    expect(nonOwner.body.error.code).toBe('FORBIDDEN');

    const removeOwner = await app.request
      .delete(`/api/chats/${chatId}/members/${owner.id}`)
      .set(owner.headers);
    expect(removeOwner.status).toBe(409);
    expect(removeOwner.body.error.code).toBe('OWNER_CANNOT_LEAVE');
  });

  it('supports leave and owner deletion for channels', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await createChannel(owner);
    await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);

    expect((await app.request.post(`/api/chats/${chatId}/leave`).set(reader.headers)).status).toBe(
      204,
    );
    const afterLeave = await app.request
      .get(`/api/chats/${chatId}/messages`)
      .set(reader.headers);
    expect(afterLeave.status).toBe(403);
    expect(afterLeave.body.error.code).toBe('NOT_CHAT_MEMBER');

    expect((await app.request.delete(`/api/chats/${chatId}`).set(owner.headers)).status).toBe(204);
  });
});
