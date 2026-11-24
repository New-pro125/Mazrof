export interface NotificationMuteReader {
  isMuted(userId: string, chatId: string, at: Date): Promise<boolean>;
}
