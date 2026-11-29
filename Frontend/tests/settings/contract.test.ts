import {
  blockUserSchema,
  blockedUsersDtoSchema,
  toBlockedUsers,
} from "@/features/settings/contract/blocks";
import {
  avatarSchema,
  emailChangeSchema,
  otpSchema,
  sessionIdSchema,
  updateProfileSchema,
  userIdSchema,
} from "@/features/settings/contract/inputs";
import { meDtoSchema, toViewerSettings } from "@/features/settings/contract/me";
import {
  privacyDtoSchema,
  toPrivacySettings,
  updatePrivacySchema,
} from "@/features/settings/contract/privacy";
import { sessionsDtoSchema, toSessions } from "@/features/settings/contract/sessions";
import {
  storageDtoSchema,
  toStoragePreferences,
  updateStorageSchema,
} from "@/features/settings/contract/storage";

const id = "a3f4f3f2-9c3d-4b0f-9b0e-1e6a9f4a7d11";
const createdAt = "2026-01-01T00:00:00.000Z";

const meDto = {
  id,
  email: "user@example.com",
  displayName: "User",
  createdAt,
  sessionVersion: 1,
  mfaEnabled: false,
  mfaEnrolledAt: null,
  emailVerifiedAt: createdAt,
  username: "user_1",
  bio: null,
  phone: null,
  avatarKey: null,
  avatarUrl: null,
  avatarUrlExpiresAt: null,
  pendingEmail: null,
};

describe("settings contract", () => {
  it("maps backend me fields into domain settings", () => {
    const result = toViewerSettings(meDtoSchema.parse(meDto));
    expect(result.displayName).toBe("User");
    expect(result.pendingEmail).toBeNull();
  });

  it("rejects malformed me responses before they reach the domain", () => {
    expect(() => meDtoSchema.parse({ ...meDto, id: "not-a-uuid" })).toThrow();
  });

  it("requires at least one field in partial privacy and storage updates", () => {
    expect(updatePrivacySchema.safeParse({}).success).toBe(false);
    expect(updateStorageSchema.safeParse({}).success).toBe(false);
    expect(updatePrivacySchema.parse({ readReceiptsEnabled: false })).toEqual({
      readReceiptsEnabled: false,
    });
    expect(updateStorageSchema.parse({ autoDownloadSizeLimit: 120 })).toEqual({
      autoDownloadSizeLimit: 120,
    });
  });

  it("maps blocked users, sessions and storage into domain objects", () => {
    const blocked = toBlockedUsers(
      blockedUsersDtoSchema.parse([
        { id, username: "other_1", displayName: "Other", avatarKey: null, blockedAt: createdAt },
      ]),
    );
    const sessions = toSessions(
      sessionsDtoSchema.parse([
        {
          id,
          deviceName: null,
          deviceType: null,
          clientIp: null,
          userAgent: null,
          createdAt,
          lastUsedAt: null,
          expiresAt: "2026-01-08T00:00:00.000Z",
          current: true,
        },
      ]),
    );
    const storage = toStoragePreferences(
      storageDtoSchema.parse({ autoDownloadSizeLimit: 50, maxLimitFileSize: 50 }),
    );

    expect(blocked[0].blockedAt).toBe(createdAt);
    expect(sessions[0].current).toBe(true);
    expect(storage).toEqual({ autoDownloadSizeLimit: 50, maxLimitFileSize: 50 });
    expect(
      toPrivacySettings(
        privacyDtoSchema.parse({
          profilePhotoVisibility: "everyone",
          lastSeenVisibility: "everyone",
          storiesVisibility: "nobody",
          readReceiptsEnabled: true,
        }),
      ).storiesVisibility,
    ).toBe("nobody");
  });

  it("validates and normalizes action inputs", () => {
    expect(updateProfileSchema.safeParse({ displayName: "" }).success).toBe(false);
    expect(updateProfileSchema.parse({ username: "User_01" }).username).toBe("user_01");
    expect(emailChangeSchema.parse({ email: " NEW@Example.com " }).email).toBe("new@example.com");
    expect(otpSchema.safeParse({ code: "12345" }).success).toBe(false);
    expect(avatarSchema.safeParse({ mediaId: "not-a-uuid" }).success).toBe(false);
    expect(userIdSchema.safeParse({ userId: id }).success).toBe(true);
    expect(sessionIdSchema.safeParse({ sessionId: id }).success).toBe(true);
    expect(blockUserSchema.safeParse({ userId: id }).success).toBe(true);
  });
});
