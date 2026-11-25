import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const roots: string[] = [];

function rootWithCompose(image: string): string {
  const root = mkdtempSync(join(tmpdir(), 'compose-images-'));
  roots.push(root);
  writeFileSync(join(root, 'docker-compose.yml'), `services:\n  tool:\n    image: ${image}\n`);

  return root;
}

function runCheck(root: string) {
  return spawnSync(process.execPath, ['scripts/check-compose-images.mjs', '--root', root], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('compose image check', () => {
  it('rejects a floating latest tag', () => {
    const result = runCheck(rootWithCompose('adminer:latest'));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('floating image adminer:latest');
  });

  it('accepts a pinned image and the repository compose file', () => {
    const pinned = runCheck(rootWithCompose('adminer:5.4.2'));
    const repository = runCheck(process.cwd());

    expect(pinned.status, pinned.stderr).toBe(0);
    expect(repository.status, repository.stderr).toBe(0);
  });
});
