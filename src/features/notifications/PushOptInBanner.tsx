import React, { useState } from 'react';
import { BellRing, Info, Smartphone } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';

interface PushOptInBannerProps {
  compact?: boolean;
}

export const PushOptInBanner: React.FC<PushOptInBannerProps> = ({ compact = false }) => {
  const {
    pushCapability,
    deviceTokens,
    enablePushOnThisDevice,
    refreshPushCapability,
    sendTestNotification,
  } = useMarketplace();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!pushCapability) return null;

  const hasActiveDevice = deviceTokens.some((t) => t.isActive);

  // Hide only when permission is granted, VAPID is configured, supported, AND at least one device token is active
  if (
    pushCapability.permission === 'granted' &&
    pushCapability.vapidConfigured &&
    pushCapability.supported &&
    hasActiveDevice
  ) {
    return null;
  }

  const handleEnable = async () => {
    setBusy(true);
    setFeedback(null);
    const res = await enablePushOnThisDevice();
    setFeedback(res.message);
    setBusy(false);
  };

  if (pushCapability.reason === 'ios-needs-homescreen') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
        <div className="w-10 h-10 rounded-xl bg-[#2457D6]/10 text-[#2457D6] flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5" />
        </div>
        <div className="space-y-1 text-sm">
          <p className="font-bold text-[#172C35]">Install YardPlug for iPhone alerts</p>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            iOS Web Push works when YardPlug is added to your Home Screen. Tap <strong>Share</strong> in Safari, choose <strong>Add to Home Screen</strong>, then open YardPlug to turn on push alerts.
          </p>
        </div>
      </div>
    );
  }

  if (pushCapability.permission === 'denied') {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Info className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-amber-900 leading-relaxed space-y-1">
            <p>
              <strong>
                {pushCapability.isEmbedded
                  ? 'Push notifications are blocked inside this embedded preview.'
                  : 'Push notifications are blocked in your browser.'}
              </strong>{' '}
              You will still receive real-time in-app alerts here.
            </p>
            <p className="text-xs text-amber-800">
              {pushCapability.isEmbedded
                ? 'Open YardPlug directly in its own browser tab (or install the app) to allow push alerts, as browsers block notification prompts inside embedded previews.'
                : 'Tap the lock/settings icon in your browser address bar → Site settings → Notifications → Allow, then check again.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refreshPushCapability()}
          className="min-h-[38px] px-4 rounded-xl border border-amber-300 bg-white text-xs font-semibold text-amber-900 hover:bg-amber-100/60 whitespace-nowrap shrink-0"
        >
          Check again
        </button>
      </div>
    );
  }

  const grantedNeedsRegistration =
    pushCapability.permission === 'granted' &&
    pushCapability.vapidConfigured &&
    pushCapability.supported &&
    !hasActiveDevice;

  const grantedMissingVapid =
    pushCapability.permission === 'granted' && !pushCapability.vapidConfigured && pushCapability.supported;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#2457D6]/10 text-[#2457D6] flex items-center justify-center shrink-0">
          <BellRing className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#172C35]">
            {grantedNeedsRegistration
              ? 'Register this device for closed-app push'
              : grantedMissingVapid
                ? 'Live in-app & browser alerts are active'
                : 'Get instant order, booking & message alerts'}
          </p>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-600 leading-relaxed">
            {grantedNeedsRegistration
              ? 'Browser permission is granted, but this device is not registered yet. Register now to receive pop-up notifications when YardPlug is closed.'
              : grantedMissingVapid
                ? 'You receive real-time alerts while YardPlug is open or minimized. Background push when the app is completely closed requires VITE_FIREBASE_VAPID_KEY.'
                : pushCapability.supported
                  ? 'Know right away when a seller accepts your order, replies to your message, or confirms your appointment.'
                  : 'This browser does not support Web Push. You will continue receiving real-time in-app notifications.'}
          </p>
          {feedback && (
            <p className="mt-1.5 text-xs font-medium text-[#2457D6]">{feedback}</p>
          )}
        </div>
      </div>
      {pushCapability.supported && (
        grantedMissingVapid ? (
          <button
            type="button"
            onClick={async () => {
              setBusy(true);
              await sendTestNotification();
              setBusy(false);
            }}
            disabled={busy}
            className={`${compact ? 'min-h-[40px] px-4' : 'min-h-[44px] px-5'} rounded-xl border border-slate-200 bg-white text-[#172C35] text-xs sm:text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0`}
          >
            {busy ? 'Sending...' : 'Send test alert'}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleEnable}
            disabled={busy}
            className={`${compact ? 'min-h-[40px] px-4' : 'min-h-[44px] px-5'} rounded-xl bg-[#2457D6] text-white text-xs sm:text-sm font-semibold hover:bg-[#1B46B3] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0`}
          >
            {busy
              ? grantedNeedsRegistration
                ? 'Registering...'
                : 'Enabling...'
              : grantedNeedsRegistration
                ? 'Register this device'
                : 'Enable alerts'}
          </button>
        )
      )}
    </div>
  );
};
