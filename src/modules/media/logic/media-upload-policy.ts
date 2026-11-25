import { injectable } from 'inversify';
import { InvalidMediaInputException } from '@/core/errors/domain.error.js';

/** Single source of truth for allowed media types and their object-key extensions. */
const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/octet-stream': 'bin',
};

/** Validates upload types and owns the extension used for private object keys. */
@injectable()
export class MediaUploadPolicy {
  readonly contentTypes: readonly string[];

  private constructor(private readonly extensions: ReadonlyMap<string, string>) {
    this.contentTypes = [...extensions.keys()];
  }

  /** Builds the boot-time policy, rejecting configured types without an extension. */
  static from(configuredContentTypes: string): MediaUploadPolicy {
    const extensions = new Map<string, string>();

    for (const contentType of configuredContentTypes.split(',').map((value) => value.trim())) {
      if (contentType.length === 0) {
        continue;
      }

      const extension = EXTENSIONS[contentType];
      if (extension === undefined) {
        throw new Error(`No extension mapping for allowed content type ${contentType}`);
      }
      extensions.set(contentType, extension);
    }

    return new MediaUploadPolicy(extensions);
  }

  assert(contentType: string, bytes: number): void {
    if (!this.extensions.has(contentType)) {
      throw new InvalidMediaInputException(`Unsupported media content type: ${contentType}`);
    }

    if (!Number.isSafeInteger(bytes) || bytes < 1) {
      throw new InvalidMediaInputException('Media size must be a positive integer');
    }
  }

  extensionFor(contentType: string): string {
    const extension = this.extensions.get(contentType);

    if (extension === undefined) {
      throw new InvalidMediaInputException(`Unsupported media content type: ${contentType}`);
    }

    return extension;
  }
}
