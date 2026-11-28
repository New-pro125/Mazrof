export interface NotificationRecipientReader {
  listActiveUserIds(chatId: string): Promise<string[]>;
}
