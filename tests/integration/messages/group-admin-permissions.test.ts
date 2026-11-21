import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MediaFixture, type UploadTicketResponse } from '../../fixtures/media.fixture.js';
import { expectError, expectNoContent, expectSuccess } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';
import { type ApiUser, MessagingApiFixture } from './messaging-api.fixture.js';

interface MemberView {
  userId: string;
  role: 'member' | 'admin' | 'owner';
}

interface MessageView {
  id: string;
  media?: { mediaId: string; downloadUrl: string };
}

describe('Group admin permissions API', () => {
  let app: TestApp;
  let fixture: MessagingApiFixture;
  let media: MediaFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    fixture = new MessagingApiFixture(app);
    media = new MediaFixture(app);
  });

  afterAll(async () => {
    await media.cleanup();
    await app.close();
  });

  beforeEach(async () => {
    await app.clearDatabase();
    fixture.auth.emails.clear();
    media.scanner.mode = 'clean';
  });

  async function users(count: 2): Promise<[ApiUser, ApiUser]>;
  async function users(count: 3): Promise<[ApiUser, ApiUser, ApiUser]>;
  async function users(count: 4): Promise<[ApiUser, ApiUser, ApiUser, ApiUser]>;
  async function users(count: number): Promise<ApiUser[]> {
    const created: ApiUser[] = [];

    for (let index = 0; index < count; index += 1) {
      created.push(await fixture.verifiedUser(`User${index}`));
    }

    return created;
  }

  function promote(headers: Record<string, string>, chatId: string, userId: string) {
    return app.request.post(`/api/chats/${chatId}/members/${userId}/admin`).set(headers);
  }

  function demote(headers: Record<string, string>, chatId: string, userId: string) {
    return app.request.delete(`/api/chats/${chatId}/members/${userId}/admin`).set(headers);
  }

  async function send(user: ApiUser, chatId: string, body: string): Promise<string> {
    const response = await app.request
      .post(`/api/chats/${chatId}/messages`)
      .set(user.headers)
      .send({ body });

    return expectSuccess<MessageView>(response, 201).id;
  }

  function edit(user: ApiUser, chatId: string, messageId: string, body: string) {
    return app.request
      .patch(`/api/chats/${chatId}/messages/${messageId}`)
      .set(user.headers)
      .send({ body });
  }

  function remove(user: ApiUser, chatId: string, messageId: string) {
    return app.request.delete(`/api/chats/${chatId}/messages/${messageId}`).set(user.headers);
  }

  function listMessages(user: ApiUser, chatId: string) {
    return app.request.get(`/api/chats/${chatId}/messages`).set(user.headers);
  }

  async function readyPng(user: ApiUser): Promise<string> {
    const response = await app.request
      .post('/api/media/uploads')
      .set(user.headers)
      .send({ contentType: 'image/png', sizeBytes: 11 });
    const ticket = expectSuccess<UploadTicketResponse>(response, 201);

    media.track(ticket);
    await media.put(ticket, Buffer.from('clean-bytes'), 'image/png');
    expectSuccess(
      await app.request.post(`/api/media/${ticket.mediaId}/finalize`).set(user.headers),
      200,
    );

    return ticket.mediaId;
  }

  it('promotes and demotes admins idempotently', async () => {
    const [owner, guest] = await users(2);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const promoted = expectSuccess<MemberView>(await promote(owner.headers, chatId, guest.id));
    expect(promoted).toMatchObject({ userId: guest.id, role: 'admin' });

    const repeatedPromote = expectSuccess<MemberView>(
      await promote(owner.headers, chatId, guest.id),
    );
    expect(repeatedPromote.role).toBe('admin');

    const members = await app.request.get(`/api/chats/${chatId}/members`).set(owner.headers);
    expect(
      expectSuccess<MemberView[]>(members).find((member) => member.userId === guest.id)?.role,
    ).toBe('admin');

    const demoted = expectSuccess<MemberView>(await demote(owner.headers, chatId, guest.id));
    expect(demoted).toMatchObject({ userId: guest.id, role: 'member' });

    const repeatedDemote = expectSuccess<MemberView>(await demote(owner.headers, chatId, guest.id));
    expect(repeatedDemote.role).toBe('member');
  });

  it('rejects non-owners, missing or left targets, and owner role changes', async () => {
    const [owner, guest, outsider] = await users(3);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    expectError(await promote(guest.headers, chatId, outsider.id), 403, 'FORBIDDEN');
    expectError(await promote(owner.headers, chatId, outsider.id), 404, 'NOT_FOUND');
    expectError(
      await promote(owner.headers, chatId, owner.id.toUpperCase()),
      409,
      'OWNER_ROLE_IMMUTABLE',
    );
    expectError(await demote(owner.headers, chatId, owner.id), 409, 'OWNER_ROLE_IMMUTABLE');

    expectNoContent(await app.request.post(`/api/chats/${chatId}/leave`).set(guest.headers));
    expectError(await promote(owner.headers, chatId, guest.id), 404, 'NOT_FOUND');
  });

  it('enforces the fixed moderation matrix in groups', async () => {
    const [owner, adminA, adminB, member] = await users(4);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [
      adminA.id,
      adminB.id,
      member.id,
    ]);
    expectSuccess(await promote(owner.headers, chatId, adminA.id));
    expectSuccess(await promote(owner.headers, chatId, adminB.id));

    const memberMessage = await send(member, chatId, 'member message');
    const adminBMessage = await send(adminB, chatId, 'admin message');
    const ownerMessage = await send(owner, chatId, 'owner message');

    expectError(await edit(member, chatId, adminBMessage, 'no'), 403, 'FORBIDDEN');
    expectError(await remove(member, chatId, adminBMessage), 403, 'FORBIDDEN');

    expectSuccess<MessageView>(await edit(adminA, chatId, memberMessage, 'moderated'));
    expectNoContent(await remove(adminA, chatId, adminBMessage));

    expectError(await edit(adminA, chatId, ownerMessage, 'no'), 403, 'FORBIDDEN');
    expectError(await remove(adminA, chatId, ownerMessage), 403, 'FORBIDDEN');

    expectNoContent(await remove(owner, chatId, ownerMessage));
  });

  it('keeps direct chat edits and deletes sender-only', async () => {
    const [sender, recipient] = await users(2);
    const chatId = await fixture.openDirectChat(recipient.id, sender.headers);
    const messageId = await send(sender, chatId, 'private');

    expectError(await edit(recipient, chatId, messageId, 'no'), 403, 'FORBIDDEN');
    expectError(await remove(recipient, chatId, messageId), 403, 'FORBIDDEN');
  });

  it('issues signed media URLs to active group members only', async () => {
    const [owner, admin, member] = await users(3);
    const chatId = await fixture.createGroup(owner.headers, 'Team', [admin.id, member.id]);
    expectSuccess(await promote(owner.headers, chatId, admin.id));

    const mediaId = await readyPng(member);
    const sent = await app.request
      .post(`/api/chats/${chatId}/messages/media`)
      .set(member.headers)
      .send({ mediaId, kind: 'image' });
    expectSuccess<MessageView>(sent, 201);

    for (const viewer of [owner, admin, member]) {
      const page = expectSuccess<MessageView[]>(await listMessages(viewer, chatId));
      expect(page[0]?.media?.downloadUrl).toContain(mediaId);
    }

    expectNoContent(await app.request.post(`/api/chats/${chatId}/leave`).set(admin.headers));
    expectError(await listMessages(admin, chatId), 403, 'NOT_CHAT_MEMBER');
  });

  it('registers both role routes in the OpenAPI document', async () => {
    const response = await app.request.get('/api/openapi.json');
    expect(response.status).toBe(200);
    const paths = response.body.paths as Partial<
      Record<string, Partial<Record<'post' | 'delete', { operationId: string }>>>
    >;
    const path = '/api/chats/:chatId/members/:userId/admin';

    expect(paths[path]?.post?.operationId).toBe('chats.promoteAdmin');
    expect(paths[path]?.delete?.operationId).toBe('chats.demoteAdmin');
  });
});
