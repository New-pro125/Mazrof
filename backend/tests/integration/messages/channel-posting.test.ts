import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Channel posting', () => {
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

  function post(
    user: { headers: Record<string, string> },
    chatId: string,
    body: string,
    replyToMessageId?: string,
  ) {
    return app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(user.headers)
      .send(replyToMessageId === undefined ? { body } : { body, replyToMessageId });
  }

  function history(user: { headers: Record<string, string> }, chatId: string) {
    return app.request.get(`/api/chats/${chatId}/messages`).set(user.headers);
  }

  it('lets only owners and admins publish posts while subscribers comment and nest replies', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await fixture.createChannel(owner.headers);
    await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);

    const postResponse = await post(owner, chatId, 'Announcement');
    expect(postResponse.status).toBe(201);
    const postId = postResponse.body.data.id as string;

    const forbidden = await post(reader, chatId, 'I tried to post');
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('CHANNEL_ADMIN_REQUIRED');

    const comment = await post(reader, chatId, 'Nice', postId);
    expect(comment.status).toBe(201);
    expect(comment.body.data.replyToMessageId).toBe(postId);

    const nested = await post(reader, chatId, 'Agreed', comment.body.data.id as string);
    expect(nested.status).toBe(201);
    expect(nested.body.data.replyToMessageId).toBe(comment.body.data.id);

    const messages = await history(reader, chatId);
    expect(messages.status).toBe(200);
    expect(messages.body.data.map((message: { id: string }) => message.id)).toEqual([
      nested.body.data.id,
      comment.body.data.id,
      postId,
    ]);
  });

  it('rejects missing and foreign reply targets', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const chatId = await fixture.createChannel(owner.headers);
    const otherChatId = await fixture.createChannel(owner.headers, 'Other');
    await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);

    const missing = await post(reader, chatId, 'x', '00000000-0000-7000-8000-000000000099');
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(missing.body.error.message).toBe('Reply target must belong to this chat');

    const foreignPost = await post(owner, otherChatId, 'Elsewhere');
    const foreign = await post(reader, chatId, 'x', foreignPost.body.data.id as string);
    expect(foreign.status).toBe(400);
    expect(foreign.body.error.code).toBe('VALIDATION_ERROR');
    expect(foreign.body.error.message).toBe('Reply target must belong to this chat');
  });

  it('denies non-subscribers and enforces comment moderation', async () => {
    const [owner, reader, outsider] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
      await fixture.verifiedUser('Outsider'),
    ];
    const chatId = await fixture.createChannel(owner.headers);
    await app.request.post(`/api/chats/${chatId}/subscribe`).set(reader.headers);

    expect((await history(outsider, chatId)).status).toBe(403);
    expect((await post(outsider, chatId, 'Hello')).body.error.code).toBe('NOT_CHAT_MEMBER');

    const postResponse = await post(owner, chatId, 'Rules');
    const postId = postResponse.body.data.id as string;
    const comment = await post(reader, chatId, 'Thanks', postId);
    const commentId = comment.body.data.id as string;

    await app.request.post(`/api/chats/${chatId}/members/${reader.id}/admin`).set(owner.headers);

    const adminEditsComment = await app.request
      .patch(`/api/chats/${chatId}/messages/${commentId}`)
      .set(reader.headers)
      .send({ body: 'Updated' });
    expect(adminEditsComment.status).toBe(200);

    const adminEditsPost = await app.request
      .patch(`/api/chats/${chatId}/messages/${postId}`)
      .set(reader.headers)
      .send({ body: 'Hijacked' });
    expect(adminEditsPost.status).toBe(403);
    expect(adminEditsPost.body.error.code).toBe('FORBIDDEN');

    const ownerDeletesPost = await app.request
      .delete(`/api/chats/${chatId}/messages/${postId}`)
      .set(owner.headers);
    expect(ownerDeletesPost.status).toBe(204);
  });

  it('applies the same posting rule to media and forwarded messages', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const sourceChatId = await fixture.createGroup(owner.headers, 'Source', [reader.id]);
    const channelId = await fixture.createChannel(owner.headers);
    await app.request.post(`/api/chats/${channelId}/subscribe`).set(reader.headers);

    const source = await post(owner, sourceChatId, 'Forward me');
    const forwarded = await app.request
      .post(`/api/chats/${sourceChatId}/messages/${source.body.data.id}/forward`)
      .set(reader.headers)
      .send({ targetChatId: channelId });
    expect(forwarded.status).toBe(403);
    expect(forwarded.body.error.code).toBe('CHANNEL_ADMIN_REQUIRED');

    const ownerForward = await app.request
      .post(`/api/chats/${sourceChatId}/messages/${source.body.data.id}/forward`)
      .set(owner.headers)
      .send({ targetChatId: channelId });
    expect(ownerForward.status).toBe(201);
  });

  it('lets subscribers forward channel posts out of a channel', async () => {
    const [owner, reader] = [
      await fixture.verifiedUser('Owner'),
      await fixture.verifiedUser('Reader'),
    ];
    const channelId = await fixture.createChannel(owner.headers);
    const targetChatId = await fixture.createGroup(reader.headers, 'Destination');
    await app.request.post(`/api/chats/${channelId}/subscribe`).set(reader.headers);

    const postResponse = await post(owner, channelId, 'Shareable');
    const forwarded = await app.request
      .post(`/api/chats/${channelId}/messages/${postResponse.body.data.id as string}/forward`)
      .set(reader.headers)
      .send({ targetChatId });

    expect(forwarded.status).toBe(201);
    expect(forwarded.body.data.forwardedFromChatId).toBe(channelId);
  });
});
