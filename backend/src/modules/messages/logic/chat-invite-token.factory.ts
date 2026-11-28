import { createHash, randomBytes } from 'node:crypto';
import { injectable } from 'inversify';
import type { GeneratedChatInviteToken } from '@/modules/messages/logic/entities/chat-invite-record.js';

/** Creates opaque invite tokens and their one-way lookup digest. */
@injectable()
export class ChatInviteTokenFactory {
  generate(): GeneratedChatInviteToken {
    const token = randomBytes(24).toString('base64url');

    return {
      token,
      tokenHash: this.hash(token),
      tokenHint: token.slice(-4),
    };
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
