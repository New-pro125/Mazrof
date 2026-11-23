import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Group/channel member search', () => {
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

  const search = (headers: Record<string, string>, chatId: string, q: string, limit?: number) =>
    app.request
      .get(`/api/chats/${chatId}/members/search`)
      .set(headers)
      .query({ q, ...(limit === undefined ? {} : { limit }) });

  it('finds active group members by username or display name, case-insensitively', async () => {
    const [owner, alice, bob] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Alice'),
      await fixture.verifiedUser('Bob'),
    ];
    await fixture.setUsername(owner, 'owner');
    await fixture.setUsername(alice, 'alice');
    await fixture.setUsername(bob, 'bobby');
    const groupId = await fixture.createGroup(owner.headers, 'Team', [alice.id, bob.id]);

    const byUsername = await search(owner.headers, groupId, 'ALICE');
    expect(byUsername.status).toBe(200);
    expect(byUsername.body.data).toMatchObject([
      { userId: alice.id, username: 'alice', displayName: 'Alice' },
    ]);

    const byDisplayName = await search(owner.headers, groupId, 'BOB');
    expect(byDisplayName.status).toBe(200);
    expect(byDisplayName.body.data).toMatchObject([
      { userId: bob.id, username: 'bobby', displayName: 'Bob' },
    ]);
  });

  it('caps results and excludes members who left', async () => {
    const [owner, alpha, beta, gamma] = [
      await fixture.verifiedUser('Alpha'),
      await fixture.verifiedUser('Beta'),
      await fixture.verifiedUser('Gamma'),
      await fixture.verifiedUser('Delta'),
    ];
    const groupId = await fixture.createGroup(owner.headers, 'Team', [alpha.id, beta.id, gamma.id]);

    await app.request.post(`/api/chats/${groupId}/leave`).set(gamma.headers);

    const capped = await search(owner.headers, groupId, 'a', 2);
    expect(capped.status).toBe(200);
    expect(capped.body.data).toHaveLength(2);
    expect(capped.body.data.map((member: { userId: string }) => member.userId)).not.toContain(
      gamma.id,
    );
  });

  it('treats LIKE wildcards in the query as literal characters', async () => {
    const [owner, discounted, regular, escaped] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('50% Off'),
      await fixture.verifiedUser('Full Price'),
      await fixture.verifiedUser('Path\\Name'),
    ];
    const groupId = await fixture.createGroup(owner.headers, 'Team', [
      discounted.id,
      regular.id,
      escaped.id,
    ]);

    const percent = await search(owner.headers, groupId, '%');
    expect(percent.status).toBe(200);
    expect(percent.body.data).toMatchObject([{ userId: discounted.id, displayName: '50% Off' }]);

    const underscore = await search(owner.headers, groupId, '_');
    expect(underscore.status).toBe(200);
    expect(underscore.body.data).toEqual([]);

    const backslash = await search(owner.headers, groupId, '\\');
    expect(backslash.status).toBe(200);
    expect(backslash.body.data).toMatchObject([{ userId: escaped.id, displayName: 'Path\\Name' }]);
  });

  it('searches channel subscribers', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const channelId = await fixture.createChannel(owner.headers, 'News');
    const joined = await app.request.post(`/api/chats/${channelId}/subscribe`).set(reader.headers);
    expect(joined.status).toBe(201);

    const result = await search(owner.headers, channelId, 'read');
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject([
      { userId: reader.id, displayName: 'Reader', role: 'subscriber' },
    ]);
  });

  it('rejects invalid query parameters', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const groupId = await fixture.createGroup(owner.headers, 'Team');

    const empty = await search(owner.headers, groupId, '');
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');

    const oversized = await search(owner.headers, groupId, 'a', 101);
    expect(oversized.status).toBe(400);
    expect(oversized.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('requires authentication and a verified email', async () => {
    const [owner, pending] = [
      await fixture.verifiedUser('Owner'),
      await fixture.unverifiedUser('Pending'),
    ];
    const groupId = await fixture.createGroup(owner.headers, 'Team', [pending.id]);

    const anonymous = await app.request
      .get(`/api/chats/${groupId}/members/search`)
      .query({ q: 'Owner' });
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe('UNAUTHORIZED');

    const unverified = await search(pending.headers, groupId, 'Owner');
    expect(unverified.status).toBe(403);
    expect(unverified.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('returns NOT_CHAT_MEMBER for a verified non-member', async () => {
    const [owner, outsider] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Outsider'),
    ];
    const groupId = await fixture.createGroup(owner.headers, 'Team');

    const result = await search(outsider.headers, groupId, 'Owner');
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe('NOT_CHAT_MEMBER');
  });

  it('leaves group message search unchanged', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const groupId = await fixture.createGroup(owner.headers, 'Team');
    const sent = await app.request
      .post(`/api/chats/${groupId}/messages`)
      .set(owner.headers)
      .send({ body: 'hello search' });
    expect(sent.status).toBe(201);

    const result = await app.request
      .get(`/api/chats/${groupId}/messages/search`)
      .set(owner.headers)
      .query({ q: 'hello' });
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject([{ body: 'hello search' }]);
  });
});
