self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }

  const title =
    data.type === "mention_created"
      ? "New mention"
      : data.type === "message_reply"
        ? "New reply"
        : "New message";

  event.waitUntil(
    self.registration.showNotification(title, {
      body: "Open the app to view the update.",
      data: {
        type: data.type ?? null,
        chatId: data.chatId ?? null,
        messageId: data.messageId ?? null,
      },
      tag: data.messageId ? `message:${data.messageId}` : undefined,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow("/");
      return undefined;
    }),
  );
});
