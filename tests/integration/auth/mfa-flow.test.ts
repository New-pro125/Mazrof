import { TOTP } from 'otpauth';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { expectError, expectSuccess } from '../../helpers/assertions.js';
import { TestApp } from '../../helpers/test-app.js';

process.env.MFA_ENABLED = 'true';

interface VerificationBody {
  tokens: { accessToken: string; refreshToken: string };
}

describe('Auth: MFA challenge flow (A2, A3)', () => {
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
  });

  async function setupMfaUser(email: string) {
    const user = await auth.createUser({ email });
    const secret = await auth.enableMfa(user);
    const challenge = await auth.issueChallenge(user.id);
    const code = new TOTP({
      secret,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
    }).generate();

    return { user, challenge, code };
  }

  it('issues tokens for a correct code and rejects a replayed challenge', async () => {
    const { challenge, code } = await setupMfaUser('mfa-success@example.com');

    const first = await app.request
      .post('/api/auth/mfa/verify')
      .send({ challengeToken: challenge.challengeToken, code });

    const data = expectSuccess<VerificationBody>(first, 200);
    expect(data.tokens.accessToken).toBeTypeOf('string');

    const replay = await app.request
      .post('/api/auth/mfa/verify')
      .send({ challengeToken: challenge.challengeToken, code });

    expectError(replay, 401, 'MFA_CHALLENGE_EXPIRED');
  });

  it('rejects a missing challenge token with a validation error', async () => {
    const response = await app.request.post('/api/auth/mfa/verify').send({ code: '123456' });

    expectError(response, 400, 'VALIDATION_ERROR');
  });

  it('rejects an expired challenge', async () => {
    const { user, challenge, code } = await setupMfaUser('mfa-expired@example.com');

    await app.pool.query(
      "UPDATE mfa_challenges SET expires_at = now() - interval '1 second' WHERE user_id = $1",
      [user.id],
    );

    const response = await app.request
      .post('/api/auth/mfa/verify')
      .send({ challengeToken: challenge.challengeToken, code });

    expectError(response, 401, 'MFA_CHALLENGE_EXPIRED');
  });

  it('locks a challenge after too many invalid codes before accepting a correct code', async () => {
    const { challenge, code } = await setupMfaUser('mfa-locked@example.com');

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await app.request
        .post('/api/auth/mfa/verify')
        .send({ challengeToken: challenge.challengeToken, code: 'ZZZZZZ' });

      expectError(response, 401, 'MFA_INVALID_CODE');
    }

    const response = await app.request
      .post('/api/auth/mfa/verify')
      .send({ challengeToken: challenge.challengeToken, code });

    expectError(response, 401, 'MFA_CHALLENGE_EXPIRED');
  });
});
