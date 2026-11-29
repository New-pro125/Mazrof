export interface StoragePreferencesRecord {
  readonly autoDownloadSizeLimit: number;
  readonly maxLimitFileSize: number;
}

export interface UpdateStoragePreferencesInput {
  readonly autoDownloadSizeLimit?: number | undefined;
  readonly maxLimitFileSize?: number | undefined;
}

export interface StoragePreferenceRepository {
  find(userId: string): Promise<StoragePreferencesRecord | null>;
  upsert(userId: string, input: UpdateStoragePreferencesInput): Promise<StoragePreferencesRecord>;
}
