import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { injectable } from 'inversify';
import { DomainException } from '@/core/errors/domain.error.js';
import { ErrorCode } from '@/core/errors/error-code.js';

export interface SealedHandle {
  ciphertext: string;
  iv: string;
  authTag: string;
  hash: string;
  hint: string;
}

class NotificationTargetDecryptionException extends DomainException {
  readonly code = ErrorCode.INTERNAL_ERROR;

  constructor(cause: unknown) {
    super('Notification target handle could not be decrypted', { cause });
  }
}

@injectable()
export class NotificationTargetCipher {
  constructor(private readonly key: Buffer) {}

  encrypt(handle: string, identity: string = handle): SealedHandle {
    const iv = this.newIv();
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(handle, 'utf8'), cipher.final()]);

    return {
      ciphertext: ciphertext.toString('base64url'),
      iv: iv.toString('base64url'),
      authTag: cipher.getAuthTag().toString('base64url'),
      hash: createHash('sha256').update(identity).digest('hex'),
      hint: identity.slice(-4),
    };
  }

  decrypt(input: SealedHandle): string {
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key,
        Buffer.from(input.iv, 'base64url'),
      );
      decipher.setAuthTag(Buffer.from(input.authTag, 'base64url'));

      return Buffer.concat([
        decipher.update(Buffer.from(input.ciphertext, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch (error) {
      throw new NotificationTargetDecryptionException(error);
    }
  }

  private newIv(): Buffer {
    return randomBytes(12);
  }
}
