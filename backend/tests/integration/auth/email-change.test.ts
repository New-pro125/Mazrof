import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { expectError } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';

interface MeBody {
  email: string;
  pendingEmail: string | null;
}

describe('email change', () => {
  let app: TestApp;
  let auth: AuthFixture;

  beforeAll(async () => {
    app = await TestApp.create();
    auth = new AuthFixture(app);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await app.clearDatabase();
    auth.emails.clear();
  });

  it('sends the code to the new address and leaves the old email active', async () => {
    const user = await auth.createUser({ email: 'change-old@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    const before = await app.request.get('/api/auth/me').set(bearer).expect(200);
    expect(before.body.data.pendingEmail).toBeNull();

    const request = await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'changed@example.com' })
      .expect(202);
    expect(request.body.success).toBe(true);

    const me = await app.request.get('/api/auth/me').set(bearer).expect(200);
    expect(me.body.data.email).toBe(user.email);
    expect(me.body.data.pendingEmail).toBe('changed@example.com');
    expect(auth.emails.emailChangeCodeFor('changed@example.com')).toBeTruthy();
  });

  it('commits only after the code is verified and revokes sessions', async () => {
    const user = await auth.createUser({ email: 'change-verify@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'verified@example.com' })
      .expect(202);

    const code = await auth.waitForEmailChangeCode('verified@example.com');
    const wrongCode = code === '000000' ? '111111' : '000000';

    await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code: wrongCode })
      .expect(400);

    await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code })
      .expect(204);

    const updated = await app.pool.query<{ email: string; email_verified_at: Date | null }>(
      'SELECT email, email_verified_at FROM users WHERE id = $1',
      [user.id],
    );
    expect(updated.rows[0]?.email).toBe('verified@example.com');
    expect(updated.rows[0]?.email_verified_at).not.toBeNull();

    // A pre-change refresh token must never mint a new pair after the commit.
    const staleRefresh = await app.request
      .post('/api/auth/token/refresh')
      .send({ refreshToken: tokens.refreshToken });
    expectError(staleRefresh, 401, 'REFRESH_TOKEN_INVALID');
    expect(staleRefresh.body).not.toHaveProperty('data');
    await app.request.get('/api/auth/me').set(bearer).expect(401);
  });

  it('rolls back the email change when refresh-token revocation fails', async () => {
    const user = await auth.createUser({ email: 'atomic-failure@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);
    const target = 'atomic-failure-new@example.com';

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: target })
      .expect(202);
    const code = await auth.waitForEmailChangeCode(target);

    const readState = () =>
      app.pool.query<{
        email: string;
        email_verified_at: Date | null;
        session_version: number;
        consumed_at: Date | null;
      }>(
        `SELECT u.email, u.email_verified_at, u.session_version, r.consumed_at
           FROM users u
           JOIN email_change_requests r ON r.user_id = u.id
          WHERE u.id = $1`,
        [user.id],
      );

    const initial = await readState();

    // Force revocation to fail for this user only, so the failure is
    // deterministic and cannot affect other tests sharing the database.
    try {
      await app.pool.query(`
        CREATE OR REPLACE FUNCTION fail_email_change_revocation() RETURNS trigger AS $$
        BEGIN
          RAISE EXCEPTION 'forced refresh-token revocation failure';
        END;
        $$ LANGUAGE plpgsql;
      `);
      await app.pool.query(`
        CREATE TRIGGER fail_email_change_revocation
        BEFORE UPDATE ON refresh_tokens
        FOR EACH ROW WHEN (OLD.user_id = '${user.id}'::uuid)
        EXECUTE FUNCTION fail_email_change_revocation();
      `);

      const verify = await app.request
        .post('/api/auth/me/email-change/verify')
        .set(bearer)
        .send({ code });
      expectError(verify, 500, 'INTERNAL_ERROR');

      const after = await readState();
      expect(after.rows[0]?.email).toBe(user.email);
      expect(after.rows[0]?.email_verified_at).toBe(initial.rows[0]?.email_verified_at);
      expect(after.rows[0]?.session_version).toBe(initial.rows[0]?.session_version);
      expect(after.rows[0]?.consumed_at).toBeNull();
    } finally {
      await app.pool.query('DROP TRIGGER IF EXISTS fail_email_change_revocation ON refresh_tokens');
      await app.pool.query('DROP FUNCTION IF EXISTS fail_email_change_revocation()');
    }

    // The request was not consumed by the failed attempt, so a retry works.
    await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code })
      .expect(204);
  });

  it('normalizes the requested email before persisting and mailing the code', async () => {
    const user = await auth.createUser({ email: 'normalize@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: '  Mixed.Case@Example.COM ' })
      .expect(202);

    const me = await app.request.get('/api/auth/me').set(bearer).expect(200);
    expect((me.body.data as MeBody).pendingEmail).toBe('mixed.case@example.com');
    expect(auth.emails.emailChangeCodeFor('mixed.case@example.com')).toMatch(/^\d{6}$/);
  });

  it('rejects a current or already registered email with a canonical conflict', async () => {
    const user = await auth.createUser({ email: 'conflict-own@example.com' });
    await auth.createUser({ email: 'conflict-taken@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    const same = await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: user.email });
    expectError(same, 409, 'CONFLICT');

    const taken = await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'CONFLICT-TAKEN@EXAMPLE.COM' });
    expectError(taken, 409, 'CONFLICT');
  });

  it('validates both request bodies and enforces the resend cooldown', async () => {
    const user = await auth.createUser({ email: 'cooldown@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    const malformedEmail = await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'not-an-email' });
    expectError(malformedEmail, 400, 'VALIDATION_ERROR');

    const malformedCode = await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code: '12ab' });
    expectError(malformedCode, 400, 'VALIDATION_ERROR');

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'cooldown-new@example.com' })
      .expect(202);

    const tooSoon = await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'cooldown-other@example.com' });
    expectError(tooSoon, 429, 'RATE_LIMITED');
    expect(Number(tooSoon.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('rejects expired codes and leaves the old email unchanged', async () => {
    const user = await auth.createUser({ email: 'expired-change@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'expired-new@example.com' })
      .expect(202);

    await app.pool.query(
      "UPDATE email_change_requests SET expires_at = now() - interval '1 second' WHERE user_id = $1",
      [user.id],
    );

    const expired = await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code: await auth.waitForEmailChangeCode('expired-new@example.com') });
    expectError(expired, 400, 'OTP_EXPIRED');

    const me = await app.request.get('/api/auth/me').set(bearer).expect(200);
    expect((me.body.data as MeBody).email).toBe(user.email);
  });

  it('does not expose an expired unconsumed request as pendingEmail', async () => {
    const user = await auth.createUser({ email: 'expired-pending@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: 'expired-pending-new@example.com' })
      .expect(202);
    const code = await auth.waitForEmailChangeCode('expired-pending-new@example.com');

    await app.pool.query(
      "UPDATE email_change_requests SET expires_at = now() - interval '1 second' WHERE user_id = $1",
      [user.id],
    );
    const state = await app.pool.query<{ consumed_at: Date | null }>(
      'SELECT consumed_at FROM email_change_requests WHERE user_id = $1',
      [user.id],
    );
    expect(state.rows[0]?.consumed_at).toBeNull();

    const me = await app.request.get('/api/auth/me').set(bearer).expect(200);
    expect((me.body.data as MeBody).email).toBe(user.email);
    expect((me.body.data as MeBody).pendingEmail).toBeNull();

    const expired = await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code });
    expectError(expired, 400, 'OTP_EXPIRED');
  });

  it('releases an abandoned expired email reservation for another user', async () => {
    const first = await auth.createUser({ email: 'reservation-first@example.com' });
    const other = await auth.createUser({ email: 'reservation-other@example.com' });
    const firstBearer = auth.bearerHeader((await auth.mintTokens(first)).accessToken);
    const otherBearer = auth.bearerHeader((await auth.mintTokens(other)).accessToken);
    const target = 'reservation-target@example.com';

    await app.request
      .post('/api/auth/me/email-change')
      .set(firstBearer)
      .send({ email: target })
      .expect(202);
    await auth.waitForEmailChangeCode(target);

    await app.pool.query(
      "UPDATE email_change_requests SET expires_at = now() - interval '1 second' WHERE user_id = $1",
      [first.id],
    );
    const abandoned = await app.pool.query<{ consumed_at: Date | null }>(
      'SELECT consumed_at FROM email_change_requests WHERE user_id = $1',
      [first.id],
    );
    expect(abandoned.rows[0]?.consumed_at).toBeNull();

    await app.request
      .post('/api/auth/me/email-change')
      .set(otherBearer)
      .send({ email: target })
      .expect(202);
    expect(auth.emails.emailChangeCodeFor(target)).toMatch(/^\d{6}$/);

    const me = await app.request.get('/api/auth/me').set(otherBearer).expect(200);
    expect((me.body.data as MeBody).pendingEmail).toBe(target);

    const released = await app.pool.query<{ consumed_at: Date | null }>(
      'SELECT consumed_at FROM email_change_requests WHERE user_id = $1',
      [first.id],
    );
    expect(released.rows[0]?.consumed_at).not.toBeNull();
  });

  it('rejects verification when another account claimed the pending email', async () => {
    const user = await auth.createUser({ email: 'late-duplicate@example.com' });
    const tokens = await auth.mintTokens(user);
    const bearer = auth.bearerHeader(tokens.accessToken);
    const target = 'late-duplicate-new@example.com';

    await app.request
      .post('/api/auth/me/email-change')
      .set(bearer)
      .send({ email: target })
      .expect(202);
    const code = await auth.waitForEmailChangeCode(target);

    const claimant = await auth.createUser({ email: target });

    const verify = await app.request
      .post('/api/auth/me/email-change/verify')
      .set(bearer)
      .send({ code });
    expectError(verify, 409, 'CONFLICT');

    const me = await app.request.get('/api/auth/me').set(bearer).expect(200);
    expect((me.body.data as MeBody).email).toBe(user.email);

    const claimantRow = await app.pool.query<{ email: string }>(
      'SELECT email FROM users WHERE id = $1',
      [claimant.id],
    );
    expect(claimantRow.rows[0]?.email).toBe(target);
  });

  it('requires a bearer token on both endpoints', async () => {
    const request = await app.request
      .post('/api/auth/me/email-change')
      .send({ email: 'anonymous@example.com' });
    expectError(request, 401, 'UNAUTHORIZED');

    const verify = await app.request
      .post('/api/auth/me/email-change/verify')
      .send({ code: '123456' });
    expectError(verify, 401, 'UNAUTHORIZED');
  });
});
