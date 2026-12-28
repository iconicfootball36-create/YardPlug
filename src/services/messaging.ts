import { getMessaging, getToken, isSupported, onMessage, MessagePayload } from 'firebase/messaging';
import { app, firebaseConfigured, publicFirebaseConfig } from '../lib/firebase';
import { NotificationPreferences } from '../types/marketplace';

export type PushSupportReason =
  | 'supported'
  | 'no-browser-api'
  | 'ios-needs-homescreen'
  | 'insecure-context'
  | 'unsupported-messaging';

export interface PushCapability {
  supported: boolean;
  reason: PushSupportReason;
  permission: NotificationPermission | 'unsupported';
  vapidConfigured: boolean;
  isStandalone: boolean;
  isIos: boolean;
  isEmbedded: boolean;
}

const MESSAGING_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function detectDevicePlatform(): { platform: string; browser: string } {
  if (typeof navigator === 'undefined') {
    return { platform: 'Web', browser: 'Unknown' };
  }
  const ua = navigator.userAgent;
  let platform = 'Desktop Web';
  if (/iPhone|iPad|iPod/i.test(ua)) platform = 'iOS PWA';
  else if (/Android/i.test(ua)) platform = 'Android Web';
  else if (/Mac OS X/i.test(ua)) platform = 'macOS Web';
  else if (/Windows/i.test(ua)) platform = 'Windows Web';
  else if (/Linux/i.test(ua)) platform = 'Linux Web';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  return { platform, browser };
}

function getSanitizedVapidKey(): string {
  const raw = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) || '';
  return raw.trim().replace(/^["']|["']$/g, '');
}

export async function checkPushCapability(): Promise<PushCapability> {
  const vapidKey = getSanitizedVapidKey();
  const vapidConfigured = vapidKey.length > 20;

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      reason: 'no-browser-api',
      permission: 'unsupported',
      vapidConfigured,
      isStandalone: false,
      isIos: false,
      isEmbedded: false,
    };
  }

  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (/MacIntel/i.test(navigator.platform) && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const isEmbedded = isInIframe();

  if (!window.isSecureContext) {
    return {
      supported: false,
      reason: 'insecure-context',
      permission: 'unsupported',
      vapidConfigured,
      isStandalone,
      isIos,
      isEmbedded,
    };
  }

  if (isIos && !isStandalone) {
    return {
      supported: false,
      reason: 'ios-needs-homescreen',
      permission: 'Notification' in window ? Notification.permission : 'unsupported',
      vapidConfigured,
      isStandalone,
      isIos,
      isEmbedded,
    };
  }

  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    return {
      supported: false,
      reason: 'no-browser-api',
      permission: 'unsupported',
      vapidConfigured,
      isStandalone,
      isIos,
      isEmbedded,
    };
  }

  try {
    const fcmSupported = await isSupported();
    if (!fcmSupported) {
      return {
        supported: false,
        reason: 'unsupported-messaging',
        permission: Notification.permission,
        vapidConfigured,
        isStandalone,
        isIos,
        isEmbedded,
      };
    }
  } catch {
    return {
      supported: false,
      reason: 'unsupported-messaging',
      permission: Notification.permission,
      vapidConfigured,
      isStandalone,
      isIos,
      isEmbedded,
    };
  }

  return {
    supported: true,
    reason: 'supported',
    permission: Notification.permission,
    vapidConfigured,
    isStandalone,
    isIos,
    isEmbedded,
  };
}

export async function registerMessagingServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !firebaseConfigured) {
    return null;
  }
  const params = new URLSearchParams({
    apiKey: publicFirebaseConfig.apiKey || '',
    projectId: publicFirebaseConfig.projectId || '',
    messagingSenderId: (publicFirebaseConfig as { messagingSenderId?: string }).messagingSenderId || '',
    appId: publicFirebaseConfig.appId || '',
  });
  return navigator.serviceWorker.register(`/firebase-messaging-sw.js?${params.toString()}`, {
    scope: MESSAGING_SW_SCOPE,
  });
}

export interface PushRequestResult {
  ok: boolean;
  token?: string;
  permission: NotificationPermission | 'unsupported';
  message: string;
}

async function waitForServiceWorkerActive(reg: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (reg.active?.state === 'activated') return reg;
  const sw = reg.installing || reg.waiting;
  if (!sw) return reg;
  await new Promise<void>((resolve) => {
    const done = () => {
      if (sw.state === 'activated' || sw.state === 'redundant') {
        sw.removeEventListener('statechange', done);
        resolve();
      }
    };
    sw.addEventListener('statechange', done);
    // Safety timeout so UI never hangs indefinitely
    window.setTimeout(() => {
      sw.removeEventListener('statechange', done);
      resolve();
    }, 5000);
  });
  return reg;
}

export async function syncExistingPushRegistration(): Promise<{
  ok: boolean;
  token?: string;
  permission: NotificationPermission | 'unsupported';
}> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return { ok: false, permission: 'unsupported' };
  }

  // Always keep the messaging service worker registered when supported
  const rawReg = await registerMessagingServiceWorker().catch(() => null);
  const permission: NotificationPermission | 'unsupported' =
    'Notification' in window ? Notification.permission : 'unsupported';

  if (permission !== 'granted') {
    return { ok: false, permission };
  }

  const vapidKey = getSanitizedVapidKey();
  if (!vapidKey || !firebaseConfigured) {
    return { ok: false, permission };
  }

  try {
    const supported = await isSupported();
    if (!supported) return { ok: false, permission };
    const registration = rawReg ? await waitForServiceWorkerActive(rawReg) : undefined;
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    if (!token) return { ok: false, permission };
    return { ok: true, token, permission };
  } catch {
    return { ok: false, permission };
  }
}

export async function requestPushPermissionAndGetToken(): Promise<PushRequestResult> {
  const cap = await checkPushCapability();
  if (!cap.supported) {
    if (cap.reason === 'ios-needs-homescreen') {
      return {
        ok: false,
        permission: cap.permission,
        message: 'On iPhone/iPad, tap Share → Add to Home Screen first, then enable notifications from the installed YardPlug app.',
      };
    }
    return {
      ok: false,
      permission: cap.permission,
      message: 'Web Push notifications are not supported in this browser context. You will still receive real-time in-app alerts.',
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      message:
        permission === 'denied'
          ? 'Notifications are blocked in your browser settings. You can re-enable them anytime in site permissions.'
          : 'Notification permission was dismissed. You can enable it later in Notification Settings.',
    };
  }

  const rawReg = await registerMessagingServiceWorker().catch(() => null);

  const vapidKey = getSanitizedVapidKey();
  if (!vapidKey) {
    return {
      ok: false,
      permission,
      message:
        'Browser permission granted for open/minimized alerts, but VITE_FIREBASE_VAPID_KEY is not configured yet for push when the app is completely closed.',
    };
  }

  try {
    const registration = rawReg ? await waitForServiceWorkerActive(rawReg) : undefined;
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    if (!token) {
      return {
        ok: false,
        permission,
        message: 'Could not obtain a push token on this device. Try again shortly.',
      };
    }
    return {
      ok: true,
      token,
      permission,
      message: 'Push notifications enabled on this device.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('token-subscribe-failed') ||
      msg.includes('missing required authentication credential') ||
      msg.includes('401')
    ) {
      return {
        ok: false,
        permission,
        message:
          'FCM subscription was rejected (401). In Google Cloud Console for project "ai-studio-applet-webapp-52d4b", enable "FCM Registration API", "Firebase Installations API", and "Firebase Cloud Messaging API", and ensure your Web API key restrictions allow them.',
      };
    }
    return {
      ok: false,
      permission,
      message: msg || 'Failed to register push notifications.',
    };
  }
}

export async function subscribeForegroundMessages(
  onPayload: (payload: MessagePayload) => void
): Promise<(() => void) | null> {
  try {
    const supported = await isSupported();
    if (!supported) return null;
    const messaging = getMessaging(app);
    return onMessage(messaging, onPayload);
  } catch {
    return null;
  }
}

export function isQuietHoursActive(prefs: NotificationPreferences, now = new Date()): boolean {
  if (!prefs.quietHours?.enabled) return false;
  // WAT (Nigeria) is UTC+1
  const hour = (now.getUTCHours() + 1) % 24;
  const { startHour, endHour } = prefs.quietHours;
  if (startHour === endHour) return false;
  if (startHour < endHour) return hour >= startHour && hour < endHour;
  return hour >= startHour || hour < endHour;
}

export async function showDeviceNotification(params: {
  title: string;
  body: string;
  actionUrl?: string;
  tag?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const targetUrl =
    params.actionUrl && params.actionUrl.startsWith('/') && !params.actionUrl.startsWith('//')
      ? params.actionUrl
      : '/notifications';
  const options: NotificationOptions & { renotify?: boolean } = {
    body: params.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: params.tag || 'yardplug-alert',
    renotify: true,
    data: { actionUrl: targetUrl },
  };

  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await navigator.serviceWorker.getRegistration(MESSAGING_SW_SCOPE)) ||
        (await navigator.serviceWorker.ready.catch(() => undefined));
      if (reg?.showNotification) {
        await reg.showNotification(params.title, options);
        return true;
      }
    } catch {
      // Fall through to direct Notification API
    }
  }

  try {
    const notif = new Notification(params.title, options);
    notif.onclick = () => {
      window.focus();
      window.location.assign(targetUrl);
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

