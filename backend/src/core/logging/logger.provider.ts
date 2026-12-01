import { type DestinationStream, type Logger, pino } from 'pino';
import pinoPretty from 'pino-pretty';
import type { AppConfig } from '@/core/config/app.config.js';

export class LoggerProvider {
  readonly logger: Logger;

  constructor(config: AppConfig, destination?: DestinationStream) {
    const options = {
      level: config.logLevel,
      base: null,
    };

    if (config.logPretty) {
      this.logger = pino(
        options,
        pinoPretty({
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
          ...(destination ? { destination } : {}),
        }),
      );
      return;
    }

    this.logger = destination ? pino(options, destination) : pino(options);
  }
}
