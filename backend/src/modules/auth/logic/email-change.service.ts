import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import {
  EmailAlreadyRegisteredException,
  OtpExpiredException,
  OtpInvalidException,
  ResendCooldownException,
  UserNotFoundException,
} from '@/core/errors/domain.error.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { TokenGenerator } from '@/modules/auth/data/token.generator.js';
import type { EmailSender } from '@/modules/auth/logic/ports/email.sender.js';
import type { EmailChangeRepository } from '@/modules/auth/logic/ports/email-change.repository.js';
import type { PasswordHasher } from '@/modules/auth/logic/ports/password.hasher.js';
import type { RefreshTokenRepository } from '@/modules/auth/logic/ports/refresh-token.repository.js';
import type { UserRepository } from '@/modules/auth/logic/ports/user.repository.js';

@injectable()
export class EmailChangeService {
  constructor(
    @inject(AUTH_TYPES.EmailChangeRepository) private readonly changes: EmailChangeRepository,
    @inject(AUTH_TYPES.UserRepository) private readonly users: UserRepository,
    @inject(AUTH_TYPES.PasswordHasher) private readonly hasher: PasswordHasher,
    @inject(AUTH_TYPES.TokenGenerator) private readonly tokens: TokenGenerator,
    @inject(AUTH_TYPES.RefreshTokenRepository)
    private readonly refreshTokens: RefreshTokenRepository,
    @inject(AUTH_TYPES.EmailSender) private readonly email: EmailSender,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  async request(userId: string, email: string, ip: string | null): Promise<void> {
    // The HTTP schema already normalizes; repeat it here so service callers
    // cannot bypass the case-sensitive active-email index.
    const normalizedEmail = email.trim().toLowerCase();
    const current = await this.users.findById(userId);
    if (!current) {
      throw new UserNotFoundException();
    }
    if (current.email.toLowerCase() === normalizedEmail) {
      throw new EmailAlreadyRegisteredException('New email must differ from the current email');
    }
    const owner = await this.users.findByEmail(normalizedEmail);
    if (owner && owner.id !== userId) {
      throw new EmailAlreadyRegisteredException('Email is already in use');
    }

    const lastCreatedAt = await this.changes.lastCreatedAt(userId);
    if (
      lastCreatedAt &&
      Date.now() - lastCreatedAt.getTime() < this.config.verification.resendCooldownSeconds * 1000
    ) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(
          (this.config.verification.resendCooldownSeconds * 1000 -
            (Date.now() - lastCreatedAt.getTime())) /
            1000,
        ),
      );
      throw new ResendCooldownException(retryAfterSeconds);
    }

    const code = this.tokens.generateOtp();
    const codeHash = await this.hasher.hash(code);
    const expiresAt = await this.changes.issue({
      userId,
      email: normalizedEmail,
      codeHash,
      ttlSeconds: this.config.verification.ttlSeconds,
      requestedIp: ip,
    });
    await this.email.sendEmailChangeCode(normalizedEmail, code, expiresAt);
  }

  async verify(userId: string, code: string): Promise<void> {
    const record = await this.changes.findActive(userId);
    if (!record || record.expiresAt.getTime() < Date.now()) {
      throw new OtpExpiredException('Email-change code has expired');
    }
    if (record.attempts >= this.config.verification.maxAttempts) {
      throw new OtpInvalidException('Too many invalid verification code attempts');
    }
    if (!(await this.hasher.verify(record.codeHash, code))) {
      const recorded = await this.changes.incrementAttempts(
        record.id,
        this.config.verification.maxAttempts,
      );
      if (!recorded) {
        throw new OtpInvalidException('Too many invalid verification code attempts');
      }
      throw new OtpInvalidException('Invalid verification code');
    }

    const current = await this.users.findById(userId);
    if (!current) {
      throw new UserNotFoundException();
    }
    // The address was free when the code was issued; another account may have
    // claimed it since then. Re-check before commit so the canonical domain
    // error is returned instead of a raw users.email unique violation.
    const owner = await this.users.findByEmail(record.email);
    if (owner && owner.id !== userId) {
      throw new EmailAlreadyRegisteredException('Email is already in use');
    }

    const committed = await this.changes.commit(record.id, {
      email: record.email,
      verifiedAt: new Date(),
      sessionVersion: current.sessionVersion + 1,
    });
    if (!committed) {
      throw new OtpExpiredException('Email-change request has already been used');
    }
    // TokenService.refresh() does not compare sessionVersion, so the stored
    // version bump alone would still allow the old refresh token to mint a pair.
    await this.refreshTokens.revokeAllForUser(userId, 'email_change', new Date());
  }
}
