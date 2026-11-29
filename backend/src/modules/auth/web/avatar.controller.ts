import type { RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UserNotFoundException } from '@/core/errors/domain.error.js';
import type { PrincipalReader } from '@/core/http/principal.reader.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import { AUTH_TYPES } from '@/modules/auth/auth.types.js';
import type { AvatarService } from '@/modules/auth/logic/avatar.service.js';
import { AuthenticatedUser } from '@/modules/auth/logic/entities/authenticated-user.js';
import type { EmailChangeRepository } from '@/modules/auth/logic/ports/email-change.repository.js';
import type { UserRepository } from '@/modules/auth/logic/ports/user.repository.js';
import { setAvatarSchema } from '@/modules/auth/web/dto/avatar.schemas.js';

@injectable()
export class AvatarController {
  constructor(
    @inject(AUTH_TYPES.AvatarService) private readonly avatars: AvatarService,
    @inject(AUTH_TYPES.UserRepository) private readonly users: UserRepository,
    @inject(AUTH_TYPES.EmailChangeRepository) private readonly changes: EmailChangeRepository,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.PrincipalReader) private readonly principals: PrincipalReader,
  ) {}

  set: RequestHandler = async (req, res, next) => {
    const user = this.principals.require(req);
    const { mediaId } = setAvatarSchema.parse(req.body);
    try {
      await this.avatars.setAvatar(user.id, mediaId);
      this.response.ok(res, await this.toMe(user.id));
    } catch (error) {
      next(error);
    }
  };

  clear: RequestHandler = async (req, res, next) => {
    const user = this.principals.require(req);
    try {
      await this.avatars.clearAvatar(user.id);
      this.response.ok(res, await this.toMe(user.id));
    } catch (error) {
      next(error);
    }
  };

  private async toMe(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new UserNotFoundException();
    }
    const signed = await this.avatars.signAvatar(user.avatarKey);
    const pending = await this.changes.findActive(userId);
    return {
      ...AuthenticatedUser.fromRecord(user),
      ...signed,
      pendingEmail: pending?.email ?? null,
    };
  }
}
