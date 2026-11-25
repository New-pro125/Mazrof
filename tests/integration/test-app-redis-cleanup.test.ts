import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TestApp } from '../helpers/test-app.js';

describe('TestApp Redis cleanup', () => {
  let app: TestApp;

  beforeAll(async () => {
    app = await TestApp.create();
  });

  afterAll(async () => {
    await app.close();
  });

  it('preserves BullMQ keys while clearing app Redis state', async () => {
    await app.redis.set('bull:test-isolation:marker', 'scheduler');
    await app.redis.set('test-isolation:state', 'stale');

    await app.clearDatabase();

    expect(await app.redis.get('bull:test-isolation:marker')).toBe('scheduler');
    expect(await app.redis.get('test-isolation:state')).toBeNull();
  });
});
