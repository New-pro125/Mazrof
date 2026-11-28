/** The persisted half of a group or channel invite: no raw token is ever stored. */
export class ChatInviteRecord {
  constructor(
    readonly chatId: string,
    readonly tokenHash: string,
    readonly tokenHint: string,
    readonly createdById: string | null,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {}
}

export interface GeneratedChatInviteToken {
  readonly token: string;
  readonly tokenHash: string;
  readonly tokenHint: string;
}
