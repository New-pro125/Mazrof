export { useChats, useMessages, useChatActions } from "./client/hooks";
export { useChatStore } from "./client/chat-store";
export { useManagedChats } from "./client/managed-chats";
export type {
  InviteIssue,
  InviteMeta,
  Member,
  MemberRole,
  MuteSetting,
} from "./domain/managed-chat";
export { ChatSyncProvider } from "./client/chat-sync-provider";
export { createPollingTransport } from "./client/polling-transport";
export { displayNameFor, isTombstone, mergeMessages, nextCursorFrom } from "./domain/chat";
export type {
  Chat,
  ChatParticipant,
  ChatType,
  Message,
  MessageDraft,
  MentionInboxItem,
  MentionInboxPage,
  MentionReadResult,
  MessageKind,
  MessageMedia,
  MessageMention,
  MessagePin,
  Paged,
  ReadWatermark,
} from "./domain/chat";
export {
  deleteDraftAction,
  deleteMessageAction,
  editMessageAction,
  forwardMessageAction,
  getDraftAction,
  listChatsAction,
  listMentionsAction,
  listMessagesAction,
  listPinnedMessagesAction,
  markReadAction,
  pinMessageAction,
  readMentionAction,
  readMentionsAction,
  saveDraftAction,
  searchMessagesAction,
  openDirectAction,
  sendMessageAction,
  unpinMessageAction,
} from "./actions/chats";
export { useChatSearch } from "./client/use-chat-search";
export { useDraftSync } from "./client/use-draft";
export { useMentions } from "./client/use-mentions";
export type { MentionsController, MentionsStatus } from "./client/use-mentions";
export type { ChatSearchStatus } from "./domain/message-presentation";
export type { ManagedChatViewerRole } from "./domain/managed-chat";
export { chatIdDtoSchema } from "./contract/chat.dto";
export { memberRefSchema, tokenInputSchema } from "./contract/managed-chat.inputs";
export {
  compressMedia,
  compressImage,
  convertFileToImageVideo,
  KnowFileType,
} from "./client/input-message-media";
export { ChatSearchResults } from "./ui/components/chat-search-results";
export { MessageText } from "./ui/components/message/message-text";
export { MessageCreatedAt } from "./ui/components/message/message-created-at";
export { MessageImage } from "./ui/components/message/message-image";
export { MessageVideo } from "./ui/components/message/message-video";
export { MessageFile } from "./ui/components/message/message-file";
export { VoiceMessage } from "./ui/components/message/voice-message";
export { MessageLoading } from "./ui/components/message/message-loading";
export { ChatMessage } from "./ui/containers/message/message";
export { MessageDialog } from "./ui/containers/message/message-dialog";
export { DeleteMessage } from "./ui/containers/message/delete-message";
export { EditMessage } from "./ui/containers/message/edit-message";
export { ForwardMessage } from "./ui/containers/message/forward-message";
export { PinMessage } from "./ui/containers/message/pin-message";
export { PinnedMessage } from "./ui/containers/message/pinned-message";
export { MessageContext, useMessageContext } from "./client/message-provider";
export { Stickers, Gifs } from "./client/stickers-data";
export { presentationalFields } from "./domain/message-presentation";
export type { MessageType } from "./domain/message";
export type {
  InputMessageStore,
  ShowFileOptions,
  isRecordingOption,
  ShowSideBar,
  FileInfo,
  FileInput,
  OpenAlert,
  isMaxSizeError,
  StickersGifsArray,
  StickerGif,
} from "./domain/input-message";
export {
  useInputTextMessage,
  useShowFileOptions,
  useIsRecording,
  useShowSideBar,
  useFileInfo,
  useFileInput,
  useOpenAlert,
  useIsMaxSizeError,
  useStickersGifs,
} from "./client/input-message-store";
// Leaf input-message exports first: composite containers and other feature
// barrels consume these while this barrel is still being evaluated.
export { InputMessageButtons } from "./ui/containers/input-message/input-message-buttons";
export { AttachFiles } from "./ui/containers/input-message/attach-files";
export { Emoji } from "./ui/containers/input-message/emoji";
export { EmojiStickersGif } from "./ui/containers/input-message/emoji-stickers-gif";
export { StickersGifs } from "./ui/containers/input-message/stickers-gifs";
export { UploadFilesOption } from "./ui/containers/input-message/upload-file-options";
export { VoiceNoteHandler } from "./ui/containers/input-message/voice-note-handler";
export { ShowUploadedFiles } from "./ui/containers/input-message/show-uploaded-files";
export { UploadingAlert } from "./ui/containers/input-message/uploading-alert";
export { InputMessage } from "./ui/containers/input-message/input-message";
export { ChatLayout } from "./ui/containers/chat-layout";
export { MentionsPanel } from "./ui/containers/mentions-panel";
export { SelfDestructDialog } from "./ui/containers/self-destruct-dialog";
export { ManagedComposer } from "./ui/containers/managed-composer";
export { InfoChatBar, type InfoChatBarSearchProps } from "./ui/containers/info-chat-bar";

// Export the room shells last: they are the entry points that pull in other
// feature barrels, so their dependencies must already be initialized.
export { ChatRoom, type ChatRoomProps } from "./ui/containers/chat-room";
export type { ManagedMenuSlotProps, ManagedChatMenuSlot } from "./ui/containers/chat-room";
export { ManagedChatRoom } from "./ui/containers/managed-chat-room";
