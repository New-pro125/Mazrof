export interface EmailChangeRecord {
  readonly id: string;
  readonly userId: string;
  readonly email: string;
  readonly codeHash: string;
  readonly expiresAt: Date;
  readonly attempts: number;
}

export interface IssueEmailChangeInput {
  readonly userId: string;
  readonly email: string;
  readonly codeHash: string;
  readonly ttlSeconds: number;
  readonly requestedIp: string | null;
}

export interface CommitEmailChangeInput {
  readonly email: string;
  readonly verifiedAt: Date;
  readonly sessionVersion: number;
  /**
   * Refresh-token revocation that must succeed with the commit; otherwise the
   * whole email change is rolled back.
   */
  readonly revokeRefreshTokens: {
    readonly reason: string;
    readonly revokedAt: Date;
  };
}

export interface EmailChangeRepository {
  findActive(userId: string): Promise<EmailChangeRecord | null>;
  /** Creation time of the most recent request, used for the resend cooldown. */
  lastCreatedAt(userId: string): Promise<Date | null>;
  /** Invalidates active rows and inserts a new one; returns its expiry. */
  issue(input: IssueEmailChangeInput): Promise<Date>;
  incrementAttempts(id: string, maxAttempts: number): Promise<boolean>;
  /** Updates the user, consumes the request, and revokes tokens atomically. */
  commit(id: string, input: CommitEmailChangeInput): Promise<boolean>;
}
