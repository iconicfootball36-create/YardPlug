import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  ChevronDown,
  Home,
  MapPin,
  MessageSquare,
  Search,
  ShoppingBag,
  Store,
  User,
  X,
} from 'lucide-react';
import { useMarketplace } from '../app/MarketplaceContext';
import { NIGERIA_LOCATIONS } from '../utils/format';
import { NotificationBellButton } from './NotificationBellButton';
import { OfflineIndicator } from './OfflineIndicator';
import { ToastHost } from './ToastHost';
import { YardPlugLogo } from './YardPlugLogo';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    authReady,
    profile,
    isDemoMode,
    location,
    setLocation,
    unreadMessagesCount,
    cartCount,
    pendingCartConflict,
    confirmReplaceCart,
    cancelReplaceCart,
    toasts,
    dismissToast,
  } = useMarketplace();
  const route = useLocation();
  const [locOpen, setLocOpen] = useState(false);

  const initials = profile?.displayName
    ? profile.displayName
        .split(' ')
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase()
    : '';

  const mobileNavItems = [
    { to: '/', label: 'Home', Icon: Home, exact: true },
    { to: '/explore', label: 'Explore', Icon: Search, exact: false },
    { to: '/sell', label: 'Sell', Icon: Store, exact: false },
    { to: '/messages', label: 'Messages', Icon: MessageSquare, exact: false, badge: unreadMessagesCount },
    { to: '/profile', label: 'Profile', Icon: User, exact: false },
  ];

  const isRouteActive = (to: string, exact: boolean) => {
    if (exact) return route.pathname === '/';
    return route.pathname.startsWith(to);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#172C35]">
      {/* Desktop Top Navigation (Strict 3-Zone Contract) */}
      <header className="hidden md:block sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <YardPlugLogo />
          </Link>

          <nav className="flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Main">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors ${isActive ? 'text-[#2457D6] font-semibold' : 'hover:text-[#172C35]'}`
              }
            >
              Home
            </NavLink>
            <NavLink
              to="/explore"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors ${isActive ? 'text-[#2457D6] font-semibold' : 'hover:text-[#172C35]'}`
              }
            >
              Explore
            </NavLink>
            <NavLink
              to="/sell"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors ${isActive ? 'text-[#2457D6] font-semibold' : 'hover:text-[#172C35]'}`
              }
            >
              Sell
            </NavLink>
            <NavLink
              to="/orders"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors ${isActive ? 'text-[#2457D6] font-semibold' : 'hover:text-[#172C35]'}`
              }
            >
              Orders
            </NavLink>
            <NavLink
              to="/bookings"
              className={({ isActive }) =>
                `whitespace-nowrap shrink-0 py-1 transition-colors ${isActive ? 'text-[#2457D6] font-semibold' : 'hover:text-[#172C35]'}`
              }
            >
              Bookings
            </NavLink>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/messages"
              aria-label={unreadMessagesCount > 0 ? `Messages (${unreadMessagesCount} unread)` : 'Messages'}
              className="relative w-10 h-10 rounded-full flex items-center justify-center text-[#172C35] hover:bg-slate-100 transition-colors shrink-0"
            >
              <MessageSquare className="w-5 h-5" />
              {unreadMessagesCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#B8E34A] text-[#172C35] text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                  {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                </span>
              )}
            </Link>
            <NotificationBellButton />
            <Link
              to="/cart"
              className="relative min-h-[40px] px-4 rounded-xl bg-[#2457D6] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#1B46B3] transition-colors whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Cart</span>
              {cartCount > 0 && (
                <span className="ml-0.5 min-w-[20px] h-5 px-1.5 rounded-full bg-[#B8E34A] text-[#172C35] text-xs font-bold inline-flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </Link>
            {!authReady ? (
              <span
                aria-label="Checking session"
                className="w-10 h-10 rounded-full border border-slate-200 bg-slate-100 animate-pulse shrink-0"
              />
            ) : (
              <Link
                to={profile ? '/profile' : '/auth'}
                aria-label={profile ? 'Open profile' : 'Sign in'}
                className="w-10 h-10 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center text-xs font-bold text-[#172C35] hover:border-[#2457D6] transition-colors shrink-0"
              >
                {profile ? initials || <User className="w-4 h-4" /> : <User className="w-4 h-4" />}
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Header (<= 56px) */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 pt-safe">
        <div className="h-14 px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link to="/" className="shrink-0">
              <YardPlugLogo size="sm" showWordmark={true} />
            </Link>
            <button
              type="button"
              onClick={() => setLocOpen(true)}
              className="min-h-[36px] px-2 rounded-lg text-xs font-medium text-slate-600 inline-flex items-center gap-1 truncate max-w-[120px] hover:bg-slate-100"
            >
              <MapPin className="w-3.5 h-3.5 text-[#2457D6] shrink-0" />
              <span className="truncate">{location}</span>
              <ChevronDown className="w-3 h-3 shrink-0" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <Link
              to="/messages"
              aria-label="Messages"
              className="relative w-10 h-10 rounded-full flex items-center justify-center text-[#172C35] hover:bg-slate-100"
            >
              <MessageSquare className="w-5 h-5" />
              {unreadMessagesCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B8E34A] text-[#172C35] text-[10px] font-bold flex items-center justify-center tabular-nums leading-none">
                  {unreadMessagesCount}
                </span>
              )}
            </Link>
            <Link
              to="/cart"
              aria-label="Open cart"
              className="relative w-10 h-10 rounded-full flex items-center justify-center text-[#172C35] hover:bg-slate-100"
            >
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#B8E34A] text-[#172C35] text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </Link>
            <NotificationBellButton />
          </div>
        </div>
      </header>

      {/* Honest Demo Banner if in Preview Mode */}
      {isDemoMode && (
        <div className="bg-[#172C35] text-white text-xs py-2 px-4 text-center">
          Preview demo mode active — local state only, not real authentication or live payment verification.
        </div>
      )}

      {/* Main Content with bottom safe clearance on mobile */}
      <main className="flex-1 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] md:pb-12">{children}</main>

      {/* Desktop Footer */}
      <footer className="hidden md:block bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <YardPlugLogo />
            <p className="mt-2 text-sm text-slate-600">
              Everything You Need. All in One Place. Built for Oye-Ekiti and across Nigeria.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              © {new Date().getFullYear()} YardPlug by CoreStack Digital.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-sm text-slate-600">
            <Link to="/explore" className="hover:text-[#2457D6]">Explore</Link>
            <Link to="/sell" className="hover:text-[#2457D6]">Become a vendor</Link>
            <Link to="/orders" className="hover:text-[#2457D6]">Orders</Link>
            <Link to="/bookings" className="hover:text-[#2457D6]">Bookings</Link>
            <Link to="/profile?section=help" className="hover:text-[#2457D6]">Contact Support</Link>
            <Link to="/admin" className="hover:text-[#2457D6]">Admin Console</Link>
          </div>
        </div>
      </footer>

      {/* MANDATORY Mobile Fixed Bottom Navigation (5 destinations) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(23,44,53,0.06)] pb-safe"
      >
        <div className="grid grid-cols-5 h-[66px] px-1">
          {mobileNavItems.map(({ to, label, Icon, exact, badge }) => {
            const active = isRouteActive(to, exact);
            return (
              <Link
                key={to}
                to={to}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[48px] active:scale-95 transition-all duration-150 ${
                  active ? 'text-[#2457D6]' : 'text-slate-500 hover:text-[#172C35]'
                }`}
              >
                <span
                  className={`relative flex items-center justify-center w-12 h-7 rounded-full transition-colors ${
                    active ? 'bg-[#2457D6]/12' : 'bg-transparent'
                  }`}
                >
                  <Icon className="w-[21px] h-[21px]" strokeWidth={active ? 2.4 : 1.9} />
                  {typeof badge === 'number' && badge > 0 && (
                    <span className="absolute -top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#B8E34A] text-[#172C35] text-[9px] font-bold flex items-center justify-center leading-none">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
                <span className={`mt-1 text-[11px] leading-none whitespace-nowrap ${active ? 'font-bold text-[#2457D6]' : 'font-medium'}`}>
                  {label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Location Picker Sheet */}
      {locOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#172C35]/50 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl p-6 pb-8 sm:pb-6">
            <div className="w-10 h-1 rounded-full bg-slate-200 mx-auto mb-4 sm:hidden" />
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#172C35]">Choose your location</h2>
              <button
                type="button"
                onClick={() => setLocOpen(false)}
                className="p-2 -m-2 text-slate-500"
                aria-label="Close location picker"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {NIGERIA_LOCATIONS.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => {
                    setLocation(loc);
                    setLocOpen(false);
                  }}
                  className={`w-full min-h-[48px] flex items-center justify-between text-sm text-left ${
                    location === loc ? 'font-semibold text-[#2457D6]' : 'text-[#172C35]'
                  }`}
                >
                  <span>{loc}</span>
                  {location === loc && (
                    <span className="text-xs font-semibold text-[#172C35] bg-[#B8E34A] px-2 py-0.5 rounded-md">
                      Selected
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}


      {/* Single-vendor Cart Conflict Modal */}
      {pendingCartConflict && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#172C35]/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 border border-slate-200 shadow-xl">
            <h3 className="text-base font-bold text-[#172C35]">Start a new cart?</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              YardPlug supports one vendor per checkout. Your cart currently has items from{' '}
              <strong>{pendingCartConflict.currentStoreName}</strong>. Replace it with{' '}
              <strong>{pendingCartConflict.product.vendorName}</strong>?
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={cancelReplaceCart}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 text-sm font-semibold text-[#172C35]"
              >
                Keep current
              </button>
              <button
                type="button"
                onClick={confirmReplaceCart}
                className="flex-1 min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-semibold hover:bg-[#1B46B3]"
              >
                Replace cart
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};
