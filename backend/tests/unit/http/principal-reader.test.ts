import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { UnauthorizedException } from '@/core/errors/http.error.js';
import { PrincipalReader } from '@/core/http/principal.reader.js';
import { AuthenticatedUser } from '@/modules/auth/logic/entities/authenticated-user.js';

const principal = new AuthenticatedUser(
  'user-1',
  'user@example.test',
  'Test User',
  new Date('2026-01-01T00:00:00Z'),
  1,
  false,
  null,
);

const request = (overrides: Record<string, unknown> = {}): Request =>
  ({
    auth: { userId: 'user-1', sessionVersion: 1, jti: 'jti-1', deviceId: 'device-1' },
    user: principal,
    isAuthenticated: () => true,
    ...overrides,
  }) as unknown as Request;

describe('PrincipalReader (M10, A12)', () => {
  it('returns the full authenticated user when claims and Passport agree', () => {
    const reader = new PrincipalReader();

    expect(reader.require(request())).toBe(principal);
  });

  it('rejects a request without verified bearer claims', () => {
    const reader = new PrincipalReader();
    const anonymous = request({ auth: undefined });

    expect(() => reader.require(anonymous)).toThrow(UnauthorizedException);
  });

  it('rejects a request whose Passport session is not authenticated', () => {
    const reader = new PrincipalReader();
    const anonymous = request({ isAuthenticated: () => false });

    expect(() => reader.require(anonymous)).toThrow(UnauthorizedException);
  });
});
