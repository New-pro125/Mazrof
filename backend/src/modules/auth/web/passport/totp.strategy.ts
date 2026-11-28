import type { Request } from 'express';
import { inject, injectable } from 'inversify';
import { Strategy as PassportStrategy } from 'passport-strategy';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { MfaService } from '@/modules/auth/logic/mfa.service.js';
import { verifyMfaSchema } from '@/modules/auth/web/dto/auth.schemas.js';
import type { PassportStatic } from '@/modules/auth/web/passport/passport.provider.js';

class TotpStrategy extends PassportStrategy {
  readonly name = 'totp';

  constructor(private readonly mfa: MfaService) {
    super();
  }

  override authenticate(req: Request): void {
    void this.handle(req);
  }

  private async handle(req: Request): Promise<void> {
    try {
      const input = verifyMfaSchema.parse(req.body);
      const user = await this.mfa.verifyChallenge(input.challengeToken, input.code);

      this.success(user);
    } catch (error) {
      this.error(error instanceof Error ? error : new Error(String(error)));
    }
  }
}

@injectable()
export class TotpStrategyConfigurer {
  constructor(@inject(AUTH_TYPES.MfaService) private readonly mfa: MfaService) {}

  register(passport: PassportStatic): void {
    passport.use(new TotpStrategy(this.mfa));
  }
}
