/* eslint-disable no-undef */
/**
 * YardPlug Firebase Cloud Messaging Service Worker
 *
 * Setup:
 * 1. In Firebase Console -> Project Settings -> General, copy your public Web App config.
 * 2. In Cloud Messaging -> Web Push certificates, generate a VAPID key pair.
 * 3. Replace the placeholder values below ONLY if serving outside Vite config injection,
 *    OR pass config query params during registration (implemented in src/services/messaging.ts).
 *
 * Never put any private server key or VAPID private key in this file.
 */
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

const params = new URL(self.location.href).searchParams;
const apiKey = params.get('apiKey');
const projectId = params.get('projectId');
const messagingSenderId = params.get('messagingSenderId');
const appId = params.get('appId');

if (apiKey && projectId && messagingSenderId && appId) {
  firebase.initializeApp({ apiKey, projectId, messagingSenderId, appId });
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const title = payload?.notification?.title || payload?.data?.title || 'YardPlug';
    const body = payload?.notification?.body || payload?.data?.body || 'You have a new update on YardPlug.';
    const actionUrl = payload?.data?.actionUrl || '/notifications';

    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload?.data?.sourceEventId || 'yardplug-alert',
      data: { actionUrl },
    });
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.actionUrl || '/notifications';
  let targetUrl = new URL('/notifications', self.location.origin).href;
  try {
    const resolved = new URL(rawUrl, self.location.origin);
    if (resolved.origin === self.location.origin) {
      targetUrl = resolved.href;
    }
  } catch {
    // fallback to /notifications
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
