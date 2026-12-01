export type {
  NotificationPlatform,
  WebPushSubscription,
  NotificationTarget,
} from "./domain/notifications";

export type { CreateTargetInput, TargetParamsInput } from "./contract/inputs";

export { createTargetInputSchema, targetParamsInputSchema } from "./contract/inputs";

export { webPushSubscriptionDtoSchema, targetDtoSchema } from "./contract/dto";

export { createTargetAction, listTargetsAction, revokeTargetAction } from "./actions/targets";

export { useNotificationTargets, useNotificationTargetActions } from "./client/use-notifications";
