import type { Request, RequestHandler } from 'express';
import { inject, injectable } from 'inversify';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { UnauthorizedException } from '@/core/errors/http.error.js';
import type { ApiResponse } from '@/core/http/response/api-response.js';
import type { GroupMemberView } from '@/modules/messages/logic/entities/group-member-view.js';
import type { GroupService } from '@/modules/messages/logic/group.service.js';
import type {
  GroupInviteIssueResult,
  GroupInviteService,
  GroupInviteView,
} from '@/modules/messages/logic/group-invite.service.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import type { ChatViewPresenter } from '@/modules/messages/web/chat-view.presenter.js';
import {
  addGroupMembersSchema,
  chatParamsSchema,
  createGroupSchema,
  inviteTokenParamsSchema,
  memberParamsSchema,
  setGroupVisibilitySchema,
} from '@/modules/messages/web/dto/message.schemas.js';

@injectable()
export class GroupController {
  constructor(
    @inject(MESSAGES_TYPES.GroupService) private readonly groups: GroupService,
    @inject(MESSAGES_TYPES.GroupInviteService) private readonly invites: GroupInviteService,
    @inject(MESSAGES_TYPES.ChatViewPresenter) private readonly presenter: ChatViewPresenter,
    @inject(CORE_TYPES.ApiResponse) private readonly response: ApiResponse,
  ) {}

  setVisibility: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const { visibility } = setGroupVisibilitySchema.parse(req.body);
    const view = await this.groups.setVisibility(this.requireUser(req).id, chatId, visibility);
    this.response.ok(res, this.presenter.present(view));
  };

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

  create: RequestHandler = async (req, res) => {
    const { title, members } = createGroupSchema.parse(req.body);
    const view = await this.groups.createGroup(this.requireUser(req).id, title, members);
    this.response.created(res, this.presenter.present(view));
  };

  listMembers: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const members = await this.groups.listMembers(this.requireUser(req).id, chatId);
    this.response.list(
      res,
      members.map((member) => this.present(member)),
    );
  };

  addMembers: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    const { members } = addGroupMembersSchema.parse(req.body);
    const added = await this.groups.addMembers(this.requireUser(req).id, chatId, members);
    this.response.list(
      res,
      added.map((member) => this.present(member)),
    );
  };

  promoteAdmin: RequestHandler = async (req, res) => {
    const { chatId, userId } = memberParamsSchema.parse(req.params);
    const member = await this.groups.promoteAdmin(this.requireUser(req).id, chatId, userId);
    this.response.ok(res, this.present(member));
  };

  demoteAdmin: RequestHandler = async (req, res) => {
    const { chatId, userId } = memberParamsSchema.parse(req.params);
    const member = await this.groups.demoteAdmin(this.requireUser(req).id, chatId, userId);
    this.response.ok(res, this.present(member));
  };

  removeMember: RequestHandler = async (req, res) => {
    const { chatId, userId } = memberParamsSchema.parse(req.params);
    await this.groups.removeMember(this.requireUser(req).id, chatId, userId);
    this.response.noContent(res);
  };

  leave: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    await this.groups.leave(chatId, this.requireUser(req).id);
    this.response.noContent(res);
  };

  remove: RequestHandler = async (req, res) => {
    const { chatId } = chatParamsSchema.parse(req.params);
    await this.groups.deleteGroup(this.requireUser(req).id, chatId);
    this.response.noContent(res);
  };

  private presentInvite(invite: GroupInviteView) {
    return {
      tokenHint: invite.tokenHint,
      createdAt: invite.createdAt.toISOString(),
      updatedAt: invite.updatedAt.toISOString(),
    };
  }

  private presentIssue(result: GroupInviteIssueResult) {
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

  private present(member: GroupMemberView) {
    return {
      userId: member.userId,
      username: member.username,
      displayName: member.displayName,
      avatarKey: member.avatarKey,
      role: member.role,
      joinedAt: member.joinedAt.toISOString(),
    };
  }
}
