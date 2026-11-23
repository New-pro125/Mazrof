import type { Request, RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UnauthorizedException } from '@/core/errors/http.error.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import type {
  ChatInviteIssueResult,
  ChatInviteService,
  ChatInviteView,
} from '@/modules/messages/logic/chat-invite.service.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import type { ChatViewPresenter } from '@/modules/messages/web/chat-view.presenter.js';
import {
  chatParamsSchema,
  inviteTokenParamsSchema,
} from '@/modules/messages/web/dto/message.schemas.js';

@injectable()
export class ChatInviteController {
  constructor(
    @inject(MESSAGES_TYPES.ChatInviteService) private readonly invites: ChatInviteService,
    @inject(MESSAGES_TYPES.ChatViewPresenter) private readonly presenter: ChatViewPresenter,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
  ) {}

  getInvite: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const invite = await this.invites.get(this.requireUser(req).id, chatId);
    this.response.ok(res, this.presentInvite(invite));
  };

  issueInvite: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const result = await this.invites.issue(this.requireUser(req).id, chatId);
    this.response.send(res, result.rotated ? 200 : 201, this.presentIssue(result));
  };

  revokeInvite: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    await this.invites.revoke(this.requireUser(req).id, chatId);
    this.response.noContent(res);
  };

  joinByInvite: RequestHandler = async (req, res) => {
    const { token } = inviteTokenParamsSchema.parse(req.params);
    const view = await this.invites.redeem(this.requireUser(req).id, token);
    this.response.ok(res, this.presenter.present(view));
  };

  private presentInvite(invite: ChatInviteView) {
    return {
      tokenHint: invite.tokenHint,
      createdAt: invite.createdAt.toISOString(),
      updatedAt: invite.updatedAt.toISOString(),
    };
  }

  private presentIssue(result: ChatInviteIssueResult) {
    return {
      ...this.presentInvite(result.invite),
      token: result.token,
      url: result.url,
      rotated: result.rotated,
    };
  }

  private requireUser(req: Request): Express.User {
    if (!req.isAuthenticated()) {
      throw new UnauthorizedException();
    }

    return req.user;
  }
}
