import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { emailChangeRequests, userStoragePreferences } from '@/core/database/schema/index.js';
import { AuthFixture } from '../../fixtures/auth.fixture.js';
import { TestApp } from '../../helpers/test-app.js';

describe('settings schema', () => {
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

  it('stores default storage preferences and a pending email change', async () => {
    const user = await auth.createUser({ email: 'settings-schema@example.com' });

    const [preferences] = await app.db
      .insert(userStoragePreferences)
      .values({ userId: user.id })
      .returning();
    expect(preferences?.autoDownloadSizeLimit).toBe(50);
    expect(preferences?.maxLimitFileSize).toBe(50);

    const [request] = await app.db
      .insert(emailChangeRequests)
      .values({
        userId: user.id,
        email: 'new-address@example.com',
        codeHash: 'hash',
        expiresAt: new Date(Date.now() + 60_000),
      })
      .returning();
    expect(request?.email).toBe('new-address@example.com');
    expect(request?.attempts).toBe(0);
  });
});
