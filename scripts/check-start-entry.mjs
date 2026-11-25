import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const root = resolve(argument('--root') ?? process.cwd());
const manifestPath = join(root, 'package.json');
const problems = [];
let start;

try {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  start = manifest.scripts?.start;
} catch (error) {
  problems.push(
    `cannot read ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`,
  );
}

if (typeof start !== 'string') {
  problems.push('package.json has no scripts.start');
} else {
  const match = /^node\s+(\S+)\s*$/.exec(start.trim());

  if (!match) {
    problems.push(`scripts.start must be "node <entry>", received ${start}`);
  } else {
    const entry = match[1];

    if (isAbsolute(entry) || entry.startsWith('..')) {
      problems.push(`start entry ${entry} must stay inside the repository`);
    } else if (!existsSync(join(root, entry))) {
      problems.push(`${entry} does not exist after build`);
    }
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`start entry check failed: ${problem}`);
  }
  process.exitCode = 1;
}
