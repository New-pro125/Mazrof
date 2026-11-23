import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Channel forward attribution', () => {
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

  it('snapshots the source channel title when forwarding to a group', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('ChannelOwner'),
      await fixture.verifiedUser('GroupOwner'),
    ];
    const channelId = await fixture.createChannel(owner.headers, 'Daily Brief', 'News');
    const groupId = await fixture.createGroup(reader.headers, 'Reading Club', [owner.id]);

    const posted = await app.request
      .post(`/api/chats/${channelId}/messages`)
      .set(owner.headers)
      .send({ body: 'Headlines' });
    expect(posted.status).toBe(201);

    const forwarded = await app.request
      .post(`/api/chats/${channelId}/messages/${posted.body.data.id}/forward`)
      .set(owner.headers)
      .send({ targetChatId: groupId });
    expect(forwarded.status).toBe(201);
    expect(forwarded.body.data).toMatchObject({
      body: 'Headlines',
      forwardedFromChatId: channelId,
      forwardedFromMessageId: posted.body.data.id,
      forwardedFromTitle: 'Daily Brief',
    });
  });

  it('leaves attribution null for forwards from non-channel chats', async () => {
    const [alice, bob] = [
      await fixture.verifiedUser('Alice'),
      await fixture.verifiedUser('Bob'),
    ];
    const source = await fixture.openDirectChat(bob.id, alice.headers);
    const target = await fixture.createGroup(alice.headers, 'Scratchpad');
    const sent = await app.request
      .post(`/api/chats/${source}/messages`)
      .set(alice.headers)
      .send({ body: 'plain forward' });

    const forwarded = await app.request
      .post(`/api/chats/${source}/messages/${sent.body.data.id}/forward`)
      .set(alice.headers)
      .send({ targetChatId: target });
    expect(forwarded.status).toBe(201);
    expect(forwarded.body.data.forwardedFromTitle).toBeNull();
  });
});
