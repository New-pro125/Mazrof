export type ViewerSettings = {
  id: string;
  email: string;
  displayName: string;
  username: string | null;
  bio: string | null;
  phone: string | null;
  avatarKey: string | null;
  avatarUrl: string | null;
  avatarUrlExpiresAt: string | null;
  pendingEmail: string | null;
  emailVerifiedAt: string | null;
};

export type PrivacySettings = {
  profilePhotoVisibility: "everyone" | "nobody";
  lastSeenVisibility: "everyone" | "nobody";
  storiesVisibility: "everyone" | "nobody";
  readReceiptsEnabled: boolean;
};

export type BlockedUser = {
  id: string;
  username: string | null;
  displayName: string;
  avatarKey: string | null;
  blockedAt: string;
};

export type SessionItem = {
  id: string;
  deviceName: string | null;
  deviceType: string | null;
  clientIp: string | null;
  userAgent: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  current: boolean;
};

export type StoragePreferences = {
  autoDownloadSizeLimit: number;
  maxLimitFileSize: number;
};

export type SettingsSnapshot = {
  viewer: ViewerSettings;
  privacy: PrivacySettings;
  blockedUsers: BlockedUser[];
  sessions: SessionItem[];
  storage: StoragePreferences;
};
