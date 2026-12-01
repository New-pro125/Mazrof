export type NotificationPlatform = "web" | "ios" | "android" | "custom";

export type WebPushSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type NotificationTarget = {
  id: string;
  platform: NotificationPlatform;
  handleHash: string;
  handleHint: string;
  label: string | null;
  createdAt: string;
  updatedAt: string;
};

export type NotificationCapabilities = {
  enabled: boolean;
  provider: "webpush" | "logging";
  webPush: { vapidPublicKey: string } | null;
};
