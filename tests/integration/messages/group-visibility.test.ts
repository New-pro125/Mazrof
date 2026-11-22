import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TestApp } from '../../helpers/test-app.js';
import { MessagingApiFixture } from './messaging-api.fixture.js';

describe('Group visibility API', () => {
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

  it('defaults groups to private and lets the owner switch visibility', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const guest = await fixture.verifiedUser('Guest');
    const created = await app.request
      .post('/api/chats/group')
      .set(owner.headers)
      .send({ title: 'Team', members: [guest.id] });

    expect(created.status).toBe(201);
    expect(created.body.data.visibility).toBe('private');

    const changed = await app.request
      .patch(`/api/chats/${created.body.data.id}/visibility`)
      .set(owner.headers)
      .send({ visibility: 'public' });

    expect(changed.status).toBe(200);
    expect(changed.body.data.visibility).toBe('public');

    const listed = await app.request.get('/api/chats').set(guest.headers);
    expect(
      listed.body.data.find((chat: { id: string }) => chat.id === created.body.data.id),
    ).toMatchObject({
      visibility: 'public',
    });
  });

  it('rejects non-owner changes and invalid visibility values', async () => {
    const owner = await fixture.verifiedUser('Owner');
    const guest = await fixture.verifiedUser('Guest');
    const chatId = await fixture.createGroup(owner.headers, 'Team', [guest.id]);

    const forbidden = await app.request
      .patch(`/api/chats/${chatId}/visibility`)
      .set(guest.headers)
      .send({ visibility: 'public' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const invalid = await app.request
      .patch(`/api/chats/${chatId}/visibility`)
      .set(owner.headers)
      .send({ visibility: 'hidden' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });
});
