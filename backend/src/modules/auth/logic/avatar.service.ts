import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UserNotFoundException } from '@/core/errors/domain.error.js';
import type { MediaAccess } from '@/core/media/media-access.port.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { UserRepository } from '@/modules/auth/logic/ports/user.repository.js';

@injectable()
export class AvatarService {
  constructor(
    @inject(CORE_TYPES.MediaAccessProvider)
    private readonly mediaProvider: () => MediaAccess,
    @inject(AUTH_TYPES.UserRepository) private readonly users: UserRepository,
  ) {}

  async setAvatar(userId: string, mediaId: string): Promise<void> {
    const asset = await this.mediaProvider().requireReadyOwnedImage(mediaId, userId);
    const updated = await this.users.updateAvatar(userId, asset.objectKey);
    if (!updated) {
      throw new UserNotFoundException();
    }
  }

  async clearAvatar(userId: string): Promise<void> {
    await this.users.updateAvatar(userId, null);
  }

  async signAvatar(
    avatarKey: string | null,
  ): Promise<{ avatarUrl: string | null; avatarUrlExpiresAt: string | null }> {
    if (!avatarKey) {
      return { avatarUrl: null, avatarUrlExpiresAt: null };
    }
    const download = await this.mediaProvider().signDownloadByKey(avatarKey);
    return {
      avatarUrl: download.url,
      avatarUrlExpiresAt: download.expiresAt.toISOString(),
    };
  }
}
