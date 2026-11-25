import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const EXPECTED_IDS = [
  'C1',
  'C2',
  'C3',
  'C4',
  'C5',
  'C6',
  'T1',
  'T2',
  'T3',
  'T4',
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
const STATUSES = new Set(['fixed', 'kept', 'deferred']);
const PLACEHOLDER = /TBD|TODO|FIXME|\?\?\?|pending|unknown/i;

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

function validateMetadata(item, id, problems) {
  if (!STATUSES.has(item.status)) {
    problems.push(`${id} has unsupported status ${String(item.status)}`);
  }

  if (typeof item.rationale !== 'string' || item.rationale.trim().length === 0) {
    problems.push(`${id} has no rationale`);
  } else if (PLACEHOLDER.test(item.rationale)) {
    problems.push(`placeholder rationale for ${id}`);
  }

  if (typeof item.task !== 'string' || !/^Task \d+$/.test(item.task)) {
    problems.push(`${id} has no valid task owner`);
  }
}

function validateEvidence(item, id, root, problems) {
  if (!Array.isArray(item.evidence) || item.evidence.length === 0) {
    problems.push(`${id} has no evidence`);
    return;
  }

  for (const evidence of item.evidence) {
    if (typeof evidence !== 'string' || !existsSync(join(root, evidence))) {
      problems.push(`${id} references missing evidence ${String(evidence)}`);
    }
  }

  if (
    item.status === 'fixed' &&
    !item.evidence.some((evidence) => typeof evidence === 'string' && evidence.startsWith('tests/'))
  ) {
    problems.push(`${id} is fixed without a test artifact`);
  }
}

const root = resolve(argument('--root') ?? process.cwd());
const inventoryPath = join(root, 'docs/superpowers/reviews/deferred-items.json');
const problems = [];
let items = [];

try {
  items = JSON.parse(readFileSync(inventoryPath, 'utf8'));
  if (!Array.isArray(items)) {
    problems.push('inventory must be a JSON array');
    items = [];
  }
} catch (error) {
  problems.push(
    `cannot read ${inventoryPath}: ${error instanceof Error ? error.message : String(error)}`,
  );
}

if (items.length > 0) {
  const ids = [];

  items.forEach((item, index) => {
    const id = typeof item === 'object' && item !== null && item.id;
    ids.push(id);

    if (typeof id !== 'string') {
      problems.push(`record ${index} has no string id`);
      return;
    }

    validateMetadata(item, id, problems);
    validateEvidence(item, id, root, problems);
  });

  for (const id of EXPECTED_IDS) {
    if (!ids.includes(id)) {
      problems.push(`missing deferred item ${id}`);
    }
  }

  for (const id of new Set(ids)) {
    if (ids.filter((candidate) => candidate === id).length > 1) {
      problems.push(`duplicate deferred item ${id}`);
    }
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`deferred-items check failed: ${problem}`);
  }
  process.exitCode = 1;
} else {
  const prompt = {
    role: 'fresh-reviewer',
    objective:
      'Challenge every non-kept deferred item against the spec, tests, and current source before merge.',
    items: items
      .filter((item) => item.status !== 'kept')
      .map((item) => ({
        id: item.id,
        summary: item.summary,
        status: item.status,
        rationale: item.rationale,
        evidence: item.evidence,
        task: item.task,
      })),
  };
  process.stdout.write(`${JSON.stringify(prompt, null, 2)}\n`);
}
