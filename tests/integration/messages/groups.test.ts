import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { type ApiUser, MessagingApiFixture } from './messaging-api.fixture.js';

describe('Group CRUD API', () => {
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

  async function users(): Promise<[ApiUser, ApiUser, ApiUser]> {
    const owner = await fixture.verifiedUser('Owner');
    const guest = await fixture.verifiedUser('Guest');
    const outsider = await fixture.verifiedUser('Outsider');
    await fixture.setUsername(owner, 'owner_one');
    await fixture.setUsername(guest, 'guest_one');
    await fixture.setUsername(outsider, 'outside');

    return [owner, guest, outsider];
  }

  it('creates a group from a title plus ids and @handles', async () => {
    const [owner, guest] = await users();
    const response = await app.request
      .post('/api/chats/group')
      .set(owner.headers)
      .send({ title: 'Team', members: [guest.id, '@owner_one'] });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({ type: 'group', title: 'Team' });
    expect(
      response.body.data.participants
        .map((participant: { userId: string }) => participant.userId)
        .sort(),
    ).toEqual([owner.id, guest.id].sort());
  });

  it('rejects unknown handles with details and no partial group', async () => {
    const [owner] = await users();
    const response = await app.request
      .post('/api/chats/group')
      .set(owner.headers)
      .send({ title: 'Team', members: ['@nobody'] });

    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: { invalidMembers: ['@nobody'] },
    });
    expect((await app.request.get('/api/chats').set(owner.headers)).body.data).toHaveLength(0);
  });

  it('requires authentication and a group owner for writes', async () => {
    const [owner, guest, outsider] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const anonymous = await app.request
      .post(`/api/chats/${chatId}/members`)
      .send({ members: [outsider.id] });
    expect(anonymous.status).toBe(401);

    const forbidden = await app.request
      .post(`/api/chats/${chatId}/members`)
      .set(guest.headers)
      .send({ members: [outsider.id] });
    expect(forbidden.status).toBe(403);

    const wrongTarget = await app.request.delete(`/api/chats/${chatId}`).set(guest.headers);
    expect(wrongTarget.status).toBe(403);
  });

  it('lists active members only, reactivates a leaver, and blocks their stale access', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const listed = await app.request.get(`/api/chats/${chatId}/members`).set(guest.headers);
    expect(listed.status).toBe(200);
    expect(listed.body.data).toHaveLength(2);
    expect(
      listed.body.data.find((member: { role: string }) => member.role === 'owner').userId,
    ).toBe(owner.id);

    const leave = await app.request.post(`/api/chats/${chatId}/leave`).set(guest.headers);
    expect(leave.status).toBe(204);
    expect(
      (await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers)).body.data,
    ).toHaveLength(1);

    const stalePost = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(guest.headers)
      .send({ body: 'still here?' });
    expect(stalePost.status).toBe(403);
    expect(stalePost.body.error.code).toBe('NOT_CHAT_MEMBER');

    const staleSearch = await app.request
      .get(`/api/chats/${chatId}/messages/search?q=still`)
      .set(guest.headers);
    expect(staleSearch.status).toBe(403);

    const readded = await app.request
      .post(`/api/chats/${chatId}/members`)
      .set(owner.headers)
      .send({ members: [guest.id] });
    expect(readded.status).toBe(200);
    expect(readded.body.data).toHaveLength(2);

    const restored = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(guest.headers)
      .send({ body: 'back again' });
    expect(restored.status).toBe(201);
  });

  it('refuses owner exit and resolves non-group targets to 404', async () => {
    const [owner, guest, outsider] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const leave = await app.request.post(`/api/chats/${chatId}/leave`).set(owner.headers);
    expect(leave.status).toBe(409);
    expect(leave.body.error.code).toBe('OWNER_CANNOT_LEAVE');

    const removeSelf = await app.request
      .delete(`/api/chats/${chatId}/members/${owner.id}`)
      .set(owner.headers);
    expect(removeSelf.status).toBe(409);

    const removeUppercaseOwner = await app.request
      .delete(`/api/chats/${chatId}/members/${owner.id.toUpperCase()}`)
      .set(owner.headers);
    expect(removeUppercaseOwner.status).toBe(409);
    expect(
      (await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers)).body.data,
    ).toHaveLength(2);

    const outsiderList = await app.request
      .get(`/api/chats/${chatId}/members`)
      .set(outsider.headers);
    expect(outsiderList.status).toBe(403);

    const directId = await fixture.openDirectChat(guest.id, owner.headers);
    const directAsGroup = await app.request
      .get(`/api/chats/${directId}/members`)
      .set(owner.headers);
    expect(directAsGroup.status).toBe(404);

    const missingMember = await app.request
      .delete(`/api/chats/${chatId}/members/${outsider.id}`)
      .set(owner.headers);
    expect(missingMember.status).toBe(404);
  });

  it('rejects a candidate blocked with the owner', async () => {
    const [owner, guest] = await users();
    await fixture.block(guest.id, owner.id);
    const blocked = await app.request
      .post('/api/chats/group')
      .set(owner.headers)
      .send({ title: 'Team', members: [guest.id] });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('USER_BLOCKED');
  });

  it('deletes a group and cascades it out of every chat list', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);
    await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(owner.headers)
      .send({ body: 'temporary' });

    const deleted = await app.request.delete(`/api/chats/${chatId}`).set(owner.headers);
    expect(deleted.status).toBe(204);

    for (const user of [owner, guest]) {
      const list = await app.request.get('/api/chats').set(user.headers);
      expect(list.body.data.map((chat: { id: string }) => chat.id)).not.toContain(chatId);
    }
    const afterDelete = await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers);
    expect(afterDelete.status).toBe(404);
  });
});
