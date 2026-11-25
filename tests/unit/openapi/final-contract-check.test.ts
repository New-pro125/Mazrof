import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Application } from '@/app/application.js';
import { AppContainer } from '@/core/container/app.container.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { ErrorCode } from '@/core/errors/error-code.js';
import { ApiDocumentBuilder } from '@/core/http/openapi/api-document.builder.js';
import type { OpenApiRegistry } from '@/core/http/openapi/openapi.registry.js';

interface GeneratedDocument {
  readonly paths: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
}

function operationIds(document: GeneratedDocument): string[] {
  return Object.values(document.paths).flatMap((pathItem) =>
    Object.values(pathItem).flatMap((operation) => {
      if (typeof operation !== 'object' || operation === null) {
        return [];
      }

      const id = (operation as { operationId?: unknown }).operationId;
      return typeof id === 'string' ? [id] : [];
    }),
  );
}

function finalDocument(): string {
  vi.stubEnv('GITHUB_CLIENT_ID', 'test-client-id');
  vi.stubEnv('GITHUB_CLIENT_SECRET', 'test-client-secret');
  vi.stubEnv('GITHUB_CALLBACK_URL', 'https://example.test/api/auth/oauth/github/callback');

  try {
    const container = new AppContainer();
    new Application(container);
    const registry = container.get<OpenApiRegistry>(CORE_TYPES.OpenApiRegistry);
    const document = new ApiDocumentBuilder(registry).document() as unknown as GeneratedDocument;

    return JSON.stringify(document);
  } finally {
    vi.unstubAllEnvs();
  }
}

describe('final OpenAPI contract', () => {
  it('contains every documented operation exactly once', () => {
    const document = JSON.parse(finalDocument()) as GeneratedDocument;
    const ids = operationIds(document);

    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('notifications.createTarget');
    expect(ids).toContain('auth.oauth.github.callback');
  });

  it('documents every public error code', () => {
    const serialized = finalDocument();

    for (const code of Object.values(ErrorCode)) {
      expect(serialized, `${code} is missing from the generated document`).toContain(`"${code}"`);
    }
  });
});

describe('quality refactor coverage', () => {
  it('references every finding ID in the implementation plan', () => {
    const spec = readFileSync(
      'docs/superpowers/specs/2026-11-25-codebase-quality-refactor-design.md',
      'utf8',
    );
    const plan = readFileSync(
      'docs/superpowers/plans/2026-11-25-codebase-quality-refactor.md',
      'utf8',
    );
    const ids = [...spec.matchAll(/\b([NAMR]\d{1,2})\b/g)].map((match) => match[1] as string);
    const unique = [...new Set(ids)];

    expect(unique.length).toBe(46);
    for (const id of unique) {
      expect(plan, `${id} has no plan task`).toContain(id);
    }
  });
});
