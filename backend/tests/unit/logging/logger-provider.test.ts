import { Writable } from 'node:stream';
import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';
import { AppConfig } from '@/core/config/app.config.js';
import { EnvironmentReader } from '@/core/config/environment.reader.js';
import { LoggerProvider } from '@/core/logging/logger.provider.js';
import { testEnvironmentSource } from '../../helpers/config-source.js';

const createConfig = (overrides: Readonly<Record<string, string>>) =>
  AppConfig.from(new EnvironmentReader(testEnvironmentSource({ LOG_LEVEL: 'info', ...overrides })));

const createCaptureStream = () => {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });

  return { lines, stream };
};

describe('LoggerProvider', () => {
  it('formats human-readable logs when LOG_PRETTY is enabled', () => {
    const { lines, stream } = createCaptureStream();
    const { logger } = new LoggerProvider(createConfig({ LOG_PRETTY: 'true' }), stream);

    logger.info({ port: 4000 }, 'API listening');

    expect(lines).toHaveLength(1);
    const output = stripVTControlCharacters(lines[0] ?? '');
    expect(output).toContain('API listening');
    expect(output).toContain('port: 4000');
    expect(() => JSON.parse(output)).toThrow();
  });

  it('writes JSON logs when LOG_PRETTY is disabled', () => {
    const { lines, stream } = createCaptureStream();
    const { logger } = new LoggerProvider(createConfig({ LOG_PRETTY: 'false' }), stream);

    logger.info({ port: 4000 }, 'API listening');

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0] ?? '') as { msg: string; port: number };
    expect(parsed.msg).toBe('API listening');
    expect(parsed.port).toBe(4000);
  });
});
