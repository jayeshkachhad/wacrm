// WACRM Web Push Service Worker
// Handles background push events, vibration cadence, lock-screen retention,
// and navigation when a notification is clicked.

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch (e) {
    payload = {
      title: 'New WhatsApp Message',
      body: event.data.text(),
    };
  }

  const title = payload.title || 'New WhatsApp Message';
  const conversationId = payload.conversationId || '';
  const url = payload.url || (conversationId ? `/inbox?c=${encodeURIComponent(conversationId)}` : '/inbox');

  const options = {
    body: payload.body || 'You have a new message from a customer.',
    icon: payload.icon || '/icon',
    badge: payload.badge || '/icon',
    tag: conversationId ? `wacrm-conv-${conversationId}` : 'wacrm-message',
    renotify: true,
    requireInteraction: true,
    vibrate: [600, 200, 600, 200, 600, 200, 1000],
    data: {
      url,
      conversationId,
    },
    actions: [
      {
        action: 'open',
        title: 'Open Chat',
      },
    ],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/inbox';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        // Check if there is already an open window
        for (const client of windowClients) {
          if ('focus' in client) {
            if ('navigate' in client && targetUrl) {
              client.navigate(targetUrl);
            }
            return client.focus();
          }
        }
        // If not, open a new window
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
