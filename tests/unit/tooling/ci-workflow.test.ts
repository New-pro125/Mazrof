import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = () => readFileSync('.github/workflows/verify.yml', 'utf8');

describe('verify workflow', () => {
  it('runs the full verification matrix on pull requests and main pushes', () => {
    const yaml = workflow();
    const required = [
      'pull_request:',
      'branches: [ main ]',
      'permissions:',
      'contents: read',
      'node-version: 24',
      'npm ci',
      'cp .env.example .env',
      'docker compose up -d --wait postgres redis minio',
      'docker compose up -d storage-init',
      'npm run db:migrate',
      'npm run verify',
      'npm run db:check',
      'npm audit --omit=dev',
    ];

    for (const token of required) {
      expect(yaml, `${token} is missing from the workflow`).toContain(token);
    }
  });

  it('overrides the example notification key placeholder with a valid test key', () => {
    const yaml = workflow();
    const example = readFileSync('.env.example', 'utf8');
    const placeholder = /NOTIFICATION_TARGET_ENCRYPTION_KEY=(\S+)/.exec(example)?.[1] ?? '';
    const override = /NOTIFICATION_TARGET_ENCRYPTION_KEY=([A-Za-z0-9_-]+)/.exec(yaml)?.[1] ?? '';

    expect(Buffer.from(placeholder, 'base64url')).not.toHaveLength(32);
    expect(override).not.toBe('');
    expect(override).not.toBe(placeholder);
    expect(Buffer.from(override, 'base64url')).toHaveLength(32);
  });

  it('does not auto-merge, deploy, publish, or depend on secrets', () => {
    const yaml = workflow();

    expect(yaml).not.toContain('auto-merge');
    expect(yaml).not.toContain('deploy');
    expect(yaml).not.toContain('upload-artifact');
    expect(yaml).not.toContain('secrets.');
  });
});
