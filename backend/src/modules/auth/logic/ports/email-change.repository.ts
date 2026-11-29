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

export interface EmailChangeRepository {
  findActive(userId: string): Promise<EmailChangeRecord | null>;
  /** Creation time of the most recent request, used for the resend cooldown. */
  lastCreatedAt(userId: string): Promise<Date | null>;
  /** Invalidates active rows and inserts a new one; returns its expiry. */
  issue(input: IssueEmailChangeInput): Promise<Date>;
  incrementAttempts(id: string, maxAttempts: number): Promise<boolean>;
  commit(
    id: string,
    input: {
      email: string;
      verifiedAt: Date;
      sessionVersion: number;
    },
  ): Promise<boolean>;
}
