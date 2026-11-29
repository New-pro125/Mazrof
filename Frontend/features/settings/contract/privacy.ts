import { z } from "zod";

import type { PrivacySettings } from "../domain/settings";

export const privacyDtoSchema = z.object({
  profilePhotoVisibility: z.enum(["everyone", "nobody"]),
  lastSeenVisibility: z.enum(["everyone", "nobody"]),
  storiesVisibility: z.enum(["everyone", "nobody"]),
  readReceiptsEnabled: z.boolean(),
});

export const updatePrivacySchema = privacyDtoSchema
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "At least one privacy setting must be provided",
  });

export function toPrivacySettings(dto: z.infer<typeof privacyDtoSchema>): PrivacySettings {
  return {
    profilePhotoVisibility: dto.profilePhotoVisibility,
    lastSeenVisibility: dto.lastSeenVisibility,
    storiesVisibility: dto.storiesVisibility,
    readReceiptsEnabled: dto.readReceiptsEnabled,
  };
}
