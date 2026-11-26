import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface InventoryItem {
  readonly id: string;
  readonly status: string;
  readonly evidence: readonly string[];
}

describe('ruling dispositions', () => {
  const ids = [
    'R1',
    'R2',
    'R3',
    'R4',
    'R5',
    'R6',
    'R7',
    'R8',
    'R9',
    'R10',
    'R11',
    'R12',
    'R13',
    'R14',
    'R15',
    'R16',
    'R17',
    'R18',
    'R19',
  ];

  it('records one kept decision for every accepted ruling', () => {
    const items = JSON.parse(
      readFileSync('docs/superpowers/reviews/deferred-items.json', 'utf8'),
    ) as InventoryItem[];
    const record = readFileSync('docs/superpowers/reviews/ruling-dispositions.md', 'utf8');
    const rulings = items.filter((item) => item.id.startsWith('R'));

    expect(rulings.map((item) => item.id).sort()).toEqual([...ids].sort());

    for (const id of ids) {
      const item = rulings.find((candidate) => candidate.id === id);
      expect(record, `${id} has no decision record`).toContain(`### ${id}`);
      expect(item?.status).toBe('kept');
      expect(item?.evidence).toContain('docs/superpowers/reviews/ruling-dispositions.md');
    }
  });
});
