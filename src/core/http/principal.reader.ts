import type { Request } from 'express';
import { injectable } from 'inversify';
import { UnauthorizedException } from '@/core/errors/http.error.js';
import type { AuthenticatedUser } from '@/modules/auth/logic/entities/authenticated-user.js';

/**
 * Single web-layer guard for controllers that need an authenticated user.
 *
 * Route middleware already verifies the bearer token and Passport session;
 * this reader keeps the defensive check in one place while returning the full
 * user record that controllers need for profile and authorization fields.
 */
@injectable()
export class PrincipalReader {
  require(req: Request): AuthenticatedUser {
    if (!(req.auth && req.isAuthenticated())) {
      throw new UnauthorizedException();
    }

    return req.user;
  }
}
