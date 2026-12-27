import React, { useMemo, useState } from 'react';
import {
  BellOff,
  BellRing,
  CalendarClock,
  CheckCheck,
  MessageSquare,
  Package,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useMarketplace } from '../../app/MarketplaceContext';
import {
  NOTIFICATION_FILTERS,
  NotificationFilterTab,
  categoryBadgeLabel,
  matchesNotificationFilter,
} from '../../services/notifications';
import { AppNotification } from '../../types/marketplace';
import { formatExactDateTime, formatRelativeTime } from '../../utils/time';
import { PushOptInBanner } from './PushOptInBanner';

function CategoryIcon({ category }: { category: AppNotification['category'] }) {
  switch (category) {
    case 'orders':
      return <Package className="w-5 h-5" />;
    case 'bookings':
      return <CalendarClock className="w-5 h-5" />;
    case 'messages':
      return <MessageSquare className="w-5 h-5" />;
    case 'promotions':
      return <Sparkles className="w-5 h-5" />;
    default:
      return <Package className="w-5 h-5" />;
  }
}

export const NotificationCentrePage: React.FC = () => {
  const {
    authReady,
    notifications,
    notificationsLoading,
    notificationsError,
    hasMoreNotifications,
    loadMoreNotifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearAllNotifications,
    sendTestNotification,
  } = useMarketplace();
  const isInitialLoading = !authReady || (notificationsLoading && notifications.length === 0);
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NotificationFilterTab>('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);

  const filtered = useMemo(
    () => notifications.filter((n) => matchesNotificationFilter(n.category, filter)),
    [notifications, filter]
  );

  const handleOpen = (n: AppNotification) => {
    if (!n.read) markNotificationRead(n.id);
    if (n.actionUrl) navigate(n.actionUrl);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Notifications</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {isInitialLoading
              ? 'Syncing your updates…'
              : unreadCount > 0
                ? `${unreadCount} unread`
                : 'All caught up'}{' '}
            · Real-time order, booking &amp; message updates
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void markAllNotificationsRead()}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50"
            >
              <CheckCheck className="w-4 h-4 text-[#2457D6]" />
              Mark all read
            </button>
          )}
          {notifications.length > 0 && (
            confirmClear ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={async () => {
                    setClearing(true);
                    await clearAllNotifications();
                    setClearing(false);
                    setConfirmClear(false);
                  }}
                  className="min-h-[40px] px-3 rounded-xl bg-red-600 text-white text-xs sm:text-sm font-semibold hover:bg-red-700 disabled:opacity-60"
                >
                  {clearing ? 'Clearing…' : 'Confirm clear'}
                </button>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => setConfirmClear(false)}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-slate-600 inline-flex items-center gap-1.5 hover:text-red-600 hover:border-red-200 hover:bg-red-50/60 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Clear all
              </button>
            )
          )}
          <button
            type="button"
            disabled={sendingTest}
            onClick={async () => {
              setSendingTest(true);
              await sendTestNotification();
              setSendingTest(false);
            }}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-60"
          >
            <BellRing className="w-4 h-4 text-[#2457D6]" />
            {sendingTest ? 'Sending…' : 'Test alert'}
          </button>
          <Link
            to="/settings/notifications"
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50"
          >
            <Settings className="w-4 h-4 text-slate-600" />
            Settings
          </Link>
        </div>
      </div>

      <PushOptInBanner compact />

      {/* Category Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {NOTIFICATION_FILTERS.map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`min-h-[38px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                active
                  ? 'bg-[#172C35] text-white border-[#172C35]'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {notificationsError && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs sm:text-sm text-amber-900">
          {notificationsError}
        </div>
      )}

      {/* Notification List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
        {isInitialLoading ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-pulse flex gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-200 shrink-0" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-3.5 bg-slate-200 rounded w-1/2" />
                  <div className="h-3 bg-slate-100 rounded w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#F5F7FA] text-slate-400 mx-auto flex items-center justify-center">
              <BellOff className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-[#172C35]">No notifications here yet</p>
            <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
              Updates about your orders, bookings, messages, and followed stores will appear right here.
            </p>
          </div>
        ) : (
          filtered.map((n) => (
            <div
              key={n.id}
              className={`flex items-start gap-3 p-4 sm:p-5 transition-colors ${
                n.read ? 'bg-white' : 'bg-[#2457D6]/[0.035]'
              }`}
            >
              <button
                type="button"
                onClick={() => handleOpen(n)}
                className="flex-1 flex items-start gap-3.5 text-left min-w-0"
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    n.read ? 'bg-slate-100 text-slate-500' : 'bg-[#2457D6] text-white'
                  }`}
                >
                  <CategoryIcon category={n.category} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="font-semibold text-[#2457D6]">{categoryBadgeLabel(n.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span title={formatExactDateTime(n.createdAt)}>{formatRelativeTime(n.createdAt)}</span>
                  </div>
                  <p className={`mt-1 text-sm ${n.read ? 'font-medium text-slate-700' : 'font-bold text-[#172C35]'}`}>
                    {n.title}
                  </p>
                  <p className="mt-0.5 text-xs sm:text-sm text-slate-600 leading-relaxed">{n.body}</p>
                </div>
              </button>
              <div className="flex flex-col items-end gap-1 shrink-0">
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => markNotificationRead(n.id)}
                    className="text-[11px] font-semibold text-[#2457D6] hover:underline px-1.5 py-1"
                  >
                    Read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void deleteNotification(n.id)}
                  aria-label="Delete notification"
                  className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {hasMoreNotifications && (
        <div className="text-center">
          <button
            type="button"
            onClick={loadMoreNotifications}
            className="min-h-[44px] px-6 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-[#172C35] hover:bg-slate-50"
          >
            Load older notifications
          </button>
        </div>
      )}
    </div>
  );
};
