import type { Router } from 'express';
import { inject, injectable } from 'inversify';
import type { RequireBearerAuthMiddleware } from '@/core/auth/require-bearer-auth.middleware.js';
import type { RequireVerifiedEmailMiddleware } from '@/core/auth/require-verified-email.middleware.js';
import { CORE_TYPES } from '@/core/container/core.types.js';
import type { MessagesRateLimiter } from '@/core/http/middleware/rate-limit.js';
import type { RequestScopeMiddleware } from '@/core/http/middleware/request-scope.js';
import { DocumentedRouter } from '@/core/http/openapi/documented-router.js';
import type { OpenApiRegistry } from '@/core/http/openapi/openapi.registry.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';
import type { ChannelController } from '@/modules/messages/web/channel.controller.js';
import type { ChatController } from '@/modules/messages/web/chat.controller.js';
import type { ChatInviteController } from '@/modules/messages/web/chat-invite.controller.js';
import type { DraftController } from '@/modules/messages/web/draft.controller.js';
import { messageContracts } from '@/modules/messages/web/dto/message.openapi.js';
import type { GroupController } from '@/modules/messages/web/group.controller.js';
import type { MentionController } from '@/modules/messages/web/mention.controller.js';
import type { MessageController } from '@/modules/messages/web/message.controller.js';
import type { MuteController } from '@/modules/messages/web/mute.controller.js';
import type { PinController } from '@/modules/messages/web/pin.controller.js';

/** HTTP routes for chats and their nested messages. */
@injectable()
export class MessagesRouter {
  readonly router: Router;

  constructor(
    @inject(MESSAGES_TYPES.RequestScope) scope: RequestScopeMiddleware,
    @inject(MESSAGES_TYPES.MessagesRateLimiter) private readonly limiter: MessagesRateLimiter,
    @inject(CORE_TYPES.OpenApiRegistry) registry: OpenApiRegistry,
    @inject(CORE_TYPES.RequireAuth) private readonly requireAuth: RequireBearerAuthMiddleware,
    @inject(CORE_TYPES.RequireVerifiedEmail)
    private readonly requireVerifiedEmail: RequireVerifiedEmailMiddleware,
  ) {
    const routes = new DocumentedRouter(registry, '/api/chats');
    this.router = routes.router;
    this.router.use(scope.handle);

    routes.post(
      '/invite/:token/join',
      messageContracts.joinByInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<ChatInviteController>(MESSAGES_TYPES.ChatInviteController)
          .joinByInvite(req, res, next),
    );

    routes.post(
      '/channel',
      messageContracts.createChannel,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<ChannelController>(MESSAGES_TYPES.ChannelController)
          .create(req, res, next),
    );

    routes.post(
      '/:chatId/subscribe',
      messageContracts.subscribe,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<ChannelController>(MESSAGES_TYPES.ChannelController)
          .subscribe(req, res, next),
    );

    routes.patch(
      '/:chatId/visibility',
      messageContracts.setVisibility,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .setVisibility(req, res, next),
    );

    routes.get(
      '/:chatId/invite',
      messageContracts.getInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container
          .get<ChatInviteController>(MESSAGES_TYPES.ChatInviteController)
          .getInvite(req, res, next),
    );

    routes.post(
      '/:chatId/invite',
      messageContracts.issueInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<ChatInviteController>(MESSAGES_TYPES.ChatInviteController)
          .issueInvite(req, res, next),
    );

    routes.delete(
      '/:chatId/invite',
      messageContracts.revokeInvite,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<ChatInviteController>(MESSAGES_TYPES.ChatInviteController)
          .revokeInvite(req, res, next),
    );

    routes.post(
      '/group',
      messageContracts.createGroup,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<GroupController>(MESSAGES_TYPES.GroupController).create(req, res, next),
    );

    routes.get(
      '/:chatId/members',
      messageContracts.listGroupMembers,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .listMembers(req, res, next),
    );

    routes.get(
      '/:chatId/members/search',
      messageContracts.searchGroupMembers,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .searchMembers(req, res, next),
    );

    routes.post(
      '/:chatId/members',
      messageContracts.addGroupMembers,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .addMembers(req, res, next),
    );

    routes.delete(
      '/:chatId/members/:userId',
      messageContracts.removeGroupMember,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .removeMember(req, res, next),
    );

    routes.post(
      '/:chatId/members/:userId/admin',
      messageContracts.promoteAdmin,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .promoteAdmin(req, res, next),
    );

    routes.delete(
      '/:chatId/members/:userId/admin',
      messageContracts.demoteAdmin,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<GroupController>(MESSAGES_TYPES.GroupController)
          .demoteAdmin(req, res, next),
    );

    routes.post(
      '/:chatId/leave',
      messageContracts.leaveGroup,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<GroupController>(MESSAGES_TYPES.GroupController).leave(req, res, next),
    );

    routes.delete(
      '/:chatId',
      messageContracts.deleteGroup,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<GroupController>(MESSAGES_TYPES.GroupController).remove(req, res, next),
    );

    routes.get(
      '/mentions',
      messageContracts.listMentions,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container.get<MentionController>(MESSAGES_TYPES.MentionController).list(req, res, next),
    );

    routes.post(
      '/mentions/:mentionId/read',
      messageContracts.readMention,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MentionController>(MESSAGES_TYPES.MentionController)
          .readOne(req, res, next),
    );

    routes.post(
      '/mentions/read',
      messageContracts.readMentions,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MentionController>(MESSAGES_TYPES.MentionController)
          .readMany(req, res, next),
    );

    routes.post(
      '/',
      messageContracts.openDirect,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<ChatController>(MESSAGES_TYPES.ChatController).openDirect(req, res, next),
    );

    routes.get(
      '/',
      messageContracts.listChats,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container.get<ChatController>(MESSAGES_TYPES.ChatController).listMine(req, res, next),
    );

    routes.post(
      '/secret',
      messageContracts.openSecret,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<ChatController>(MESSAGES_TYPES.ChatController).openSecret(req, res, next),
    );

    routes.post(
      '/:chatId/read',
      messageContracts.markRead,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<ChatController>(MESSAGES_TYPES.ChatController).markRead(req, res, next),
    );

    routes.patch(
      '/:chatId/mute',
      messageContracts.setMute,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<MuteController>(MESSAGES_TYPES.MuteController).set(req, res, next),
    );

    routes.patch(
      '/:chatId/self-destruct',
      messageContracts.setSelfDestruct,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<ChatController>(MESSAGES_TYPES.ChatController)
          .setSelfDestruct(req, res, next),
    );

    routes.put(
      '/:chatId/draft',
      messageContracts.saveDraft,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<DraftController>(MESSAGES_TYPES.DraftController).save(req, res, next),
    );

    routes.get(
      '/:chatId/draft',
      messageContracts.getDraft,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<DraftController>(MESSAGES_TYPES.DraftController).get(req, res, next),
    );

    routes.delete(
      '/:chatId/draft',
      messageContracts.deleteDraft,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<DraftController>(MESSAGES_TYPES.DraftController).remove(req, res, next),
    );

    routes.post(
      '/:chatId/messages/:messageId/pin',
      messageContracts.pinMessage,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<PinController>(MESSAGES_TYPES.PinController).pin(req, res, next),
    );

    routes.delete(
      '/:chatId/messages/:messageId/pin',
      messageContracts.unpinMessage,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<PinController>(MESSAGES_TYPES.PinController).unpin(req, res, next),
    );

    routes.get(
      '/:chatId/pins',
      messageContracts.listPinned,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container.get<PinController>(MESSAGES_TYPES.PinController).list(req, res, next),
    );

    routes.post(
      '/:chatId/secret-messages',
      messageContracts.sendSecretMessage,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MessageController>(MESSAGES_TYPES.MessageController)
          .sendSecret(req, res, next),
    );

    routes.post(
      '/:chatId/messages',
      messageContracts.sendMessage,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<MessageController>(MESSAGES_TYPES.MessageController).send(req, res, next),
    );

    routes.post(
      '/:chatId/messages/media',
      messageContracts.sendMedia,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MessageController>(MESSAGES_TYPES.MessageController)
          .sendMedia(req, res, next),
    );

    routes.post(
      '/:chatId/messages/media/upload',
      messageContracts.uploadMedia,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MessageController>(MESSAGES_TYPES.MessageController)
          .uploadMedia(req, res, next),
    );

    routes.get(
      '/:chatId/messages',
      messageContracts.listMessages,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      (req, res, next) =>
        req.container.get<MessageController>(MESSAGES_TYPES.MessageController).list(req, res, next),
    );

    routes.get(
      '/:chatId/messages/search',
      messageContracts.searchMessages,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MessageController>(MESSAGES_TYPES.MessageController)
          .search(req, res, next),
    );

    routes.patch(
      '/:chatId/messages/:messageId',
      messageContracts.editMessage,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container.get<MessageController>(MESSAGES_TYPES.MessageController).edit(req, res, next),
    );

    routes.delete(
      '/:chatId/messages/:messageId',
      messageContracts.deleteMessage,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MessageController>(MESSAGES_TYPES.MessageController)
          .remove(req, res, next),
    );

    routes.post(
      '/:chatId/messages/:messageId/forward',
      messageContracts.forwardMessage,
      this.requireAuth.handle,
      this.requireVerifiedEmail.handle,
      this.limiter.handle,
      (req, res, next) =>
        req.container
          .get<MessageController>(MESSAGES_TYPES.MessageController)
          .forward(req, res, next),
    );
  }
}
