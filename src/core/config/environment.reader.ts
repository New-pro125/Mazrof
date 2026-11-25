/** Values accepted by an `EnvironmentReader` source; `process.env` by default. */
export type EnvironmentSource = Readonly<Record<string, string | undefined>>;

/**
 * Reads and validates environment variables.
 *
 * Keeping `process.env` access in one place makes configuration parsing easy to
 * audit and keeps the rest of the application free of direct environment access.
 * Tests and value-object factories can inject a source record so assembly is
 * deterministic without mutating global state.
 */
export class EnvironmentReader {
  constructor(private readonly source: EnvironmentSource = process.env) {}

  readRequired(name: string): string {
    const value = this.readOptional(name);

    if (value === undefined) {
      throw new Error(`Missing required environment variable: ${name}`);
    }

    return value;
  }

  readOptional(name: string): string | undefined {
    const value = this.source[name];

    return value === undefined || value.length === 0 ? undefined : value;
  }

  readString(name: string, fallback: string): string {
    return this.readOptional(name) ?? fallback;
  }

  readNumber(name: string, fallback: number): number {
    const raw = this.readOptional(name);

    if (raw === undefined) {
      return fallback;
    }

    const value = Number(raw);

    if (!Number.isFinite(value)) {
      throw new Error(`Environment variable ${name} must be a number`);
    }

    return value;
  }

  /** Reads a whole number, with an explicit fallback when the variable is absent. */
  readInteger(name: string, fallback?: number): number {
    const raw = this.readOptional(name);

    if (raw === undefined) {
      if (fallback === undefined) {
        throw new Error(`${name} is required`);
      }

      return fallback;
    }

    const value = Number(raw);

    if (!Number.isInteger(value)) {
      throw new Error(`Environment variable ${name} must be an integer`);
    }

    return value;
  }

  /** Reads a whole number greater than zero. */
  readPositiveInteger(name: string, fallback?: number): number {
    const value = this.readInteger(name, fallback);

    if (value <= 0) {
      throw new Error(`Environment variable ${name} must be a positive integer`);
    }

    return value;
  }

  /** Reads a comma-separated list, trimming, dropping blanks, and de-duplicating. */
  readCsv(name: string): string[] {
    const raw = this.readOptional(name);

    if (raw === undefined) {
      return [];
    }

    const seen = new Set<string>();
    const values: string[] = [];

    for (const part of raw.split(',')) {
      const value = part.trim();

      if (value.length > 0 && !seen.has(value)) {
        seen.add(value);
        values.push(value);
      }
    }

    return values;
  }

  readBoolean(name: string, fallback: boolean): boolean {
    const raw = this.readOptional(name);

    if (raw === undefined) {
      return fallback;
    }

    if (raw === 'true') {
      return true;
    }

    if (raw === 'false') {
      return false;
    }

    throw new Error(`Environment variable ${name} must be "true" or "false"`);
  }

  readEnum<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
    const raw = this.readOptional(name);

    if (raw === undefined) {
      return fallback;
    }

    if (!allowed.includes(raw as T)) {
      throw new Error(`Environment variable ${name} must be one of: ${allowed.join(', ')}`);
    }

    return raw as T;
  }
}
