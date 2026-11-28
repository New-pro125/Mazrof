import { injectable } from 'inversify';
import type { SelfDestructPreset } from '@/modules/messages/logic/entities/self-destruct-preset.js';

/** Maps API presets to server-computed deadlines. */
@injectable()
export class SelfDestructTimer {
  readonly seconds: Readonly<Record<SelfDestructPreset, number>> = {
    '24h': 86_400,
    '7d': 604_800,
    '90d': 7_776_000,
  };

  expiryFor(preset: SelfDestructPreset | null, now: Date = new Date()): Date | null {
    return preset === null ? null : new Date(now.getTime() + this.seconds[preset] * 1000);
  }
}
