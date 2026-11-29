import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { MediaFixture, type UploadTicketResponse } from '../../fixtures/media.fixture.js';
import { expectSuccess } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';

const BYTES = Buffer.from('small png stand-in');

interface MeDto {
  avatarKey: string | null;
  avatarUrl: string | null;
  avatarUrlExpiresAt: string | null;
  pendingEmail: string | null;
  bio: string | null;
}

describe('avatar', () => {
  let app: TestApp;
  let auth: AuthFixture;
  let media: MediaFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
    media = new MediaFixture(app);
  });
  afterAll(async () => {
    await media.cleanup();
    await app.close();
  });
  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
    media.scanner.mode = 'clean';
  });

  const verified = async (email: string) => {
    const user = await auth.createUser({ email, emailVerifiedAt: new Date() });
    const tokens = await auth.mintTokens(user);
    return { user, bearer: auth.bearerHeader(tokens.accessToken) };
  };

  const readyMedia = async (bearer: { Authorization: string }, contentType = 'image/png') => {
    const ticket = expectSuccess<UploadTicketResponse>(
      await app.request
        .post('/api/media/uploads')
        .set(bearer)
        .send({ contentType, sizeBytes: BYTES.length }),
      201,
    );
    media.track(ticket);
    await media.put(ticket, BYTES, contentType);
    expectSuccess(await app.request.post(`/api/media/${ticket.mediaId}/finalize`).set(bearer), 200);
    return ticket;
  };

  it('accepts a ready owned image and presents a signed URL', async () => {
    const { user, bearer } = await verified('avatar-ok@example.com');
    const ticket = await readyMedia(bearer);

    const result = await app.request
      .post('/api/auth/me/avatar')
      .set(bearer)
      .send({ mediaId: ticket.mediaId })
      .expect(200);

    expect(result.body.data.avatarKey).toBe(`media/${user.id}/${ticket.mediaId}.png`);
    expect(result.body.data.avatarUrl).toMatch(/^https?:\/\//);
    expect(result.body.data.avatarUrlExpiresAt).toBeDefined();
  });

  it('rejects foreign, pending, and non-image media', async () => {
    const first = await verified('avatar-first@example.com');
    const second = await verified('avatar-second@example.com');
    const ticket = await readyMedia(first.bearer);

    const foreign = await app.request
      .post('/api/auth/me/avatar')
      .set(second.bearer)
      .send({ mediaId: ticket.mediaId });
    expect(foreign.status).toBeGreaterThanOrEqual(400);
    expect(foreign.body.success).toBe(false);

    const pending = expectSuccess<UploadTicketResponse>(
      await app.request
        .post('/api/media/uploads')
        .set(first.bearer)
        .send({ contentType: 'image/png', sizeBytes: BYTES.length }),
      201,
    );
    media.track(pending);
    const notReady = await app.request
      .post('/api/auth/me/avatar')
      .set(first.bearer)
      .send({ mediaId: pending.mediaId });
    expect(notReady.status).toBeGreaterThanOrEqual(400);
    expect(notReady.body.success).toBe(false);

    const pdf = await readyMedia(first.bearer, 'application/pdf');
    const notImage = await app.request
      .post('/api/auth/me/avatar')
      .set(first.bearer)
      .send({ mediaId: pdf.mediaId });
    expect(notImage.status).toBeGreaterThanOrEqual(400);
    expect(notImage.body.success).toBe(false);
  });

  it('presents signed avatar fields in /me and profile updates', async () => {
    const { user, bearer } = await verified('avatar-me@example.com');
    const ticket = await readyMedia(bearer);
    const key = `media/${user.id}/${ticket.mediaId}.png`;
    await app.request
      .post('/api/auth/me/avatar')
      .set(bearer)
      .send({ mediaId: ticket.mediaId })
      .expect(200);

    const me = expectSuccess<MeDto>(await app.request.get('/api/auth/me').set(bearer), 200);
    expect(me.avatarKey).toBe(key);
    expect(me.avatarUrl).toMatch(/^https?:\/\//);
    expect(me.avatarUrlExpiresAt).toBeDefined();
    expect(me.pendingEmail).toBeNull();

    const patched = expectSuccess<MeDto>(
      await app.request.patch('/api/auth/me').set(bearer).send({ bio: 'avatar test' }),
      200,
    );
    expect(patched.bio).toBe('avatar test');
    expect(patched.avatarKey).toBe(key);
    expect(patched.avatarUrl).toMatch(/^https?:\/\//);
    expect(patched.avatarUrlExpiresAt).toBeDefined();
    expect(patched.pendingEmail).toBeNull();
  });

  it('clears the avatar', async () => {
    const { bearer } = await verified('avatar-clear@example.com');
    const ticket = await readyMedia(bearer);
    await app.request
      .post('/api/auth/me/avatar')
      .set(bearer)
      .send({ mediaId: ticket.mediaId })
      .expect(200);

    const cleared = await app.request.delete('/api/auth/me/avatar').set(bearer).expect(200);
    expect(cleared.body.data.avatarKey).toBeNull();
  });
});
