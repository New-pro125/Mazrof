import type { EnvironmentKey } from '../core/config/environment.keys.js';

/**
 * Ambient environment typing is derived from the single key catalog consumed
 * by configuration tests and documentation; do not maintain a second list here.
 */
declare global {
  namespace NodeJS {
    interface ProcessEnv extends Partial<Record<EnvironmentKey, string>> {
      NODE_ENV?: 'development' | 'test' | 'production';
      LOG_LEVEL?: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
    }
  }
}
