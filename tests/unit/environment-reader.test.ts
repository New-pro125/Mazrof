import { describe, expect, it } from 'vitest';
import { EnvironmentReader } from '@/core/config/environment.reader.js';

describe('EnvironmentReader', () => {
  it('reads from an injected source instead of process.env', () => {
    const reader = new EnvironmentReader({ APP_ORIGIN: 'https://app.test', EMPTY: '' });

    expect(reader.readOptional('APP_ORIGIN')).toBe('https://app.test');
    expect(reader.readOptional('EMPTY')).toBeUndefined();
    expect(reader.readString('MISSING', 'fallback')).toBe('fallback');
    expect(() => reader.readRequired('MISSING')).toThrow(
      'Missing required environment variable: MISSING',
    );
  });

  it('uses one CSV parser with trimming and de-duplication', () => {
    const reader = new EnvironmentReader({
      APP_ORIGINS: 'https://a.test, https://b.test, https://a.test, ',
    });

    expect(reader.readCsv('APP_ORIGINS')).toEqual(['https://a.test', 'https://b.test']);
    expect(reader.readCsv('MISSING')).toEqual([]);
  });

  it('rejects fractional integers and non-positive positive integers', () => {
    const reader = new EnvironmentReader({
      FRACTION: '3.5',
      WHOLE: '4',
      ZERO: '0',
      NEGATIVE: '-1',
    });

    expect(() => reader.readInteger('FRACTION')).toThrow(/must be an integer/);
    expect(reader.readInteger('WHOLE')).toBe(4);
    expect(reader.readInteger('MISSING', 5)).toBe(5);
    expect(() => reader.readInteger('MISSING')).toThrow(/MISSING is required/);
    expect(() => reader.readPositiveInteger('ZERO')).toThrow(/must be a positive integer/);
    expect(() => reader.readPositiveInteger('NEGATIVE')).toThrow(/must be a positive integer/);
    expect(reader.readPositiveInteger('WHOLE')).toBe(4);
    expect(reader.readPositiveInteger('MISSING', 7)).toBe(7);
  });

  it('keeps boolean and enum validation behavior', () => {
    const reader = new EnvironmentReader({ FLAG: 'true', MODE: 'other' });

    expect(reader.readBoolean('FLAG', false)).toBe(true);
    expect(reader.readBoolean('MISSING', false)).toBe(false);
    expect(() => reader.readBoolean('MODE', false)).toThrow(/must be "true" or "false"/);
    expect(reader.readEnum('MISSING', ['a', 'b'] as const, 'a')).toBe('a');
    expect(() => reader.readEnum('MODE', ['a', 'b'] as const, 'a')).toThrow(/must be one of: a, b/);
  });
});
