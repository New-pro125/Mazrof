import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { StoragePreferenceService } from '@/modules/auth/logic/storage-preference.service.js';
import { updateStoragePreferencesSchema } from '@/modules/auth/web/dto/storage.schemas.js';

@injectable()
export class StoragePreferenceController {
  constructor(
    @inject(AUTH_TYPES.StoragePreferenceService)
    private readonly service: StoragePreferenceService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  get: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    this.response.ok(res, await this.service.get(user.id));
  };

  update: RequestHandler = async (req, res) => {
    const user = this.principals.require(req);
    const input = updateStoragePreferencesSchema.parse(req.body);
    this.response.ok(res, await this.service.update(user.id, input));
  };
}
