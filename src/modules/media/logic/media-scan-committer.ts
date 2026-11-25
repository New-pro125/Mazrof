import { injectable } from 'inversify';
import type { MediaObjectRecord } from '@/modules/media/logic/entities/media-object-record.js';
import type { MediaObjectRepository } from '@/modules/media/logic/ports/media-object.repository.js';

export type ScanOutcome =
  | { verdict: 'infected'; signature: string }
  | { verdict: 'clean'; sha256: string | null };

/** Applies one scan outcome to the stored media row using its pinned version id. */
@injectable()
export class MediaScanCommitter {
  constructor(private readonly objects: MediaObjectRepository) {}

  /**
   * Applies the outcome using the version reported by storage. A pending row has
   * no version yet, so callers pass the HEAD version when one is available.
   */
  commit(
    record: MediaObjectRecord,
    outcome: ScanOutcome,
    versionId: string | null = record.versionId,
  ): Promise<MediaObjectRecord | null> {
    if (outcome.verdict === 'infected') {
      return this.objects.transitionToQuarantined(
        record.id,
        record.ownerUserId,
        outcome.signature,
        null,
        versionId,
      );
    }

    return this.objects.transitionToReady(record.id, record.ownerUserId, outcome.sha256, versionId);
  }
}
