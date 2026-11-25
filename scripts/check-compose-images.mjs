import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const root = resolve(argument('--root') ?? process.cwd());
const composePath = join(root, 'docker-compose.yml');
const problems = [];
let lines = [];

try {
  lines = readFileSync(composePath, 'utf8').split(/\r?\n/);
} catch (error) {
  problems.push(
    `cannot read ${composePath}: ${error instanceof Error ? error.message : String(error)}`,
  );
}

for (const [index, line] of lines.entries()) {
  const match = /^\s*image:\s*(\S+)\s*$/.exec(line);
  const image = match?.[1];

  if (image?.endsWith(':latest')) {
    problems.push(`line ${index + 1}: floating image ${image}`);
  }
}

if (problems.length > 0) {
  for (const problem of problems) {
    console.error(`compose image check failed: ${problem}`);
  }
  process.exitCode = 1;
}
