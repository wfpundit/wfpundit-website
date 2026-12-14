/* WF Pundit admin visitor push notifications */
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}

  const title = String(data.title || "WF Pundit").slice(0, 90);
  const options = {
    body: String(data.body || "There is a new update from WF Pundit.").slice(0, 220),
    icon: "/assets/wf-pundit-notification.svg",
    badge: "/assets/wf-pundit-notification.svg",
    tag: String(data.tag || "wf-pundit-new-visitor"),
    renotify: true,
    // Request the device/browser's normal notification sound; OS and browser settings still control playback.
    silent: false,
    vibrate: [120, 70, 120],
    timestamp: Date.now(),
    dir: "auto",
    lang: "en-GB",
    actions: String(data.url || "").startsWith("/admin.html")
      ? [{ action: "view-analytics", title: "View analytics" }]
      : [{ action: "open-story", title: "Read story" }],
    data: { url: String(data.url || "/admin.html#visitorAnalyticsPanel").slice(0, 300) }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const raw = event.notification.data && event.notification.data.url || "/admin.html#visitorAnalyticsPanel";
  const target = new URL(raw, self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    const clientsList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clientsList) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        if (client.navigate) await client.navigate(target.href);
        return;
      }
    }
    await self.clients.openWindow(target.href);
  })());
});
