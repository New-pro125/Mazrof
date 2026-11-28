import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { EmailVerificationService } from '@/modules/auth/logic/email-verification.service.js';
import { verifyEmailSchema } from '@/modules/auth/web/dto/auth.schemas.js';

@injectable()
export class EmailVerificationController {
  constructor(
    @inject(AUTH_TYPES.EmailVerificationService)
    private readonly verification: EmailVerificationService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  resend: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);

    const delivered = await this.verification.request(user, req.ip ?? null);

    this.response.accepted(res, null, {
      message: delivered
        ? 'A verification code has been sent to your email address.'
        : 'A verification code was created but could not be delivered. Try resending shortly.',
    });
  };

  verify: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = verifyEmailSchema.parse(req.body);

    await this.verification.verify(user.id, input.code);

    this.response.noContent(res);
  };
}
