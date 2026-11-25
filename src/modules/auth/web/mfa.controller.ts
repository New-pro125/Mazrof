import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import type passport from 'passport';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { MfaInvalidCodeException } from '@/core/errors/domain.error.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { MfaService } from '@/modules/auth/logic/mfa.service.js';
import type { TokenService } from '@/modules/auth/logic/token.service.js';
import {
  confirmEnrollmentSchema,
  mfaCodeRequestSchema,
  verifyMfaSchema,
} from '@/modules/auth/web/dto/auth.schemas.js';

type PassportStatic = typeof passport;

@injectable()
export class MfaController {
  constructor(
    @inject(AUTH_TYPES.MfaService) private readonly mfa: MfaService,
    @inject(AUTH_TYPES.TokenService) private readonly tokens: TokenService,
    @inject(CORE_TYPES.Passport) private readonly passport: PassportStatic,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  enroll: RequestHandler = async (req, res) => {
    const result = await this.mfa.startEnrollment(this.principals.require(req).id);

    this.response.ok(res, result, {
      message: 'Scan the authenticator URI and confirm with a generated code',
    });
  };

  confirmEnrollment: RequestHandler = async (req, res) => {
    const input = confirmEnrollmentSchema.parse(req.body);
    const result = await this.mfa.confirmEnrollment(this.principals.require(req).id, input.code);

    this.response.ok(res, result, {
      message: 'Two-factor authentication is enabled. Store the recovery codes securely.',
    });
  };

  status: RequestHandler = async (req, res) => {
    const status = await this.mfa.status(this.principals.require(req).id);

    this.response.ok(res, status);
  };

  disable: RequestHandler = async (req, res) => {
    const input = mfaCodeRequestSchema.parse(req.body);

    await this.mfa.disable(this.principals.require(req).id, input.code);

    this.response.noContent(res);
  };

  regenerateRecoveryCodes: RequestHandler = async (req, res) => {
    const input = mfaCodeRequestSchema.parse(req.body);
    const recoveryCodes = await this.mfa.regenerateRecoveryCodes(
      this.principals.require(req).id,
      input.code,
    );

    this.response.ok(
      res,
      { recoveryCodes },
      {
        message: 'Previous recovery codes have been replaced',
      },
    );
  };

  verify: RequestHandler = (req, res, next) => {
    const input = verifyMfaSchema.parse(req.body);
    req.body = input;

    this.passport.authenticate(
      'totp',
      { session: false },
      async (error: unknown, user: Express.User | false | null | undefined) => {
        if (error) {
          next(error);
          return;
        }

        if (!user) {
          next(new MfaInvalidCodeException());
          return;
        }

        try {
          const tokens = await this.tokens.issue(user, {
            deviceName: input.deviceName,
            deviceType: input.deviceType,
            clientIp: req.ip ?? null,
            userAgent:
              typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
          });

          this.response.ok(
            res,
            { user, tokens },
            { message: 'Two-factor authentication verified' },
          );
        } catch (tokenError) {
          next(tokenError);
        }
      },
    )(req, res, next);
  };
}
