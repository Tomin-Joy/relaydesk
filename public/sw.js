/* RelayDesk service worker: shows push notifications and handles taps / action buttons. No caching. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "RelayDesk", body: event.data ? event.data.text() : "" };
  }
  const isQuestion = data.kind === "request";
  const options = {
    body: data.body || "",
    tag: data.tag || undefined,
    renotify: true,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    requireInteraction: isQuestion,
    vibrate: isQuestion ? [120, 60, 120] : [60],
    data: { url: data.url || "/", requestId: data.requestId || null },
    actions: [],
  };
  if (isQuestion && Array.isArray(data.options) && data.requestId) {
    options.actions = data.options.slice(0, 3).map((o) => ({ action: "answer:" + o, title: o }));
  }
  event.waitUntil(self.registration.showNotification(data.title || "RelayDesk", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = data.url || "/";
  if (event.action && event.action.indexOf("answer:") === 0 && data.requestId) {
    const choice = event.action.slice("answer:".length);
    event.waitUntil(
      fetch("/api/requests/" + data.requestId + "/answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ choice }),
      })
        .then((res) => {
          if (!res.ok) return openUrl(url);
          return self.registration.showNotification("Answer sent", {
            body: choice,
            tag: "answer-" + data.requestId,
            icon: "/icons/icon-192.png",
            badge: "/icons/badge-96.png",
            data: { url },
          });
        })
        .catch(() => openUrl(url)),
    );
    return;
  }
  event.waitUntil(openUrl(url));
});

function openUrl(url) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const client of list) {
      if ("focus" in client) {
        return client.focus().then((c) => (c && "navigate" in c ? c.navigate(url).catch(() => c) : c));
      }
    }
    return self.clients.openWindow(url);
  });
}
