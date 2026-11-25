import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('test shutdown wiring', () => {
  it('uses the opt-in scheduler cleanup before application disposal', () => {
    const helper = readFileSync('tests/helpers/test-app.ts', 'utf8');
    const module = readFileSync('src/modules/messages/messages.module.ts', 'utf8');

    expect(helper).toContain('prepareForTestShutdown()');
    expect(helper.indexOf('prepareForTestShutdown()')).toBeLessThan(
      helper.indexOf('this.application.stop()'),
    );
    expect(module).toContain('prepareForTestShutdown()');
    expect(module).toContain('closeForTests()');
  });
});
