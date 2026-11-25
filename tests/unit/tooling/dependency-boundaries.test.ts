import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('dependency boundaries', () => {
  it('forbids cross-feature imports, core-to-module imports, and cycles', () => {
    const config = readFileSync('.dependency-cruiser.js', 'utf8');

    for (const token of [
      "name: 'no-cross-feature-imports'",
      '^dist/src/modules/([^/]+)/',
      "'^dist/src/modules/$1/'",
      "name: 'no-core-to-modules'",
      '^dist/src/core/http/principal\\\\.reader\\\\.js$',
      '^dist/src/core/config/app\\\\.config\\\\.js$',
      "name: 'no-circular'",
    ]) {
      expect(config, `${token} is missing from the boundary config`).toContain(token);
    }
  });

  it('runs dependency-cruiser as a verify gate before build', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
      scripts: { 'deps:check'?: string; verify?: string };
      devDependencies: Record<string, string>;
    };

    expect(pkg.scripts['deps:check']).toBe(
      'npm run build && depcruise --config .dependency-cruiser.js dist/src',
    );
    expect(pkg.devDependencies['dependency-cruiser']).toBe('18.9.0');

    const order = [
      pkg.scripts.verify?.indexOf('npm run deps:check') ?? -1,
      pkg.scripts.verify?.indexOf('npm run build') ?? -1,
    ];
    expect(order[0]).toBeGreaterThan(-1);
    expect(order[1]).toBeGreaterThan(order[0] ?? -1);
  });
});
