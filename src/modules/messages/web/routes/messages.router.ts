import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { inject, injectable } from 'inversify';
import type { RequireBearerAuthMiddleware } from '@/core/auth/require-bearer-auth.middleware.js';
import type { RequireVerifiedEmailMiddleware } from '@/core/auth/require-verified-email.middleware.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { RedisRateLimiter } from '@/core/http/middleware/rate-limit.js';
import type { RequestScopeMiddleware } from '@/core/http/middleware/request-scope.js';
import { DocumentedRouter } from '@/core/http/openapi/documented-router.js';
import type { OpenApiRegistry } from '@/core/http/openapi/openapi.registry.js';
import type { OpenApiHttpMethod, RouteContract } from '@/core/http/openapi/openapi.types.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import { messageContracts } from '@/modules/messages/web/dto/message.openapi.js';

/** Middleware policy for one documented messages route. */
export interface MessagesRoutePolicy {
  readonly auth: boolean;
  readonly verified: boolean;
  readonly limiter: boolean;
}

/**
 * Intentional middleware differences between messages routes.
 *
 * Limiting read-only history, member lists, mentions, and pins but limiting
 * draft reads and message search preserves the pre-refactor production policy.
 */
export const messageRoutePolicies = {
  'chats.joinByInvite': { auth: true, verified: true, limiter: true },
  'chats.createChannel': { auth: true, verified: true, limiter: true },
  'chats.subscribe': { auth: true, verified: true, limiter: true },
  'chats.setVisibility': { auth: true, verified: true, limiter: true },
  'chats.getInvite': { auth: true, verified: true, limiter: false },
  'chats.issueInvite': { auth: true, verified: true, limiter: true },
  'chats.revokeInvite': { auth: true, verified: true, limiter: true },
  'chats.createGroup': { auth: true, verified: true, limiter: true },
  'chats.listGroupMembers': { auth: true, verified: true, limiter: false },
  'chats.searchGroupMembers': { auth: true, verified: true, limiter: false },
  'chats.addGroupMembers': { auth: true, verified: true, limiter: true },
  'chats.removeGroupMember': { auth: true, verified: true, limiter: true },
  'chats.promoteAdmin': { auth: true, verified: true, limiter: true },
  'chats.demoteAdmin': { auth: true, verified: true, limiter: true },
  'chats.leaveGroup': { auth: true, verified: true, limiter: true },
  'chats.deleteGroup': { auth: true, verified: true, limiter: true },
  'chats.listMentions': { auth: true, verified: true, limiter: false },
  'chats.readMention': { auth: true, verified: true, limiter: true },
  'chats.readMentions': { auth: true, verified: true, limiter: true },
  'chats.openDirect': { auth: true, verified: true, limiter: true },
  'chats.listMine': { auth: true, verified: true, limiter: false },
  'chats.openSecret': { auth: true, verified: true, limiter: true },
  'chats.markRead': { auth: true, verified: true, limiter: true },
  'chats.setMute': { auth: true, verified: true, limiter: true },
  'chats.setSelfDestruct': { auth: true, verified: true, limiter: true },
  'chats.saveDraft': { auth: true, verified: true, limiter: true },
  'chats.getDraft': { auth: true, verified: true, limiter: true },
  'chats.deleteDraft': { auth: true, verified: true, limiter: true },
  'messages.pinMessage': { auth: true, verified: true, limiter: true },
  'messages.unpinMessage': { auth: true, verified: true, limiter: true },
  'messages.listPinned': { auth: true, verified: true, limiter: false },
  'chats.sendSecretMessage': { auth: true, verified: true, limiter: true },
  'chats.sendMessage': { auth: true, verified: true, limiter: true },
  'messages.sendMedia': { auth: true, verified: true, limiter: true },
  'messages.uploadMedia': { auth: true, verified: true, limiter: true },
  'chats.listMessages': { auth: true, verified: true, limiter: false },
  'chats.searchMessages': { auth: true, verified: true, limiter: true },
  'chats.editMessage': { auth: true, verified: true, limiter: true },
  'chats.deleteMessage': { auth: true, verified: true, limiter: true },
  'chats.forwardMessage': { auth: true, verified: true, limiter: true },
} as const satisfies Record<string, MessagesRoutePolicy>;

/** One route declaration; the controller is resolved from the request container. */
export interface MessagesRouteSpec {
  readonly method: OpenApiHttpMethod;
  readonly path: string;
  readonly contract: RouteContract;
  readonly policy: MessagesRoutePolicy;
  readonly controller: symbol;
  readonly action: string;
}

type ControllerActions = Record<string, unknown>;
type ControllerAction = (
  this: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
) => void | Promise<void>;

/** Applies the explicit route policy matrix to every documented messages route. */
export class MessagesRouteRegistrar {
  constructor(
    private readonly routes: DocumentedRouter,
    private readonly requireAuth: RequireBearerAuthMiddleware,
    private readonly requireVerifiedEmail: RequireVerifiedEmailMiddleware,
    private readonly limiter: RedisRateLimiter,
  ) {}

  register(spec: MessagesRouteSpec): void {
    const middleware: RequestHandler[] = [];

    if (spec.policy.auth) {
      middleware.push(this.requireAuth.handle);
    }
    if (spec.policy.verified) {
      middleware.push(this.requireVerifiedEmail.handle);
    }
    if (spec.policy.limiter) {
      middleware.push(this.limiter.handle);
    }

    this.routes[spec.method](spec.path, spec.contract, ...middleware, this.handler(spec));
  }

  private handler(spec: MessagesRouteSpec): RequestHandler {
    return (req, res, next) => {
      const controller = req.container.get<ControllerActions>(spec.controller);
      const action = controller[spec.action];

      if (typeof action !== 'function') {
        throw new Error(`Missing controller action ${spec.action}`);
      }

      return (action as ControllerAction).call(controller, req, res, next);
    };
  }
}

/** HTTP routes for chats and their nested messages. */
@injectable()
export class MessagesRouter {
  readonly router: Router;

  constructor(
    @inject(MESSAGES_TYPES.RequestScope) scope: RequestScopeMiddleware,
    @inject(MESSAGES_TYPES.MessagesRateLimiter) limiter: RedisRateLimiter,
    @inject(CORE_TYPES.OpenApiRegistry) registry: OpenApiRegistry,
    @inject(CORE_TYPES.RequireAuth) requireAuth: RequireBearerAuthMiddleware,
    @inject(CORE_TYPES.RequireVerifiedEmail) requireVerifiedEmail: RequireVerifiedEmailMiddleware,
  ) {
    const routes = new DocumentedRouter(registry, '/api/chats');
    const registrar = new MessagesRouteRegistrar(
      routes,
      requireAuth,
      requireVerifiedEmail,
      limiter,
    );

    this.router = routes.router;
    this.router.use(scope.handle);

    registrar.register({
      method: 'post',
      path: '/invite/:token/join',
      contract: messageContracts.joinByInvite,
      policy: messageRoutePolicies['chats.joinByInvite'],
      controller: MESSAGES_TYPES.ChatInviteController,
      action: 'joinByInvite',
    });

    registrar.register({
      method: 'post',
      path: '/channel',
      contract: messageContracts.createChannel,
      policy: messageRoutePolicies['chats.createChannel'],
      controller: MESSAGES_TYPES.ChannelController,
      action: 'create',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/subscribe',
      contract: messageContracts.subscribe,
      policy: messageRoutePolicies['chats.subscribe'],
      controller: MESSAGES_TYPES.ChannelController,
      action: 'subscribe',
    });

    registrar.register({
      method: 'patch',
      path: '/:chatId/visibility',
      contract: messageContracts.setVisibility,
      policy: messageRoutePolicies['chats.setVisibility'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'setVisibility',
    });

    registrar.register({
      method: 'get',
      path: '/:chatId/invite',
      contract: messageContracts.getInvite,
      policy: messageRoutePolicies['chats.getInvite'],
      controller: MESSAGES_TYPES.ChatInviteController,
      action: 'getInvite',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/invite',
      contract: messageContracts.issueInvite,
      policy: messageRoutePolicies['chats.issueInvite'],
      controller: MESSAGES_TYPES.ChatInviteController,
      action: 'issueInvite',
    });

    registrar.register({
      method: 'delete',
      path: '/:chatId/invite',
      contract: messageContracts.revokeInvite,
      policy: messageRoutePolicies['chats.revokeInvite'],
      controller: MESSAGES_TYPES.ChatInviteController,
      action: 'revokeInvite',
    });

    registrar.register({
      method: 'post',
      path: '/group',
      contract: messageContracts.createGroup,
      policy: messageRoutePolicies['chats.createGroup'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'create',
    });

    registrar.register({
      method: 'get',
      path: '/:chatId/members',
      contract: messageContracts.listGroupMembers,
      policy: messageRoutePolicies['chats.listGroupMembers'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'listMembers',
    });

    registrar.register({
      method: 'get',
      path: '/:chatId/members/search',
      contract: messageContracts.searchGroupMembers,
      policy: messageRoutePolicies['chats.searchGroupMembers'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'searchMembers',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/members',
      contract: messageContracts.addGroupMembers,
      policy: messageRoutePolicies['chats.addGroupMembers'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'addMembers',
    });

    registrar.register({
      method: 'delete',
      path: '/:chatId/members/:userId',
      contract: messageContracts.removeGroupMember,
      policy: messageRoutePolicies['chats.removeGroupMember'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'removeMember',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/members/:userId/admin',
      contract: messageContracts.promoteAdmin,
      policy: messageRoutePolicies['chats.promoteAdmin'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'promoteAdmin',
    });

    registrar.register({
      method: 'delete',
      path: '/:chatId/members/:userId/admin',
      contract: messageContracts.demoteAdmin,
      policy: messageRoutePolicies['chats.demoteAdmin'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'demoteAdmin',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/leave',
      contract: messageContracts.leaveGroup,
      policy: messageRoutePolicies['chats.leaveGroup'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'leave',
    });

    registrar.register({
      method: 'delete',
      path: '/:chatId',
      contract: messageContracts.deleteGroup,
      policy: messageRoutePolicies['chats.deleteGroup'],
      controller: MESSAGES_TYPES.GroupController,
      action: 'remove',
    });

    registrar.register({
      method: 'get',
      path: '/mentions',
      contract: messageContracts.listMentions,
      policy: messageRoutePolicies['chats.listMentions'],
      controller: MESSAGES_TYPES.MentionController,
      action: 'list',
    });

    registrar.register({
      method: 'post',
      path: '/mentions/:mentionId/read',
      contract: messageContracts.readMention,
      policy: messageRoutePolicies['chats.readMention'],
      controller: MESSAGES_TYPES.MentionController,
      action: 'readOne',
    });

    registrar.register({
      method: 'post',
      path: '/mentions/read',
      contract: messageContracts.readMentions,
      policy: messageRoutePolicies['chats.readMentions'],
      controller: MESSAGES_TYPES.MentionController,
      action: 'readMany',
    });

    registrar.register({
      method: 'post',
      path: '/',
      contract: messageContracts.openDirect,
      policy: messageRoutePolicies['chats.openDirect'],
      controller: MESSAGES_TYPES.ChatController,
      action: 'openDirect',
    });

    registrar.register({
      method: 'get',
      path: '/',
      contract: messageContracts.listChats,
      policy: messageRoutePolicies['chats.listMine'],
      controller: MESSAGES_TYPES.ChatController,
      action: 'listMine',
    });

    registrar.register({
      method: 'post',
      path: '/secret',
      contract: messageContracts.openSecret,
      policy: messageRoutePolicies['chats.openSecret'],
      controller: MESSAGES_TYPES.ChatController,
      action: 'openSecret',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/read',
      contract: messageContracts.markRead,
      policy: messageRoutePolicies['chats.markRead'],
      controller: MESSAGES_TYPES.ChatController,
      action: 'markRead',
    });

    registrar.register({
      method: 'patch',
      path: '/:chatId/mute',
      contract: messageContracts.setMute,
      policy: messageRoutePolicies['chats.setMute'],
      controller: MESSAGES_TYPES.MuteController,
      action: 'set',
    });

    registrar.register({
      method: 'patch',
      path: '/:chatId/self-destruct',
      contract: messageContracts.setSelfDestruct,
      policy: messageRoutePolicies['chats.setSelfDestruct'],
      controller: MESSAGES_TYPES.ChatController,
      action: 'setSelfDestruct',
    });

    registrar.register({
      method: 'put',
      path: '/:chatId/draft',
      contract: messageContracts.saveDraft,
      policy: messageRoutePolicies['chats.saveDraft'],
      controller: MESSAGES_TYPES.DraftController,
      action: 'save',
    });

    registrar.register({
      method: 'get',
      path: '/:chatId/draft',
      contract: messageContracts.getDraft,
      policy: messageRoutePolicies['chats.getDraft'],
      controller: MESSAGES_TYPES.DraftController,
      action: 'get',
    });

    registrar.register({
      method: 'delete',
      path: '/:chatId/draft',
      contract: messageContracts.deleteDraft,
      policy: messageRoutePolicies['chats.deleteDraft'],
      controller: MESSAGES_TYPES.DraftController,
      action: 'remove',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/messages/:messageId/pin',
      contract: messageContracts.pinMessage,
      policy: messageRoutePolicies['messages.pinMessage'],
      controller: MESSAGES_TYPES.PinController,
      action: 'pin',
    });

    registrar.register({
      method: 'delete',
      path: '/:chatId/messages/:messageId/pin',
      contract: messageContracts.unpinMessage,
      policy: messageRoutePolicies['messages.unpinMessage'],
      controller: MESSAGES_TYPES.PinController,
      action: 'unpin',
    });

    registrar.register({
      method: 'get',
      path: '/:chatId/pins',
      contract: messageContracts.listPinned,
      policy: messageRoutePolicies['messages.listPinned'],
      controller: MESSAGES_TYPES.PinController,
      action: 'list',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/secret-messages',
      contract: messageContracts.sendSecretMessage,
      policy: messageRoutePolicies['chats.sendSecretMessage'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'sendSecret',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/messages',
      contract: messageContracts.sendMessage,
      policy: messageRoutePolicies['chats.sendMessage'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'send',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/messages/media',
      contract: messageContracts.sendMedia,
      policy: messageRoutePolicies['messages.sendMedia'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'sendMedia',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/messages/media/upload',
      contract: messageContracts.uploadMedia,
      policy: messageRoutePolicies['messages.uploadMedia'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'uploadMedia',
    });

    registrar.register({
      method: 'get',
      path: '/:chatId/messages',
      contract: messageContracts.listMessages,
      policy: messageRoutePolicies['chats.listMessages'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'list',
    });

    registrar.register({
      method: 'get',
      path: '/:chatId/messages/search',
      contract: messageContracts.searchMessages,
      policy: messageRoutePolicies['chats.searchMessages'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'search',
    });

    registrar.register({
      method: 'patch',
      path: '/:chatId/messages/:messageId',
      contract: messageContracts.editMessage,
      policy: messageRoutePolicies['chats.editMessage'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'edit',
    });

    registrar.register({
      method: 'delete',
      path: '/:chatId/messages/:messageId',
      contract: messageContracts.deleteMessage,
      policy: messageRoutePolicies['chats.deleteMessage'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'remove',
    });

    registrar.register({
      method: 'post',
      path: '/:chatId/messages/:messageId/forward',
      contract: messageContracts.forwardMessage,
      policy: messageRoutePolicies['chats.forwardMessage'],
      controller: MESSAGES_TYPES.MessageController,
      action: 'forward',
    });
  }
}
