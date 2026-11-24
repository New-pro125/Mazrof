export const NOTIFICATION_TYPES = {
  RequestScope: Symbol.for('Notifications.RequestScope'),
  NotificationTargetRepository: Symbol.for('Notifications.TargetRepository'),
  NotificationOutboxRepository: Symbol.for('Notifications.OutboxRepository'),
  NotificationDeliveryQueue: Symbol.for('Notifications.DeliveryQueue'),
  NotificationTargetCipher: Symbol.for('Notifications.TargetCipher'),
  WebPushSubscriptionCodec: Symbol.for('Notifications.WebPushSubscriptionCodec'),
  NotificationTargetService: Symbol.for('Notifications.TargetService'),
  NotificationPublisherService: Symbol.for('Notifications.PublisherService'),
  NotificationDeliveryWorker: Symbol.for('Notifications.DeliveryWorker'),
  NotificationReconciler: Symbol.for('Notifications.Reconciler'),
  NotificationTargetController: Symbol.for('Notifications.TargetController'),
  NotificationsRouter: Symbol.for('Notifications.Router'),
} as const;
