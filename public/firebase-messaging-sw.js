/* eslint-disable no-undef */
/**
 * YardPlug Firebase Cloud Messaging Service Worker
 *
 * Handles FCM background push notifications when YardPlug is minimized or completely closed.
 * Public Firebase config query params are passed during registration in src/services/messaging.ts.
 * Never put any private server key or VAPID private key in this file.
 */
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js');

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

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
    const actionUrl = payload?.data?.actionUrl || payload?.fcmOptions?.link || '/notifications';
    const tag = payload?.data?.notificationId || payload?.data?.sourceEventId || 'yardplug-alert';

    return self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: true,
      data: { actionUrl },
    });
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const notifData = event.notification?.data || {};
  const rawUrl =
    notifData.actionUrl ||
    notifData.FCM_MSG?.data?.actionUrl ||
    notifData.FCM_MSG?.notification?.click_action ||
    '/notifications';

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
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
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
