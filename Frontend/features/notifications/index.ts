export type {
  NotificationCapabilities,
  NotificationPlatform,
  NotificationTarget,
  WebPushSubscription,
} from "./domain/notifications";

export type { CreateTargetInput, TargetParamsInput } from "./contract/inputs";

export { createTargetInputSchema, targetParamsInputSchema } from "./contract/inputs";

export {
  notificationCapabilitiesDtoSchema,
  targetDtoSchema,
  webPushSubscriptionDtoSchema,
} from "./contract/dto";

export {
  createTargetAction,
  getCapabilitiesAction,
  listTargetsAction,
  revokeTargetAction,
} from "./actions/targets";

export { useNotificationTargets, useNotificationTargetActions } from "./client/use-notifications";

export {
  disableWebPush,
  enableWebPush,
  getStoredWebPushTargetId,
  isWebPushSupported,
} from "./client/web-push";

export { NotificationOptInPrompt } from "./ui/containers/notification-opt-in-prompt";
