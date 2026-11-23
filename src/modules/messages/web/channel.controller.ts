import type { Request, RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UnauthorizedException } from '@/core/errors/http.error.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import type { ChannelService } from '@/modules/messages/logic/channel.service.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import type { ChatViewPresenter } from '@/modules/messages/web/chat-view.presenter.js';
import {
  chatParamsSchema,
  createChannelSchema,
} from '@/modules/messages/web/dto/message.schemas.js';

@injectable()
export class ChannelController {
  constructor(
    @inject(MESSAGES_TYPES.ChannelService) private readonly channels: ChannelService,
    @inject(MESSAGES_TYPES.ChatViewPresenter) private readonly presenter: ChatViewPresenter,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
  ) {}

  create: RequestHandler = async (req, res) => {
    const { title, description } = createChannelSchema.parse(req.body);
    const view = await this.channels.createChannel(
      this.requireUser(req).id,
      title,
      description ?? null,
    );
    this.response.created(res, this.presenter.present(view));
  };

  subscribe: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const { view, created } = await this.channels.subscribe(this.requireUser(req).id, chatId);
    this.response.send(res, created ? 201 : 200, this.presenter.present(view));
  };

  private requireUser(req: Request): Express.User {
    if (!req.isAuthenticated()) {
      throw new UnauthorizedException();
    }

    return req.user;
  }
}
