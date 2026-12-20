/* Web Push service worker (web/TG). Регистрируется только при включённом web push
 * (VITE_WEB_PUSH_PUBLIC_KEY + привязанное облако). Старый public/sw.js продолжает
 * самоудаляться и этому воркеру не мешает. */
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { title: 'Напоминание', body: event.data ? String(event.data.text()) : '' };
  }
  const title = String(payload.title || 'Напоминание').slice(0, 120);
  const body = String(payload.body || '').slice(0, 200);
  const tag = String(payload.tag || payload.key || '').slice(0, 120) || undefined;
  const url = typeof payload.url === 'string' ? payload.url : '/';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      data: { url },
      renotify: false,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = typeof data.url === 'string' ? data.url : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
      return undefined;
    }),
  );
});
