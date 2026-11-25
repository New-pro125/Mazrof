import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';

/** Derives private object keys only from server-owned identifiers and an allowed type. */
@injectable()
export class MediaObjectKeyFactory {
  constructor(@inject(CORE_TYPES.Config) private readonly config: AppConfig) {}

  build(ownerUserId: string, mediaId: string, contentType: string): string {
    const extension = this.config.mediaUploadPolicy.extensionFor(contentType);

    return `media/${ownerUserId}/${mediaId}.${extension}`;
  }
}
