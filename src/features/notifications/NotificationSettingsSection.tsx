import React, { useState } from 'react';
import { Bell, Mail, MapPin, Moon, RotateCcw, Smartphone, Store, Trash2 } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { NIGERIA_LOCATIONS } from '../../utils/format';
import { formatRelativeTime } from '../../utils/time';
import { PushOptInBanner } from './PushOptInBanner';

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, description, checked, onChange }) => (
  <div className="py-3.5 flex items-center justify-between gap-4">
    <div className="min-w-0">
      <p className="text-sm font-semibold text-[#172C35]">{label}</p>
      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-12 h-7 rounded-full transition-colors shrink-0 ${
        checked ? 'bg-[#2457D6]' : 'bg-slate-300'
      }`}
    >
      <span
        className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

export const NotificationSettingsSection: React.FC = () => {
  const {
    notificationPrefs,
    updateNotificationPreferences,
    resetNotificationPreferences,
    pushCapability,
    enablePushOnThisDevice,
    deviceTokens,
    disableDeviceToken,
    removeDeviceToken,
    userInterests,
    toggleFollowStore,
    toggleFavouriteCategory,
    toggleLocationInterest,
    categories,
    stores,
  } = useMarketplace();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [pushToggleBusy, setPushToggleBusy] = useState(false);
  const [pushStatusFeedback, setPushStatusFeedback] = useState<string | null>(null);

  const followedStores = stores.filter((s) => userInterests.favouriteStores.includes(s.id));
  const activeDeviceCount = deviceTokens.filter((t) => t.isActive).length;

  const handleToggleBrowserPush = async (nextPush: boolean) => {
    setPushStatusFeedback(null);
    await updateNotificationPreferences({
      channels: { ...notificationPrefs.channels, push: nextPush },
    });
    if (!nextPush) return;

    const needsPromptOrRegistration =
      pushCapability?.permission !== 'granted' ||
      (pushCapability?.vapidConfigured && activeDeviceCount === 0);

    if (needsPromptOrRegistration) {
      setPushToggleBusy(true);
      try {
        const res = await enablePushOnThisDevice();
        setPushStatusFeedback(res.message);
      } finally {
        setPushToggleBusy(false);
      }
    }
  };

  return (
    <div className="space-y-5">
      <PushOptInBanner />

      {/* Delivery Channels */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-2">
          <Bell className="w-4 h-4 text-[#2457D6]" />
          <h2 className="text-base font-bold text-[#172C35]">Delivery channels</h2>
        </div>
        <div className="divide-y divide-slate-100">
          <ToggleRow
            label="In-app notifications"
            description="Real-time alerts inside your YardPlug Notification Centre."
            checked={notificationPrefs.channels.inApp}
            onChange={(inApp) =>
              void updateNotificationPreferences({
                channels: { ...notificationPrefs.channels, inApp },
              })
            }
          />
          <ToggleRow
            label={pushToggleBusy ? 'Browser & PWA push notifications (setting up...)' : 'Browser & PWA push notifications'}
            description="Receive alerts even when YardPlug is closed on supported devices."
            checked={notificationPrefs.channels.push}
            onChange={(push) => void handleToggleBrowserPush(push)}
          />
          <ToggleRow
            label="Email summaries"
            description="Transactional order, booking, and vendor review emails when configured by your administrator."
            checked={notificationPrefs.channels.email}
            onChange={(email) =>
              void updateNotificationPreferences({
                channels: { ...notificationPrefs.channels, email },
              })
            }
          />
        </div>
        {pushCapability && (
          <p className="mt-2.5 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
            Push status:{' '}
            <strong className="text-[#172C35]">
              {pushCapability.permission === 'granted'
                ? 'Browser permission allowed'
                : pushCapability.permission === 'denied'
                  ? 'Blocked in browser'
                  : pushCapability.supported
                    ? 'Permission not requested yet'
                    : 'Unsupported in this browser'}
            </strong>
            {' · '}
            <span>{activeDeviceCount} active device{activeDeviceCount === 1 ? '' : 's'}</span>
            {' · '}
            <span>
              {pushCapability.vapidConfigured
                ? activeDeviceCount > 0
                  ? 'Closed-app push ready (requires deployed Cloud Functions).'
                  : 'Tap Enable alerts to register this device for closed-app push.'
                : 'Closed-app push awaits VITE_FIREBASE_VAPID_KEY + deployed Cloud Functions.'}
            </span>
          </p>
        )}
        {pushStatusFeedback && (
          <p className="mt-2 text-xs font-medium text-[#2457D6]">{pushStatusFeedback}</p>
        )}
        <p className="mt-2 text-xs text-slate-500 flex items-center gap-1.5">
          <Mail className="w-3.5 h-3.5 shrink-0" />
          Email delivery activates once backend Cloud Functions are deployed with <code className="bg-slate-100 px-1 rounded">EMAIL_API_KEY</code>.
        </p>
      </div>

      {/* Categories & Marketing Separation */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold text-[#172C35] mb-2">Alert categories</h2>
        <p className="text-xs text-slate-500 mb-3">
          Transactional alerts keep you updated on active orders and bookings. Promotional updates are optional.
        </p>
        <div className="divide-y divide-slate-100">
          <ToggleRow
            label="Orders &amp; payments"
            description="Order acceptance, preparation, pickup readiness, dispatch, and verified payment status."
            checked={notificationPrefs.categories.orders}
            onChange={(orders) =>
              void updateNotificationPreferences({
                categories: { ...notificationPrefs.categories, orders },
              })
            }
          />
          <ToggleRow
            label="Service bookings"
            description="New requests, confirmations, reschedules, and 24-hour / 1-hour appointment reminders."
            checked={notificationPrefs.categories.bookings}
            onChange={(bookings) =>
              void updateNotificationPreferences({
                categories: { ...notificationPrefs.categories, bookings },
              })
            }
          />
          <ToggleRow
            label="Messages"
            description="New buyer-to-seller chat messages (throttled to avoid alert spam)."
            checked={notificationPrefs.categories.messages}
            onChange={(messages) =>
              void updateNotificationPreferences({
                categories: { ...notificationPrefs.categories, messages },
              })
            }
          />
          <ToggleRow
            label="Wishlist &amp; store updates"
            description="Price drops, back-in-stock notices, and new listings from followed stores."
            checked={notificationPrefs.categories.updates}
            onChange={(updates) =>
              void updateNotificationPreferences({
                categories: { ...notificationPrefs.categories, updates },
              })
            }
          />
          <ToggleRow
            label="Marketing &amp; campus announcements"
            description="Official YardPlug promotions, YardPlug Promote updates, and marketplace announcements."
            checked={notificationPrefs.marketingEnabled}
            onChange={(marketingEnabled) =>
              void updateNotificationPreferences({
                marketingEnabled,
                categories: { ...notificationPrefs.categories, promotions: marketingEnabled },
              })
            }
          />
          <ToggleRow
            label="Abandoned cart reminders"
            description="Gentle reminders (1h, 24h, 72h) when items are left in your cart."
            checked={notificationPrefs.abandonedCartEnabled}
            onChange={(abandonedCartEnabled) =>
              void updateNotificationPreferences({ abandonedCartEnabled })
            }
          />
        </div>
      </div>

      {/* Quiet Hours */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Moon className="w-4 h-4 text-[#2457D6]" />
          <h2 className="text-base font-bold text-[#172C35]">Quiet hours (WAT)</h2>
        </div>
        <ToggleRow
          label="Pause non-urgent push alerts"
          description="Urgent order and 1-hour booking alerts still come through. Marketing and reminders wait until morning."
          checked={notificationPrefs.quietHours.enabled}
          onChange={(enabled) =>
            void updateNotificationPreferences({
              quietHours: { ...notificationPrefs.quietHours, enabled },
            })
          }
        />
        {notificationPrefs.quietHours.enabled && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label htmlFor="qh-start" className="block text-xs font-medium text-slate-600 mb-1">
                Start hour
              </label>
              <select
                id="qh-start"
                value={notificationPrefs.quietHours.startHour}
                onChange={(e) =>
                  void updateNotificationPreferences({
                    quietHours: { ...notificationPrefs.quietHours, startHour: Number(e.target.value) },
                  })
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="qh-end" className="block text-xs font-medium text-slate-600 mb-1">
                End hour
              </label>
              <select
                id="qh-end"
                value={notificationPrefs.quietHours.endHour}
                onChange={(e) =>
                  void updateNotificationPreferences({
                    quietHours: { ...notificationPrefs.quietHours, endHour: Number(e.target.value) },
                  })
                }
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>{`${String(h).padStart(2, '0')}:00`}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Followed Stores & Favourite Categories */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Store className="w-4 h-4 text-[#2457D6]" />
            <h2 className="text-base font-bold text-[#172C35]">Followed stores ({followedStores.length})</h2>
          </div>
          {followedStores.length === 0 ? (
            <p className="text-xs sm:text-sm text-slate-500">
              Follow stores on any product or service page to receive new listing alerts.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {followedStores.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#172C35] truncate">{s.name}</p>
                    <p className="text-xs text-slate-500">{s.category} · {s.location}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleFollowStore(s.id)}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Unfollow
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="text-sm font-bold text-[#172C35] mb-2">Favourite product categories</h3>
          <div className="flex flex-wrap gap-2">
            {categories.filter((c) => c.slug !== 'all').map((c) => {
              const active = userInterests.favouriteProductCategories.includes(c.slug);
              return (
                <button
                  key={`prod-${c.slug}`}
                  type="button"
                  onClick={() => void toggleFavouriteCategory('product', c.slug)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#2457D6] text-white border-[#2457D6]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <h3 className="text-sm font-bold text-[#172C35] mb-2">Favourite service categories</h3>
          <div className="flex flex-wrap gap-2">
            {categories.filter((c) => c.slug !== 'all' && (c.type === 'service' || c.type === 'both')).map((c) => {
              const active = userInterests.favouriteServiceCategories.includes(c.slug);
              return (
                <button
                  key={`srv-${c.slug}`}
                  type="button"
                  onClick={() => void toggleFavouriteCategory('service', c.slug)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#B8E34A] text-[#172C35] border-[#B8E34A]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center gap-1.5 mb-2">
            <MapPin className="w-4 h-4 text-[#2457D6]" />
            <h3 className="text-sm font-bold text-[#172C35]">Location alerts</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {NIGERIA_LOCATIONS.map((loc) => {
              const active = userInterests.locationPreferences.includes(loc);
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => void toggleLocationInterest(loc)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    active
                      ? 'bg-[#172C35] text-white border-[#172C35]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {loc}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Registered Devices */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Smartphone className="w-4 h-4 text-[#2457D6]" />
          <h2 className="text-base font-bold text-[#172C35]">Registered push devices</h2>
        </div>
        {deviceTokens.length === 0 ? (
          <p className="text-xs sm:text-sm text-slate-500">
            No push-enabled devices registered yet. Enable alerts above on this device to receive background push notifications.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {deviceTokens.map((t) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#172C35]">
                    {t.browser} · {t.platform}
                  </p>
                  <p className="text-xs text-slate-500">
                    {t.isActive ? 'Active' : 'Disabled'} · Updated {formatRelativeTime(t.updatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {t.isActive && (
                    <button
                      type="button"
                      onClick={() => void disableDeviceToken(t.id)}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Mute
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void removeDeviceToken(t.id)}
                    aria-label="Remove device"
                    className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reset Notification Preferences */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-slate-600" />
            <h2 className="text-base font-bold text-[#172C35]">Reset notification settings</h2>
          </div>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Restore delivery channels, alert categories, and quiet hours back to their default YardPlug settings.
          </p>
        </div>
        {confirmReset ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={resetting}
              onClick={async () => {
                setResetting(true);
                await resetNotificationPreferences();
                setResetting(false);
                setConfirmReset(false);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-red-600 text-white text-xs sm:text-sm font-semibold hover:bg-red-700 disabled:opacity-60"
            >
              {resetting ? 'Resetting…' : 'Confirm reset'}
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={() => setConfirmReset(false)}
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#172C35] hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            Reset to defaults
          </button>
        )}
      </div>
    </div>
  );
};
