export class NotificationTargetRecord {
  constructor(
    readonly id: string,
    readonly userId: string,
    readonly platform: 'web' | 'ios' | 'android' | 'custom',
    readonly handleCiphertext: string,
    readonly handleIv: string,
    readonly handleAuthTag: string,
    readonly handleHash: string,
    readonly handleHint: string,
    readonly label: string | null,
    readonly createdAt: Date,
    readonly updatedAt: Date,
  ) {}
}
