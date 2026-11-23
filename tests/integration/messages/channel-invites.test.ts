import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { TestApp } from '../../helpers/test-app.js';
import { type ApiUser, MessagingApiFixture } from './messaging-api.fixture.js';

const sha256 = (token: string): string => createHash('sha256').update(token).digest('hex');

describe('Channel invite API', () => {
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

  async function users(): Promise<[ApiUser, ApiUser, ApiUser]>;
  async function users(count: number): Promise<ApiUser[]>;
  async function users(count = 3): Promise<ApiUser[]> {
    const created: ApiUser[] = [];

    for (let index = 0; index < count; index += 1) {
      created.push(await fixture.verifiedUser(`User${index}`));
    }

    return created;
  }

  function tokenFrom(url: string): string {
    const token = new URL(url).pathname.split('/').pop();

    if (!token) {
      throw new Error(`Invite URL had no token: ${url}`);
    }

    return token;
  }

  it('runs the full owner flow with a hash-only, rotating, revocable link', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createChannel(owner.headers, 'News');

    const missing = await app.request.get(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('GROUP_INVITE_NOT_FOUND');

    const issued = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(issued.status).toBe(201);
    expect(issued.body.data.url).toMatch(/^https?:\/\/[^/]+\/invite\/[A-Za-z0-9_-]{32}$/);
    const firstToken = tokenFrom(issued.body.data.url);

    const metadata = await app.request.get(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(metadata.status).toBe(200);
    expect(metadata.body.data).toEqual({
      tokenHint: firstToken.slice(-4),
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(JSON.stringify(metadata.body.data)).not.toContain(firstToken);

    const stored = await app.pool.query<{ token_hash: string; token_hint: string }>(
      'SELECT token_hash, token_hint FROM group_invites WHERE chat_id = $1',
      [chatId],
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]?.token_hash).toBe(sha256(firstToken));
    expect(JSON.stringify(stored.rows[0])).not.toContain(firstToken);

    const rotated = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.rotated).toBe(true);
    const secondToken = tokenFrom(rotated.body.data.url);
    expect(secondToken).not.toBe(firstToken);

    const replay = await app.request
      .post(`/api/chats/invite/${firstToken}/join`)
      .set(guest.headers);
    expect(replay.status).toBe(404);
    expect(replay.body.error.code).toBe('GROUP_INVITE_INVALID');

    const revoked = await app.request.delete(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(revoked.status).toBe(204);

    const afterRevoke = await app.request
      .post(`/api/chats/invite/${secondToken}/join`)
      .set(guest.headers);
    expect(afterRevoke.status).toBe(404);
    expect(afterRevoke.body.error.code).toBe('GROUP_INVITE_INVALID');

    const repeatRevoke = await app.request.delete(`/api/chats/${chatId}/invite`).set(owner.headers);
    expect(repeatRevoke.status).toBe(204);
  });

  it('redeems as an active subscriber, no-ops, and reactivates leavers', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createChannel(owner.headers, 'News');
    const issued = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    const token = tokenFrom(issued.body.data.url);

    const joined = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
    expect(joined.status).toBe(200);
    expect(joined.body.data).toMatchObject({ id: chatId, type: 'channel' });

    const members = await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers);
    expect(members.body.data).toMatchObject([
      { userId: owner.id, role: 'owner' },
      { userId: guest.id, role: 'subscriber' },
    ]);

    const active = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
    expect(active.status).toBe(200);

    const leave = await app.request.post(`/api/chats/${chatId}/leave`).set(guest.headers);
    expect(leave.status).toBe(204);

    const rejoined = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
    expect(rejoined.status).toBe(200);
    const afterRejoin = await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers);
    expect(afterRejoin.body.data).toHaveLength(2);
    expect(afterRejoin.body.data).toMatchObject([
      { userId: owner.id, role: 'owner' },
      { userId: guest.id, role: 'subscriber' },
    ]);
  });

  it('refuses non-owners and unauthenticated invite management', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createChannel(owner.headers, 'News');

    const anonymous = await app.request.post(`/api/chats/${chatId}/invite`);
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error.code).toBe('UNAUTHORIZED');

    for (const response of [
      await app.request.get(`/api/chats/${chatId}/invite`).set(guest.headers),
      await app.request.post(`/api/chats/${chatId}/invite`).set(guest.headers),
      await app.request.delete(`/api/chats/${chatId}/invite`).set(guest.headers),
    ]) {
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('applies owner blocks during redemption', async () => {
    const [owner, guest] = await users();
    const chatId = await fixture.createChannel(owner.headers, 'News');
    const issued = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    const token = tokenFrom(issued.body.data.url);

    await fixture.block(owner.id, guest.id);
    const blocked = await app.request.post(`/api/chats/invite/${token}/join`).set(guest.headers);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('USER_BLOCKED');
  });

  it('ignores GROUP_MAX_MEMBERS for channel redemption', async () => {
    const [owner, first, second] = await users();
    const chatId = await fixture.createChannel(owner.headers, 'News');
    const issued = await app.request.post(`/api/chats/${chatId}/invite`).set(owner.headers);
    const token = tokenFrom(issued.body.data.url);
    const config = app.container.get<AppConfig>(CORE_TYPES.Config);
    const originalMax = config.groups.maxMembers;
    (config.groups as { maxMembers: number }).maxMembers = 1;

    try {
      const firstJoin = await app.request
        .post(`/api/chats/invite/${token}/join`)
        .set(first.headers);
      expect(firstJoin.status).toBe(200);
      const secondJoin = await app.request
        .post(`/api/chats/invite/${token}/join`)
        .set(second.headers);
      expect(secondJoin.status).toBe(200);
    } finally {
      (config.groups as { maxMembers: number }).maxMembers = originalMax;
    }
  });
});
