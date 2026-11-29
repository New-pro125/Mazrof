import { inject, injectable } from 'inversify';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type {
  StoragePreferenceRepository,
  StoragePreferencesRecord,
  UpdateStoragePreferencesInput,
} from '@/modules/auth/logic/ports/storage-preference.repository.js';

@injectable()
export class StoragePreferenceService {
  constructor(
    @inject(AUTH_TYPES.StoragePreferenceRepository)
    private readonly preferences: StoragePreferenceRepository,
  ) {}

  async get(userId: string): Promise<StoragePreferencesRecord> {
    return (
      (await this.preferences.find(userId)) ?? {
        autoDownloadSizeLimit: 50,
        maxLimitFileSize: 50,
      }
    );
  }

  update(userId: string, input: UpdateStoragePreferencesInput): Promise<StoragePreferencesRecord> {
    return this.preferences.upsert(userId, input);
  }
}
