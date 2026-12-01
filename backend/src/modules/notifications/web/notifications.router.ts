import type { Router } from 'express';
import { inject, injectable } from 'inversify';
import type { RequireBearerAuthMiddleware } from '@/core/auth/require-bearer-auth.middleware.js';
import type { RequireVerifiedEmailMiddleware } from '@/core/auth/require-verified-email.middleware.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { RequestScopeMiddleware } from '@/core/http/middleware/request-scope.js';
import { DocumentedRouter } from '@/core/http/openapi/documented-router.js';
import type { OpenApiRegistry } from '@/core/http/openapi/openapi.registry.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';
import { notificationContracts } from '@/modules/notifications/web/dto/notification.openapi.js';
import type { NotificationTargetController } from '@/modules/notifications/web/notification-target.controller.js';

@injectable()
export class NotificationsRouter {
  readonly router: Router;

  constructor(
    @inject(NOTIFICATION_TYPES.RequestScope) scope: RequestScopeMiddleware,
    @inject(CORE_TYPES.OpenApiRegistry) registry: OpenApiRegistry,
    @inject(CORE_TYPES.RequireAuth) private readonly requireAuth: RequireBearerAuthMiddleware,
    @inject(CORE_TYPES.RequireVerifiedEmail)
    private readonly requireVerifiedEmail: RequireVerifiedEmailMiddleware,
  ) {
    const routes = new DocumentedRouter(registry, '/api/notifications');
    this.router = routes.router;
    this.router.use(scope.handle);

    routes.get(
      '/capabilities',
      notificationContracts.getCapabilities,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) => {
        return req.container
          .get<NotificationTargetController>(NOTIFICATION_TYPES.NotificationTargetController)
          .capabilities(req, res, next);
      },
    );

    routes.post(
      '/targets',
      notificationContracts.createTarget,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) => {
        return req.container
          .get<NotificationTargetController>(NOTIFICATION_TYPES.NotificationTargetController)
          .create(req, res, next);
      },
    );

    routes.get(
      '/targets',
      notificationContracts.listTargets,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) => {
        return req.container
          .get<NotificationTargetController>(NOTIFICATION_TYPES.NotificationTargetController)
          .list(req, res, next);
      },
    );

    routes.delete(
      '/targets/:targetId',
      notificationContracts.revokeTarget,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) => {
        return req.container
          .get<NotificationTargetController>(NOTIFICATION_TYPES.NotificationTargetController)
          .revoke(req, res, next);
      },
    );
  }
}
