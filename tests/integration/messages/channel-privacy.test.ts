import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Channel privacy', () => {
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

  const subscribe = (headers: Record<string, string>, chatId: string) =>
    app.request.post(`/api/chats/${chatId}/subscribe`).set(headers);

  const setVisibility = (
    headers: Record<string, string>,
    chatId: string,
    visibility: 'public' | 'private',
  ) => app.request.patch(`/api/chats/${chatId}/visibility`).set(headers).send({ visibility });

  it('hides a private channel from non-members and reopens it for public subscription', async () => {
    const [owner, outsider] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Outsider'),
    ];
    const chatId = await fixture.createChannel(owner.headers, 'News');

    const initial = await app.request.get('/api/chats').set(owner.headers);
    expect(initial.body.data).toMatchObject([{ id: chatId, visibility: 'public' }]);

    const hidden = await setVisibility(owner.headers, chatId, 'private');
    expect(hidden.status).toBe(200);
    expect(hidden.body.data.visibility).toBe('private');

    const denied = await subscribe(outsider.headers, chatId);
    expect(denied.status).toBe(404);
    expect(denied.body.error.code).toBe('NOT_FOUND');

    await setVisibility(owner.headers, chatId, 'public');
    const joined = await subscribe(outsider.headers, chatId);
    expect(joined.status).toBe(201);
  });

  it('keeps active subscribers after the owner switches to private', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await fixture.createChannel(owner.headers, 'News');

    expect((await subscribe(reader.headers, chatId)).status).toBe(201);
    await setVisibility(owner.headers, chatId, 'private');

    const visible = await app.request.get('/api/chats').set(reader.headers);
    expect(visible.body.data).toMatchObject([{ id: chatId }]);

    const repeat = await subscribe(reader.headers, chatId);
    expect(repeat.status).toBe(200);
  });

  it('keeps promoted channel admins after the owner switches to private', async () => {
    const [owner, admin] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Admin'),
    ];
    const chatId = await fixture.createChannel(owner.headers, 'News');

    expect((await subscribe(admin.headers, chatId)).status).toBe(201);
    const promoted = await app.request
      .post(`/api/chats/${chatId}/members/${admin.id}/admin`)
      .set(owner.headers);
    expect(promoted.body.data.role).toBe('admin');

    await setVisibility(owner.headers, chatId, 'private');

    const repeat = await subscribe(admin.headers, chatId);
    expect(repeat.status).toBe(200);
    const visible = await app.request.get('/api/chats').set(admin.headers);
    expect(visible.body.data).toMatchObject([{ id: chatId }]);
  });

  it('allows only the owner to change channel visibility', async () => {
    const [owner, guest] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Guest'),
    ];
    const chatId = await fixture.createChannel(owner.headers, 'News');

    const denied = await setVisibility(guest.headers, chatId, 'private');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('FORBIDDEN');

    const changed = await setVisibility(owner.headers, chatId, 'private');
    expect(changed.status).toBe(200);
    expect(changed.body.data).toMatchObject({ id: chatId, visibility: 'private' });
  });

  it('still blocks a blocked active subscriber after the channel goes private', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await fixture.createChannel(owner.headers, 'News');

    expect((await subscribe(reader.headers, chatId)).status).toBe(201);
    await fixture.block(owner.id, reader.id);
    await setVisibility(owner.headers, chatId, 'private');

    const blocked = await subscribe(reader.headers, chatId);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('USER_BLOCKED');
  });
});
