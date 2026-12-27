import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  Clock,
  Lock,
  MessageSquare,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { formatNaira } from '../../utils/format';
import { buildWhatsAppUrl, getCartInquiryMessage } from '../../utils/whatsapp';

export const CheckoutPage: React.FC = () => {
  const {
    cart,
    stores,
    cartStoreName,
    cartSubtotalKobo,
    profile,
    firebaseUser,
    isDemoMode,
    subscribeToCheckoutWaitlist,
    pushToast,
    startOrOpenConversation,
  } = useMarketplace();
  const navigate = useNavigate();

  const [email, setEmail] = useState(profile?.email || firebaseUser?.email || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [notifyPreferences, setNotifyPreferences] = useState<'both' | 'in_app' | 'email'>('both');
  const [subscribed, setSubscribed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const cartStore = cart[0] ? stores.find((s) => s.id === cart[0].storeId) : undefined;
  const sellerWhatsappUrl =
    cartStore?.enableWhatsAppContact && cartStore?.whatsappPhone
      ? buildWhatsAppUrl(
          cartStore.whatsappPhone,
          getCartInquiryMessage(
            cartStoreName || cart[0].storeName,
            cart.map((item) => ({ title: item.title, quantity: item.quantity })),
            formatNaira(cartSubtotalKobo)
          )
        )
      : '';

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() && !phone.trim()) {
      pushToast('Contact required', 'Please provide an email or phone number to be notified.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await subscribeToCheckoutWaitlist(email.trim(), phone.trim(), notifyPreferences, 'checkout_page');
      setSubscribed(true);
      pushToast('Waitlist Joined! 🚀', res.message, 'success');
    } catch (err) {
      pushToast('Subscription notice', 'Your interest has been logged for our checkout launch.', 'info');
      setSubscribed(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChatWithSeller = async () => {
    if (!cart[0]) {
      navigate('/explore');
      return;
    }
    if (!profile && !firebaseUser && !isDemoMode) {
      navigate('/auth?redirect=/checkout');
      return;
    }

    const convId = await startOrOpenConversation({
      storeId: cart[0].storeId,
      vendorUid: cart[0].vendorUid,
      storeName: cart[0].storeName,
      listingTitle: `Order Inquiry (${cart.length} item${cart.length > 1 ? 's' : ''})`,
      listingUrl: `/stores/${cart[0].storeId}`,
    });
    if (convId) {
      navigate(`/messages/${convId}`);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-16 space-y-8">
      {/* Hero Announcement Banner */}
      <div className="bg-gradient-to-br from-[#172C35] via-[#1E3A47] to-[#172C35] text-white rounded-3xl p-6 sm:p-10 shadow-xl relative overflow-hidden">
        {/* Subtle decorative accent */}
        <div className="absolute -right-10 -bottom-10 w-48 h-48 rounded-full bg-[#B8E34A]/10 blur-2xl pointer-events-none" />
        <div className="absolute right-12 top-6 hidden sm:block opacity-10">
          <Lock className="w-40 h-40" />
        </div>

        <div className="relative z-10 max-w-xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#B8E34A] text-[#172C35] text-xs font-black uppercase tracking-wider">
            <Clock className="w-3.5 h-3.5" />
            Feature Coming Soon
          </div>

          <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
            Integrated Online Checkout is Coming Soon to YardPlug
          </h1>

          <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
            We are actively building YardPlug's secure integrated online payments and streamlined campus order tracking.
          </p>

          <div className="pt-2 flex flex-wrap gap-3">
            <a
              href="#waitlist-section"
              className="min-h-[46px] px-5 rounded-xl bg-[#2457D6] hover:bg-[#1B46B3] text-white text-sm font-bold inline-flex items-center gap-2 transition-all shadow-md"
            >
              <Bell className="w-4 h-4" />
              Notify Me When Available
            </a>
            <Link
              to="/explore"
              className="min-h-[46px] px-5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-sm font-semibold inline-flex items-center gap-2 transition-all"
            >
              <Search className="w-4 h-4" />
              Browse Marketplace
            </Link>
          </div>
        </div>
      </div>

      {/* Cart Summary & Direct Seller Contact Card */}
      {cart.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-3xl p-6 space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Items in Your Cart</p>
              <h2 className="text-lg font-bold text-[#172C35]">
                Store: <strong className="text-[#2457D6]">{cartStoreName}</strong>
              </h2>
            </div>
            <div className="text-left sm:text-right">
              <span className="text-xs text-slate-500">Cart Total</span>
              <p className="text-xl font-extrabold text-[#172C35] tabular-nums">{formatNaira(cartSubtotalKobo)}</p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 text-sm">
            {cart.map((item) => (
              <div key={item.productId} className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-700">
                  {item.quantity}× <strong className="text-[#172C35]">{item.title}</strong>
                </span>
                <span className="font-semibold text-[#172C35] tabular-nums shrink-0">
                  {formatNaira(item.priceKobo * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-blue-950">
            <div className="space-y-1">
              <p className="font-bold text-sm text-blue-900">Contact {cartStoreName} directly to buy</p>
              <p className="text-blue-800 leading-relaxed">
                While integrated checkout is being finalised, you can message this seller on YardPlug to confirm availability, negotiate, and arrange campus handover.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              {sellerWhatsappUrl && (
                <a
                  href={sellerWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-2 shrink-0 shadow-xs"
                >
                  <MessageSquare className="w-4 h-4" />
                  Order on WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={handleChatWithSeller}
                className="min-h-[44px] px-5 rounded-xl bg-[#2457D6] hover:bg-[#1B46B3] text-white font-bold inline-flex items-center gap-2 shrink-0 shadow-xs"
              >
                <MessageSquare className="w-4 h-4" />
                Chat to Buy Items
              </button>
            </div>
          </div>
        </section>
      )}

      {/* How Hybrid Discovery Works */}
      <section className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
        <div>
          <h2 className="text-xl font-extrabold text-[#172C35]">How YardPlug Works Today</h2>
          <p className="text-sm text-slate-600 mt-1">
            Our hybrid model connects you directly with campus vendors, students, and local businesses in Oye-Ekiti and FUOYE.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
            <div className="w-9 h-9 rounded-xl bg-[#2457D6]/10 text-[#2457D6] font-extrabold flex items-center justify-center text-sm">
              1
            </div>
            <h3 className="font-bold text-[#172C35] text-sm">Discover Listings</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Browse campus fashion, tech, groceries, student meals, and beauty services from approved student vendors.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
            <div className="w-9 h-9 rounded-xl bg-[#B8E34A]/40 text-[#172C35] font-extrabold flex items-center justify-center text-sm">
              2
            </div>
            <h3 className="font-bold text-[#172C35] text-sm">Direct Contact</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Message sellers in real-time inside YardPlug or click their WhatsApp button to discuss price, sizes, and collection.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
            <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 font-extrabold flex items-center justify-center text-sm">
              3
            </div>
            <h3 className="font-bold text-[#172C35] text-sm">Safe Handover</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Meet at well-known public university landmarks, inspect your items, and complete payment directly with peace of mind.
            </p>
          </div>
        </div>
      </section>

      {/* Waitlist Subscription Section */}
      <section id="waitlist-section" className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#2457D6]/10 text-[#2457D6] flex items-center justify-center shrink-0">
            <Bell className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#172C35]">Get Notified When Online Checkout Launches</h2>
            <p className="text-sm text-slate-600 mt-1">
              Subscribe to early access announcements. We will send you an in-app alert the moment online ordering and doorstep delivery go live.
            </p>
          </div>
        </div>

        {subscribed ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center space-y-2 animate-in fade-in">
            <div className="w-12 h-12 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-emerald-950">You're on the Checkout VIP List!</h3>
            <p className="text-xs text-emerald-800 max-w-md mx-auto">
              Thank you for registering your interest. An in-app confirmation has been delivered to your notification centre.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubscribe} className="space-y-4 max-w-lg">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="wl-email">
                  Email Address
                </label>
                <input
                  id="wl-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@fuoye.edu.ng"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="wl-phone">
                  Phone (Optional)
                </label>
                <input
                  id="wl-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0803 000 0000"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs text-slate-600">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="pref"
                  checked={notifyPreferences === 'both'}
                  onChange={() => setNotifyPreferences('both')}
                  className="accent-[#2457D6]"
                />
                In-app + Email
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="pref"
                  checked={notifyPreferences === 'in_app'}
                  onChange={() => setNotifyPreferences('in_app')}
                  className="accent-[#2457D6]"
                />
                In-app only
              </label>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-h-[46px] px-6 rounded-xl bg-[#172C35] hover:bg-[#203D4A] text-white text-sm font-bold transition-all shadow-md disabled:opacity-50 inline-flex items-center justify-center gap-2"
            >
              {submitting ? 'Subscribing…' : 'Subscribe for Launch Access'}
            </button>
          </form>
        )}
      </section>

      {/* Mandatory Safety Notice */}
      <div className="rounded-2xl bg-amber-50 border border-amber-200/90 p-5 flex items-start gap-3.5 text-xs text-amber-950">
        <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-amber-900 text-sm">Important Buyer & Seller Safety Notice</p>
          <p className="text-amber-800 leading-relaxed">
            YardPlug does not currently process, hold, or guarantee payments for transactions agreed directly between buyers and sellers. Always inspect goods in safe, public campus locations (e.g., student union buildings or hostel gates) before making any payment.
          </p>
        </div>
      </div>
    </div>
  );
};
