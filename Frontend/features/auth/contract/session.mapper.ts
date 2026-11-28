import type { SessionUser as SharedSessionUser } from "@/shared/lib/session";

import type { AuthenticatedUserDto } from "./session.dto";

export type SessionUser = SharedSessionUser;

export function toDomainUser(dto: AuthenticatedUserDto): SessionUser {
  return {
    id: dto.id,
    email: dto.email,
    displayName: dto.displayName,
    emailVerifiedAt: dto.emailVerifiedAt,
    username: dto.username,
    bio: dto.bio,
    phone: dto.phone,
    avatarKey: dto.avatarKey,
  };
}

export function toDomainUserFromShared(user: SharedSessionUser): SessionUser {
  return { ...user };
}
