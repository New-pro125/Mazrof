import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { EmailChangeService } from '@/modules/auth/logic/email-change.service.js';
import {
  requestEmailChangeSchema,
  verifyEmailChangeSchema,
} from '@/modules/auth/web/dto/email-change.schemas.js';

@injectable()
export class EmailChangeController {
  constructor(
    @inject(AUTH_TYPES.EmailChangeService) private readonly service: EmailChangeService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  request: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = requestEmailChangeSchema.parse(req.body);
    await this.service.request(user.id, input.email, req.ip ?? null);
    this.response.accepted(res, null, {
      message: 'Verification code sent to the new email address',
    });
  };

  verify: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = verifyEmailChangeSchema.parse(req.body);
    await this.service.verify(user.id, input.code);
    this.response.noContent(res);
  };
}
