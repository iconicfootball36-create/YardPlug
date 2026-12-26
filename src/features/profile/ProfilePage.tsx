import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  CalendarClock,
  ChevronRight,
  Heart,
  HelpCircle,
  LogOut,
  MessageSquare,
  Package,
  Settings,
  ShieldCheck,
  Store,
  User,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { AuthCheckingState } from '../../components/AuthCheckingState';
import { ProductCard } from '../../components/ProductCard';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import { ServiceCard } from '../../components/ServiceCard';
import { VerifiedBlueTick } from '../../components/VerificationBadge';
import { NIGERIA_LOCATIONS } from '../../utils/format';
import { NotificationSettingsSection } from '../notifications/NotificationSettingsSection';

export const ProfilePage: React.FC = () => {
  const {
    authReady,
    profile,
    myStore,
    stores,
    isAdmin,
    isDemoMode,
    favorites,
    products,
    services,
    toggleFavorite,
    addToCart,
    updateUserProfile,
    logout,
    unreadCount,
    unreadMessagesCount,
  } = useMarketplace();
  const navigate = useNavigate();

  const [section, setSection] = useState<'menu' | 'edit' | 'favorites' | 'notifications' | 'help'>('menu');
  const [name, setName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [loc, setLoc] = useState(profile?.location || 'Oye-Ekiti');

  if (!authReady) {
    return <AuthCheckingState />;
  }

  if (!profile) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-12 space-y-5">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#F5F7FA] text-[#2457D6] mx-auto flex items-center justify-center">
            <User className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Your YardPlug profile</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in to save favourites, manage orders and bookings, or apply to become a verified vendor.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="w-full min-h-[48px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors"
          >
            Sign in or create account
          </button>
        </div>
        <PWAInstallButton variant="banner" />
      </div>
    );
  }

  const favProducts = products.filter((p) => favorites.includes(p.id));
  const favServices = services.filter((s) => favorites.includes(s.id));
  const verifiedStoreIds = new Set(stores.filter((s) => s.verified).map((s) => s.id));
  const initials = profile.displayName
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateUserProfile({
      displayName: name.trim() || profile.displayName,
      phone: phone.trim(),
      location: loc,
    });
    setSection('menu');
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-[#2457D6] text-white text-lg font-extrabold flex items-center justify-center shrink-0">
            {initials || 'YP'}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-[#172C35] truncate">
                {profile.displayName}
              </h1>
              {myStore?.verified && <VerifiedBlueTick showLabel size="md" />}
            </div>
            <p className="text-sm text-slate-600 truncate">{profile.email || profile.phone}</p>
            <p className="text-xs font-medium text-[#2457D6] mt-0.5">
              {isDemoMode ? 'Demo Preview · ' : ''}
              {profile.vendorStatus === 'approved'
                ? myStore?.verified
                  ? 'Verified Seller'
                  : 'Approved Vendor'
                : profile.vendorStatus === 'pending'
                  ? 'Vendor Application Pending'
                  : 'Buyer Account'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => {
              setName(profile.displayName);
              setPhone(profile.phone || '');
              setLoc(profile.location || 'Oye-Ekiti');
              setSection('edit');
            }}
            className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-[#172C35] hover:bg-slate-50"
          >
            Edit profile
          </button>
        </div>
      </div>

      {/* Quick Section Switch */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {[
          { key: 'menu', label: 'Account' },
          { key: 'notifications', label: 'Alerts' },
          { key: 'favorites', label: `Favourites (${favProducts.length + favServices.length})` },
          { key: 'edit', label: 'Settings' },
          { key: 'help', label: 'Help & Support' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setSection(item.key as typeof section)}
            className={`min-h-[38px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 border ${
              section === item.key
                ? 'bg-[#172C35] text-white border-[#172C35]'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {section === 'menu' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          <Link to="/orders" className="min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50">
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <Package className="w-5 h-5 text-[#2457D6]" />
              My orders
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>
          <Link to="/bookings" className="min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50">
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <CalendarClock className="w-5 h-5 text-[#2457D6]" />
              My bookings
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>
          <Link to="/notifications" className="min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50">
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <Bell className="w-5 h-5 text-[#2457D6]" />
              Notifications
            </span>
            <span className="inline-flex items-center gap-2">
              {unreadCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#2457D6] text-white text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                  {unreadCount}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </span>
          </Link>
          <Link to="/messages" className="min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50">
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <MessageSquare className="w-5 h-5 text-[#2457D6]" />
              Messages
            </span>
            <span className="inline-flex items-center gap-2">
              {unreadMessagesCount > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#B8E34A] text-[#172C35] text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                  {unreadMessagesCount}
                </span>
              )}
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setSection('favorites')}
            className="w-full min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50 text-left"
          >
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <Heart className="w-5 h-5 text-[#2457D6]" />
              My favourites ({favProducts.length + favServices.length})
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
          <Link to="/sell" className="min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50">
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <Store className="w-5 h-5 text-[#2457D6]" />
              {profile.vendorStatus === 'approved' ? 'Vendor dashboard' : 'Become a vendor'}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </Link>
          {isAdmin && (
            <Link to="/admin" className="min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50">
              <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
                <ShieldCheck className="w-5 h-5 text-[#2457D6]" />
                Admin console
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => setSection('edit')}
            className="w-full min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50 text-left"
          >
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <Settings className="w-5 h-5 text-slate-500" />
              Settings
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => setSection('help')}
            className="w-full min-h-[58px] px-5 flex items-center justify-between hover:bg-slate-50 text-left"
          >
            <span className="inline-flex items-center gap-3 text-sm font-semibold text-[#172C35]">
              <HelpCircle className="w-5 h-5 text-slate-500" />
              Help &amp; support
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[58px] px-5 flex items-center gap-3 text-sm font-semibold text-red-700 hover:bg-red-50 text-left"
          >
            <LogOut className="w-5 h-5" />
            Logout
          </button>
        </div>
      )}

      {section === 'edit' && (
        <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#172C35]">Edit profile &amp; defaults</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="prof-name">
              Display name
            </label>
            <input
              id="prof-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="prof-phone">
              Phone number
            </label>
            <input
              id="prof-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0803 000 0000"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="prof-loc">
              Default location
            </label>
            <select
              id="prof-loc"
              value={loc}
              onChange={(e) => setLoc(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-[#2457D6] focus:outline-none"
            >
              {NIGERIA_LOCATIONS.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              className="min-h-[44px] px-6 rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
            >
              Save changes
            </button>
            <button
              type="button"
              onClick={() => setSection('menu')}
              className="min-h-[44px] px-5 rounded-xl border border-slate-200 text-sm font-semibold text-[#172C35]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {section === 'notifications' && <NotificationSettingsSection />}

      {section === 'favorites' && (
        <div className="space-y-6">
          {favProducts.length === 0 && favServices.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-600">
              You have not saved any products or services yet.
            </div>
          ) : (
            <>
              {favProducts.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-[#172C35]">Saved products</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                    {favProducts.map((p) => (
                      <ProductCard
                        key={p.id}
                        product={p}
                        isFavorite
                        isVerifiedVendor={verifiedStoreIds.has(p.storeId)}
                        onToggleFavorite={toggleFavorite}
                        onQuickAdd={(item) => addToCart(item, 1)}
                      />
                    ))}
                  </div>
                </div>
              )}
              {favServices.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-[#172C35]">Saved services</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {favServices.map((s) => (
                      <ServiceCard
                        key={s.id}
                        service={s}
                        isFavorite
                        isVerifiedVendor={verifiedStoreIds.has(s.storeId)}
                        onToggleFavorite={toggleFavorite}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {section === 'help' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 text-sm text-slate-600 leading-relaxed">
          <h2 className="text-base font-bold text-[#172C35]">YardPlug Support</h2>
          <p>
            Need help with an order, booking, or vendor verification around Oye-Ekiti? Contact CoreStack Digital support at{' '}
            <strong className="text-[#172C35]">support@yardplug.ng</strong>.
          </p>
          <p>
            You can sign in to YardPlug using Google or Email/Password. All accounts sync securely with Firestore.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('yardplug:replay-onboarding'))}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-[#172C35] hover:bg-slate-50 transition-colors"
            >
              Replay welcome tour
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
