import type { Request, RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import type { AppConfig } from '@/core/config/app.config.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UnauthorizedException } from '@/core/errors/http.error.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import type { NotificationTargetRecord } from '@/modules/notifications/logic/entities/notification-target-record.js';
import type { NotificationTargetService } from '@/modules/notifications/logic/notification-target.service.js';
import { NOTIFICATION_TYPES } from '@/modules/notifications/notifications.types.js';
import {
  createTargetSchema,
  targetParamsSchema,
} from '@/modules/notifications/web/dto/notification.schemas.js';

@injectable()
export class NotificationTargetController {
  constructor(
    @inject(NOTIFICATION_TYPES.NotificationTargetService)
    private readonly targets: NotificationTargetService,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
    @inject(CORE_TYPES.Config) private readonly config: AppConfig,
  ) {}

  capabilities: RequestHandler = async (req, res) => {
    this.requireUser(req);
    const { enabled, provider, vapidPublicKey } = this.config.notifications;

    this.response.ok(res, {
      enabled,
      provider,
      webPush: provider === 'webpush' && vapidPublicKey ? { vapidPublicKey } : null,
    });
  };

  create: RequestHandler = async (req, res) => {
    const input = createTargetSchema.parse(req.body);
    const record = await this.targets.create(this.requireUser(req).id, input);

    this.response.created(res, this.present(record));
  };

  list: RequestHandler = async (req, res) => {
    const records = await this.targets.list(this.requireUser(req).id);

    this.response.list(
      res,
      records.map((record) => this.present(record)),
    );
  };

  revoke: RequestHandler = async (req, res) => {
    const { targetId } = targetParamsSchema.parse(req.params);
    await this.targets.revoke(this.requireUser(req).id, targetId);

    this.response.noContent(res);
  };

  private present(record: NotificationTargetRecord) {
    return {
      id: record.id,
      platform: record.platform,
      handleHash: record.handleHash,
      handleHint: record.handleHint,
      label: record.label,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private requireUser(req: Request): Express.User {
    if (!(req.auth && req.isAuthenticated())) {
      throw new UnauthorizedException();
    }

    return req.user;
  }
}
