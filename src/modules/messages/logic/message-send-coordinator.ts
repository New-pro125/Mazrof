import { inject, injectable } from 'inversify';
import type { Logger } from 'pino';
import { CORE_TYPES } from '@/core/container/core.types.js';
import { E2eeNotAllowedException } from '@/core/errors/domain.error.js';
import { BadRequestException } from '@/core/errors/http.error.js';
import type { NotificationEvent } from '@/core/notifications/notification-event.js';
import type { NotificationPublisher } from '@/core/notifications/notification-publisher.js';
import type { ChatPermissionService } from '@/modules/messages/logic/chat-permission.service.js';
import type { DraftService } from '@/modules/messages/logic/draft.service.js';
import type { MessageRecord } from '@/modules/messages/logic/entities/message-record.js';
import type { SelfDestructTimer } from '@/modules/messages/logic/entities/self-destruct-timer.js';
import type { MentionService } from '@/modules/messages/logic/mention.service.js';
import type { MessagingPolicy } from '@/modules/messages/logic/messaging-policy.service.js';
import type { ChatRepository } from '@/modules/messages/logic/ports/chat.repository.js';
import type { ChatMemberRepository } from '@/modules/messages/logic/ports/chat-member.repository.js';
import type {
  CreateMessageInput,
  MessageRepository,
} from '@/modules/messages/logic/ports/message.repository.js';
import { MESSAGES_TYPES } from '@/modules/messages/messages.types.js';

/** Guards and derived values shared by every ordinary message send. */
export interface PreparedMessageSend {
  readonly chatId: string;
  readonly senderId: string;
  readonly replyToMessageId: string | null;
  readonly expiresAt: Date | null;
}

/** Payload-specific builder invoked after the shared guards have passed. */
export type MessageInputBuilder = (
  prepared: PreparedMessageSend,
) => CreateMessageInput | Promise<CreateMessageInput>;

/** Text payload accepted when sending a message. */
export interface CoordinatorTextInput {
  readonly body: string;
  readonly replyToMessageId?: string | undefined;
}

/**
 * Owns the common send pipeline: guards, persistence, mention indexing,
 * notification fan-out, and draft cleanup. MessageService supplies only the
 * payload-specific parts (text or media), so guard order cannot drift between
 * the text, ready-media, and upload paths.
 */
@injectable()
export class MessageSendCoordinator {
  constructor(
    @inject(MESSAGES_TYPES.MessageRepository) private readonly messages: MessageRepository,
    @inject(MESSAGES_TYPES.ChatRepository) private readonly chats: ChatRepository,
    @inject(MESSAGES_TYPES.MessagingPolicy) private readonly policy: MessagingPolicy,
    @inject(MESSAGES_TYPES.ChatPermissionService)
    private readonly permissions: ChatPermissionService,
    @inject(MESSAGES_TYPES.ChatMemberRepository) private readonly members: ChatMemberRepository,
    @inject(MESSAGES_TYPES.DraftService) private readonly drafts: DraftService,
    @inject(MESSAGES_TYPES.MentionService) private readonly mentions: MentionService,
    @inject(CORE_TYPES.NotificationPublisher)
    private readonly notifications: NotificationPublisher,
    @inject(CORE_TYPES.Logger) private readonly logger: Logger,
    @inject(MESSAGES_TYPES.SelfDestructTimer) private readonly timer: SelfDestructTimer,
  ) {}

  async sendText(
    senderId: string,
    chatId: string,
    input: CoordinatorTextInput,
  ): Promise<MessageRecord> {
    const prepared = await this.prepare(senderId, chatId, input.replyToMessageId);

    return this.finish(
      prepared,
      await this.messages.create({
        chatId,
        senderId,
        body: input.body,
        type: 'text',
        replyToMessageId: prepared.replyToMessageId,
        expiresAt: prepared.expiresAt,
      }),
    );
  }

  async sendMedia(
    senderId: string,
    chatId: string,
    replyToMessageId: string | undefined,
    build: MessageInputBuilder,
  ): Promise<MessageRecord> {
    const prepared = await this.prepare(senderId, chatId, replyToMessageId);

    return this.finish(prepared, await this.messages.create(await build(prepared)));
  }

  async prepare(
    senderId: string,
    chatId: string,
    replyToMessageId?: string | undefined,
  ): Promise<PreparedMessageSend> {
    // Secret chats carry ciphertext only, so no ordinary text or reply is allowed.
    await this.rejectSecretChat(chatId);
    await this.policy.requireMember(chatId, senderId);
    await this.permissions.assertCanPost(chatId, senderId, replyToMessageId ?? null);
    await this.policy.assertChatUnblocked(chatId, senderId);

    if (replyToMessageId !== undefined) {
      const target = await this.messages.findById(chatId, replyToMessageId);

      if (!target) {
        throw new BadRequestException('Reply target must belong to this chat');
      }
    }

    return {
      chatId,
      senderId,
      replyToMessageId: replyToMessageId ?? null,
      expiresAt: await this.expiryFor(chatId, senderId),
    };
  }

  /** Reuses the send-path secret-chat guard for non-send message mutations. */
  async assertNotSecret(chatId: string): Promise<void> {
    await this.rejectSecretChat(chatId);
  }

  /** Ensures ciphertext sends only target a secret chat. */
  async assertSecret(chatId: string): Promise<void> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type !== 'secret') {
      throw new E2eeNotAllowedException('Ciphertext may only be sent to a secret chat');
    }
  }

  /** Resolves the sender's current preset at the time of the write. */
  async expiryFor(chatId: string, senderId: string): Promise<Date | null> {
    const membership = await this.members.find(chatId, senderId);

    return this.timer.expiryFor(membership?.selfDestructPreset ?? null);
  }

  async finish(prepared: PreparedMessageSend, created: MessageRecord): Promise<MessageRecord> {
    const mentionedUserIds = await this.syncMentions(created);

    await this.publishMessageEvents(prepared.chatId, created, prepared.senderId, mentionedUserIds);
    await this.clearDraftAfterSend(prepared.chatId, prepared.senderId);

    return created;
  }

  /** Mention indexing is best effort: never fail a message that was stored. */
  async syncMentions(message: MessageRecord): Promise<string[]> {
    if (message.type !== 'text' || message.body === null) {
      return [];
    }

    try {
      return await this.mentions.sync(message.chatId, message.id, message.body);
    } catch (error) {
      this.logger.warn(
        { err: error, chatId: message.chatId, messageId: message.id },
        'Failed to sync mentions',
      );

      return [];
    }
  }

  private async publishMessageEvents(
    chatId: string,
    message: MessageRecord,
    senderId: string,
    mentionedUserIds: readonly string[],
  ): Promise<void> {
    const common = {
      chatId,
      messageId: message.id,
      senderId,
    };

    await this.publish({
      type: 'message_created',
      ...common,
      occurredAt: new Date().toISOString(),
    });

    if (message.replyToMessageId !== null) {
      await this.publish({
        type: 'message_reply',
        ...common,
        replyToMessageId: message.replyToMessageId,
        occurredAt: new Date().toISOString(),
      });
    }

    if (mentionedUserIds.length > 0) {
      await this.publish({
        type: 'mention_created',
        ...common,
        mentionedUserIds: [...mentionedUserIds],
        occurredAt: new Date().toISOString(),
      });
    }
  }

  /** Notification fan-out is best effort: never fail a message that was stored. */
  private async publish(event: NotificationEvent): Promise<void> {
    try {
      await this.notifications.publish(event);
    } catch (error) {
      this.logger.warn(
        { err: error, chatId: event.chatId, messageId: event.messageId, type: event.type },
        'Failed to publish notification event',
      );
    }
  }

  /** A stale draft is recoverable; a failed send is not. Never fail a send for this. */
  private async clearDraftAfterSend(chatId: string, senderId: string): Promise<void> {
    try {
      await this.drafts.clearOnSend(chatId, senderId);
    } catch (error) {
      this.logger.warn(
        { err: error, chatId, userId: senderId },
        'Failed to clear message draft after send',
      );
    }
  }

  private async rejectSecretChat(chatId: string): Promise<void> {
    const chat = await this.chats.findById(chatId);

    if (chat?.type === 'secret') {
      throw new E2eeNotAllowedException();
    }
  }
}
