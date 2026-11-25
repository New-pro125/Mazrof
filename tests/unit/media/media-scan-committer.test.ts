import { describe, expect, it, vi } from 'vitest';
import { MediaObjectRecord } from '@/modules/media/logic/entities/media-object-record.js';
import { MediaScanCommitter } from '@/modules/media/logic/media-scan-committer.js';

const ID = '01920000-0000-7000-8000-0000000000bb';
const OWNER = '01920000-0000-7000-8000-0000000000aa';
const KEY = `media/${OWNER}/${ID}.png`;
const at = new Date('2026-11-25T00:00:00.000Z');

function record(versionId: string | null): MediaObjectRecord {
  return new MediaObjectRecord(
    ID,
    OWNER,
    KEY,
    versionId,
    'image/png',
    5,
    null,
    'pending',
    null,
    null,
    at,
    at,
    null,
  );
}

describe('media scan commit (R5)', () => {
  it('commits a clean scan once and returns the ready record', async () => {
    const ready = new MediaObjectRecord(
      ID,
      OWNER,
      KEY,
      'version-1',
      'image/png',
      5,
      'sha',
      'ready',
      null,
      null,
      at,
      at,
      null,
    );
    const objects = {
      transitionToReady: vi.fn(async () => ready),
      transitionToQuarantined: vi.fn(),
    };
    const committer = new MediaScanCommitter(objects as never);

    const result = await committer.commit(record('version-1'), {
      verdict: 'clean',
      sha256: 'sha',
    });

    expect(objects.transitionToReady).toHaveBeenCalledWith(ID, OWNER, 'sha', 'version-1');
    expect(objects.transitionToQuarantined).not.toHaveBeenCalled();
    expect(result).toBe(ready);
  });

  it('pins the HEAD version when the pending row has no version yet', async () => {
    const objects = {
      transitionToReady: vi.fn(async () => record('version-1')),
      transitionToQuarantined: vi.fn(),
    };
    const committer = new MediaScanCommitter(objects as never);

    await committer.commit(record(null), { verdict: 'clean', sha256: null }, 'version-1');

    expect(objects.transitionToReady).toHaveBeenCalledWith(ID, OWNER, null, 'version-1');
  });

  it('commits an infected scan to quarantine with the stored version id', async () => {
    const objects = {
      transitionToReady: vi.fn(),
      transitionToQuarantined: vi.fn(async () => record('version-2')),
    };
    const committer = new MediaScanCommitter(objects as never);

    await committer.commit(record('version-2'), {
      verdict: 'infected',
      signature: 'Eicar',
    });

    expect(objects.transitionToQuarantined).toHaveBeenCalledWith(
      ID,
      OWNER,
      'Eicar',
      null,
      'version-2',
    );
    expect(objects.transitionToReady).not.toHaveBeenCalled();
  });
});
