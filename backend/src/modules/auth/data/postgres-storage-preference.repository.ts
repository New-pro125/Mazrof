import { eq } from 'drizzle-orm';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { AppDatabase } from '@/core/database/database.provider.js';
import { userStoragePreferences } from '@/core/database/schema/index.js';
import { PersistenceException } from '@/core/errors/repository.error.js';
import type {
  StoragePreferenceRepository,
  StoragePreferencesRecord,
  UpdateStoragePreferencesInput,
} from '@/modules/auth/logic/ports/storage-preference.repository.js';

@injectable()
export class PostgresStoragePreferenceRepository implements StoragePreferenceRepository {
  constructor(@inject(CORE_TYPES.Db) private readonly db: AppDatabase) {}

  async find(userId: string): Promise<StoragePreferencesRecord | null> {
    const [row] = await this.db
      .select({
        autoDownloadSizeLimit: userStoragePreferences.autoDownloadSizeLimit,
        maxLimitFileSize: userStoragePreferences.maxLimitFileSize,
      })
      .from(userStoragePreferences)
      .where(eq(userStoragePreferences.userId, userId))
      .limit(1);
    return row ?? null;
  }

  async upsert(
    userId: string,
    input: UpdateStoragePreferencesInput,
  ): Promise<StoragePreferencesRecord> {
    const [row] = await this.db
      .insert(userStoragePreferences)
      .values({ userId, ...input })
      .onConflictDoUpdate({
        target: userStoragePreferences.userId,
        set: {
          ...input,
          updatedAt: new Date(),
        },
      })
      .returning({
        autoDownloadSizeLimit: userStoragePreferences.autoDownloadSizeLimit,
        maxLimitFileSize: userStoragePreferences.maxLimitFileSize,
      });

    if (!row) {
      throw new PersistenceException('PostgreSQL did not return the storage preferences row');
    }

    return row;
  }
}
