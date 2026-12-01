export type MfaStatus = {
  available: boolean;
  enabled: boolean;
  enrolledAt: string | null;
  recoveryCodesRemaining: number;
};

export type MfaEnrollment = {
  secret: string;
  otpauthUrl: string;
  expiresAt: string;
};
