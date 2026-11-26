import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const INVENTORY = 'docs/superpowers/reviews/deferred-items.json';
const roots: string[] = [];

type InventoryItem = { id: string };

function rootWithInventory(records: unknown): string {
  const root = mkdtempSync(join(tmpdir(), 'deferred-items-'));
  roots.push(root);
  mkdirSync(join(root, 'docs/superpowers/reviews'), { recursive: true });
  writeFileSync(join(root, INVENTORY), JSON.stringify(records, null, 2));

  return root;
}

function runCheck(root: string) {
  return spawnSync(process.execPath, ['scripts/check-deferred-items.mjs', '--root', root], {
    encoding: 'utf8',
  });
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('deferred items checker', () => {
  it('accepts the committed inventory and prints a reviewer prompt', () => {
    const result = runCheck(process.cwd());

    expect(result.status, result.stderr).toBe(0);
    const prompt = JSON.parse(result.stdout) as { role: string; objective: string };
    expect(prompt.role).toBe('fresh-reviewer');
    expect(prompt.objective).toBeTypeOf('string');
  });

  it('rejects a missing expected ID and a placeholder rationale', () => {
    const items = JSON.parse(readFileSync(INVENTORY, 'utf8')) as InventoryItem[];
    const invalid = items
      .filter((item) => item.id !== 'C1')
      .map((item) => (item.id === 'C2' ? { ...item, rationale: 'TBD' } : item));
    const result = runCheck(rootWithInventory(invalid));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('missing deferred item C1');
    expect(result.stderr).toContain('placeholder rationale for C2');
  });
});
