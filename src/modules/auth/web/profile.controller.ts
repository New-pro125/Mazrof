import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { ProfileService } from '@/modules/auth/logic/profile.service.js';
import { updateProfileSchema } from '@/modules/auth/web/dto/profile.schemas.js';

@injectable()
export class ProfileController {
  constructor(
    @inject(AUTH_TYPES.ProfileService) private readonly profiles: ProfileService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  update: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = updateProfileSchema.parse(req.body);

    const updated = await this.profiles.update(user.id, input);

    this.response.ok(res, updated);
  };
}
