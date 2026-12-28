import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

interface PrecacheEntry {
  url: string;
  revision?: string | null;
}

interface SWNotificationData {
  actionUrl?: string;
  FCM_MSG?: {
    data?: { actionUrl?: string };
    notification?: { click_action?: string };
  };
}

interface SWPushEvent extends Event {
  data?: {
    json: () => unknown;
    text: () => string;
  };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SWNotificationClickEvent extends Event {
  notification: Notification & { data?: SWNotificationData };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SWExtendableEvent extends Event {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SWWindowClient {
  url: string;
  focus: () => Promise<SWWindowClient>;
  navigate?: (url: string) => Promise<SWWindowClient | null>;
}

interface SWScope {
  __WB_MANIFEST: Array<string | PrecacheEntry>;
  location: Location;
  registration: ServiceWorkerRegistration;
  skipWaiting: () => Promise<void>;
  clients: {
    claim: () => Promise<void>;
    matchAll: (options?: { type?: 'window' | 'worker' | 'sharedworker' | 'all'; includeUncontrolled?: boolean }) => Promise<SWWindowClient[]>;
    openWindow: (url: string) => Promise<SWWindowClient | null>;
  };
  addEventListener: (type: string, listener: (event: Event) => void) => void;
}

const sw = globalThis as unknown as SWScope;

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SWScope).__WB_MANIFEST || []);

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  })
);

registerRoute(
  new NavigationRoute(
    async ({ request }) => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          return response;
        }
        const cached = await caches.match('/index.html');
        return cached || response;
      } catch {
        const cached = await caches.match('/index.html');
        if (cached) return cached;
        const offline = await caches.match('/offline.html');
        return offline || Response.error();
      }
    },
    {
      denylist: [/^\/api\//, /^\/firebase-messaging-sw\.js/],
    }
  )
);

sw.addEventListener('install', (event) => {
  (event as SWExtendableEvent).waitUntil(sw.skipWaiting());
});

sw.addEventListener('activate', (event) => {
  (event as SWExtendableEvent).waitUntil(sw.clients.claim());
});

function resolveSameOriginUrl(rawUrl: unknown): string {
  const fallback = new URL('/notifications', sw.location.origin).href;
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return fallback;
  try {
    const resolved = new URL(rawUrl.trim(), sw.location.origin);
    if (resolved.origin === sw.location.origin) {
      return resolved.href;
    }
  } catch {
    // ignore malformed URL
  }
  return fallback;
}

sw.addEventListener('push', (event) => {
  const pushEvent = event as SWPushEvent;
  if (!pushEvent.data) return;

  let payload: Record<string, unknown> = {};
  try {
    const parsed = pushEvent.data.json();
    if (parsed && typeof parsed === 'object') {
      payload = parsed as Record<string, unknown>;
    }
  } catch {
    const text = pushEvent.data.text();
    if (text) {
      payload = { body: text };
    }
  }

  const notif = (payload.notification && typeof payload.notification === 'object'
    ? payload.notification
    : {}) as Record<string, unknown>;
  const data = (payload.data && typeof payload.data === 'object'
    ? payload.data
    : {}) as Record<string, unknown>;

  const title = String(notif.title || data.title || payload.title || 'YardPlug');
  const body = String(notif.body || data.body || payload.body || 'You have a new update on YardPlug.');
  const actionUrl = String(data.actionUrl || notif.click_action || payload.actionUrl || '/notifications');
  const tag = String(data.notificationId || data.sourceEventId || payload.tag || 'yardplug-alert');

  pushEvent.waitUntil(
    sw.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: true,
      data: { actionUrl },
    } as NotificationOptions & { renotify?: boolean })
  );
});

sw.addEventListener('notificationclick', (event) => {
  const clickEvent = event as SWNotificationClickEvent;
  clickEvent.notification.close();

  const notifData = clickEvent.notification?.data;
  const rawUrl =
    notifData?.actionUrl ||
    notifData?.FCM_MSG?.data?.actionUrl ||
    notifData?.FCM_MSG?.notification?.click_action ||
    '/notifications';

  const targetUrl = resolveSameOriginUrl(rawUrl);

  clickEvent.waitUntil(
    sw.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client && typeof client.navigate === 'function') {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      return sw.clients.openWindow(targetUrl);
    })
  );
});
