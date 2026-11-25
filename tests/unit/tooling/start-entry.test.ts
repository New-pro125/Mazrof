import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const roots: string[] = [];

function rootWithStart(start: string, entryExists: boolean): string {
  const root = mkdtempSync(join(tmpdir(), 'start-entry-'));
  roots.push(root);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { start } }));

  if (entryExists) {
    mkdirSync(join(root, 'dist/src'), { recursive: true });
    writeFileSync(join(root, 'dist/src/index.js'), 'console.log("ok");\n');
  }

  return root;
}

function runCheck(root: string) {
  return spawnSync(process.execPath, ['scripts/check-start-entry.mjs', '--root', root], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('start entry check', () => {
  it('rejects a start target that is not emitted by the build', () => {
    const result = runCheck(rootWithStart('node dist/index.js', false));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('dist/index.js does not exist after build');
  });

  it('accepts the emitted entry and the repository start script after build', () => {
    const fixture = runCheck(rootWithStart('node dist/src/index.js', true));
    const repository = runCheck(process.cwd());

    expect(fixture.status, fixture.stderr).toBe(0);
    expect(repository.status, repository.stderr).toBe(0);
  });
});
