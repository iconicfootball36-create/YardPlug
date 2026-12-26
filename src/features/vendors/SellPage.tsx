import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Clock,
  MessageSquare,
  Plus,
  Sparkles,
  Store,
  Trash2,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { CategorySlug } from '../../types/marketplace';
import { NIGERIA_LOCATIONS, formatDateUTC, formatNaira, nairaToKobo } from '../../utils/format';

type VendorTab = 'overview' | 'products' | 'services' | 'orders' | 'bookings' | 'promote' | 'settings';

export const SellPage: React.FC = () => {
  const {
    profile,
    myApplication,
    myStore,
    products,
    services,
    orders,
    bookings,
    categories,
    submitVendorApplication,
    addVendorProduct,
    removeVendorProduct,
    addVendorService,
    updateOrderStatus,
    updateBookingStatus,
    updateStoreSettings,
    unreadCount,
    unreadMessagesCount,
    promotions,
    submitPromotion,
  } = useMarketplace();
  const navigate = useNavigate();

  const [tab, setTab] = useState<VendorTab>('overview');

  // Onboarding form state
  const [bizName, setBizName] = useState('');
  const [bizDesc, setBizDesc] = useState('');
  const [bizCat, setBizCat] = useState('Fashion');
  const [bizPhone, setBizPhone] = useState(profile?.phone || '');
  const [bizEmail, setBizEmail] = useState(profile?.email || '');
  const [bizLoc, setBizLoc] = useState('Oye-Ekiti');
  const [kycNote, setKycNote] = useState('');

  // Add Product form state
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pCat, setPCat] = useState<CategorySlug>('fashion');
  const [pPrice, setPPrice] = useState('');
  const [pStock, setPStock] = useState('10');

  // Add Service form state
  const [sTitle, setSTitle] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sCat, setSCat] = useState<CategorySlug>('beauty');
  const [sPrice, setSPrice] = useState('');
  const [sDuration, setSDuration] = useState('60');
  const [sSlots, setSSlots] = useState('Tomorrow · 10:00 AM, Tomorrow · 2:00 PM, Sat · 11:00 AM');

  // Store settings
  const [storeDesc, setStoreDesc] = useState(myStore?.description || '');
  const [storeLoc, setStoreLoc] = useState(myStore?.location || 'Oye-Ekiti');

  // YardPlug Promote state
  const [promoTitle, setPromoTitle] = useState('');
  const [promoBudget, setPromoBudget] = useState('5000');
  const [promoDays, setPromoDays] = useState('7');

  if (!profile) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#2457D6]/10 text-[#2457D6] mx-auto flex items-center justify-center">
            <Store className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Sell on YardPlug</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in or preview the vendor demo to apply for a store, list products, and manage service bookings.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="w-full min-h-[48px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
          >
            Sign in to continue
          </button>
        </div>
      </div>
    );
  }

  // Pending application status view (never allowed to publish public listings)
  if (profile.vendorStatus === 'pending' || (myApplication && myApplication.status === 'pending')) {
    return (
      <div className="max-w-xl mx-auto px-4 pt-10 space-y-4">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-[#B8E34A]/50 text-[#172C35] mx-auto flex items-center justify-center">
            <Clock className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Application under review</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your store application for <strong>{myApplication?.businessName || 'your business'}</strong> is awaiting admin approval. Public product and service publishing stays locked until approved.
          </p>
          {myApplication && (
            <p className="text-xs text-slate-500 pt-2">
              Submitted {formatDateUTC(myApplication.createdAt)} · {myApplication.location}
            </p>
          )}
        </div>
      </div>
    );
  }

  // Vendor Onboarding Form for unapproved users
  if (profile.vendorStatus !== 'approved' || !myStore) {
    const handleApply = async (e: React.FormEvent) => {
      e.preventDefault();
      await submitVendorApplication({
        businessName: bizName.trim(),
        description: bizDesc.trim(),
        category: bizCat,
        contactPhone: bizPhone.trim(),
        contactEmail: bizEmail.trim(),
        location: bizLoc,
        kycNote: kycNote.trim(),
      });
    };

    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">
            Open your YardPlug store
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Submit your store details for review. Approved vendors can list both products and bookable services.
          </p>
        </div>

        <form onSubmit={handleApply} className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="v-name">
              Business / store name
            </label>
            <input
              id="v-name"
              required
              minLength={2}
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              placeholder="e.g., Oye Sneakers Studio"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="v-desc">
              Business description
            </label>
            <textarea
              id="v-desc"
              required
              minLength={10}
              rows={3}
              value={bizDesc}
              onChange={(e) => setBizDesc(e.target.value)}
              placeholder="Describe what you sell or what services you provide..."
              className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="v-cat">
                Primary category
              </label>
              <select
                id="v-cat"
                value={bizCat}
                onChange={(e) => setBizCat(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-[#2457D6] focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="v-loc">
                Location
              </label>
              <select
                id="v-loc"
                value={bizLoc}
                onChange={(e) => setBizLoc(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-[#2457D6] focus:outline-none"
              >
                {NIGERIA_LOCATIONS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="v-phone">
                Contact phone
              </label>
              <input
                id="v-phone"
                required
                minLength={7}
                value={bizPhone}
                onChange={(e) => setBizPhone(e.target.value)}
                placeholder="0803 000 0000"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="v-email">
                Business email
              </label>
              <input
                id="v-email"
                type="email"
                required
                value={bizEmail}
                onChange={(e) => setBizEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="v-kyc">
              Identification / KYC note (placeholder)
            </label>
            <input
              id="v-kyc"
              value={kycNote}
              onChange={(e) => setKycNote(e.target.value)}
              placeholder="e.g., Valid NIN or student/business ID available for manual verification"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors"
          >
            Submit vendor application
          </button>
        </form>
      </div>
    );
  }

  // Approved Vendor Dashboard
  const myProducts = products.filter((p) => p.storeId === myStore.id);
  const myServices = services.filter((s) => s.storeId === myStore.id);
  const myOrders = orders.filter((o) => o.storeId === myStore.id);
  const myBookings = bookings.filter((b) => b.storeId === myStore.id);
  const totalSalesKobo = myOrders
    .filter((o) => o.status !== 'cancelled' && o.status !== 'rejected')
    .reduce((acc, o) => acc + o.totalKobo, 0);
  const pendingBookings = myBookings.filter((b) => b.status === 'requested').length;

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim() || !pPrice) return;
    await addVendorProduct({
      title: pTitle.trim(),
      description: pDesc.trim() || 'Quality product available for local pickup or delivery.',
      category: pCat,
      priceKobo: nairaToKobo(Number(pPrice)),
      stock: Math.max(0, Number(pStock) || 0),
      location: myStore.location,
      status: 'active',
      visualVariant: 'apparel',
    });
    setPTitle('');
    setPDesc('');
    setPPrice('');
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sTitle.trim() || !sPrice) return;
    await addVendorService({
      title: sTitle.trim(),
      description: sDesc.trim() || 'Professional local service available by appointment.',
      category: sCat,
      startingPriceKobo: nairaToKobo(Number(sPrice)),
      durationMinutes: Math.max(15, Number(sDuration) || 60),
      location: myStore.location,
      availableSlots: sSlots
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      status: 'active',
      visualVariant: 'braids',
    });
    setSTitle('');
    setSDesc('');
    setSPrice('');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#2457D6]">Vendor Dashboard</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">{myStore.name}</h1>
          <p className="text-xs font-medium text-slate-500 mt-1">
            {myStore.location} · {myStore.category}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            to="/notifications"
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50"
          >
            <Bell className="w-4 h-4 text-[#2457D6]" />
            Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </Link>
          <Link
            to="/messages"
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50"
          >
            <MessageSquare className="w-4 h-4 text-[#2457D6]" />
            Messages{unreadMessagesCount > 0 ? ` (${unreadMessagesCount})` : ''}
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['overview', 'Overview'],
            ['products', `Products (${myProducts.length})`],
            ['services', `Services (${myServices.length})`],
            ['orders', `Orders (${myOrders.length})`],
            ['bookings', `Bookings (${myBookings.length})`],
            ['promote', 'Promote'],
            ['settings', 'Settings'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`min-h-[40px] px-4 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === key
                ? 'bg-[#172C35] text-white border-[#172C35]'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Order volume</p>
              <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
                {formatNaira(totalSalesKobo)}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Total orders</p>
              <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
                {myOrders.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Active listings</p>
              <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
                {myProducts.length + myServices.length}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500">Pending bookings</p>
              <p className="mt-2 text-2xl font-extrabold text-[#2457D6] tabular-nums">
                {pendingBookings}
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h2 className="text-base font-bold text-[#172C35]">Earnings &amp; payout note</h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              YardPlug records payment verification and payouts strictly on the backend ledger (`payments`, `transactions`, `payouts`). No client-side balance or buyer wallet is maintained.
            </p>
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleAddProduct} className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
            <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#2457D6]" /> Add product
            </h2>
            <input
              required
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="Product title"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
            <textarea
              rows={2}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              placeholder="Short description"
              className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                min={100}
                value={pPrice}
                onChange={(e) => setPPrice(e.target.value)}
                placeholder="Price (₦)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
              <input
                required
                type="number"
                min={0}
                value={pStock}
                onChange={(e) => setPStock(e.target.value)}
                placeholder="Stock qty"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <select
              value={pCat}
              onChange={(e) => setPCat(e.target.value as CategorySlug)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>{c.name}</option>
              ))}
            </select>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
            >
              Publish product
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {myProducts.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No products yet.</p>
            ) : (
              myProducts.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#172C35] truncate">{p.title}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {formatNaira(p.priceKobo)} · {p.stock} in stock · {p.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeVendorProduct(p.id)}
                    aria-label="Remove product"
                    className="p-2 text-slate-400 hover:text-red-700"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleAddService} className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
            <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#2457D6]" /> Add service
            </h2>
            <input
              required
              value={sTitle}
              onChange={(e) => setSTitle(e.target.value)}
              placeholder="Service name"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <textarea
              rows={2}
              value={sDesc}
              onChange={(e) => setSDesc(e.target.value)}
              placeholder="Service description"
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                min={100}
                value={sPrice}
                onChange={(e) => setSPrice(e.target.value)}
                placeholder="Starting price (₦)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
              <input
                type="number"
                min={15}
                value={sDuration}
                onChange={(e) => setSDuration(e.target.value)}
                placeholder="Minutes"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <select
              value={sCat}
              onChange={(e) => setSCat(e.target.value as CategorySlug)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>{c.name}</option>
              ))}
            </select>
            <input
              value={sSlots}
              onChange={(e) => setSSlots(e.target.value)}
              placeholder="Comma-separated appointment slots"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
            >
              Publish service
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {myServices.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No services listed yet.</p>
            ) : (
              myServices.map((s) => (
                <div key={s.id} className="p-4">
                  <p className="text-sm font-bold text-[#172C35]">{s.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    From {formatNaira(s.startingPriceKobo)} · ~{s.durationMinutes} mins · {s.availableSlots.length} slots
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {myOrders.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No incoming orders yet.</p>
          ) : (
            myOrders.map((order) => (
              <div key={order.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#172C35]">
                    {order.customerName} · {formatNaira(order.totalKobo)}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{order.itemsSummary}</p>
                  <p className="text-xs font-semibold capitalize text-[#2457D6] mt-1">
                    Status: {order.status}
                  </p>
                </div>
                {order.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, 'accepted')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, 'rejected')}
                      className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-red-700"
                    >
                      Reject
                    </button>
                  </div>
                )}
                {order.status === 'accepted' && (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'preparing')}
                    className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold"
                  >
                    Mark preparing
                  </button>
                )}
                {order.status === 'preparing' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, 'ready')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#B8E34A] text-[#172C35] text-xs font-semibold"
                    >
                      Ready for pickup
                    </button>
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, 'dispatched')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold"
                    >
                      Dispatched
                    </button>
                  </div>
                )}
                {(order.status === 'ready' || order.status === 'dispatched') && (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'completed')}
                    className="min-h-[38px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold"
                  >
                    Mark delivered
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'bookings' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {myBookings.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No service bookings yet.</p>
          ) : (
            myBookings.map((b) => (
              <div key={b.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#172C35]">
                    {b.serviceTitle} — {b.customerName}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{b.appointmentSlot} · {b.customerPhone}</p>
                  <p className="text-xs font-semibold capitalize text-[#2457D6] mt-1">Status: {b.status}</p>
                </div>
                {b.status === 'requested' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'confirmed')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'rejected')}
                      className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-red-700"
                    >
                      Decline
                    </button>
                  </div>
                )}
                {b.status === 'confirmed' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'rescheduled')}
                      className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-[#172C35]"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'completed')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold"
                    >
                      Complete
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'promote' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!promoTitle.trim()) return;
              await submitPromotion({
                listingTitle: promoTitle.trim(),
                budgetKobo: nairaToKobo(Math.max(500, Number(promoBudget) || 5000)),
                durationDays: Math.max(1, Number(promoDays) || 7),
              });
              setPromoTitle('');
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
          >
            <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#2457D6]" /> YardPlug Promote
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Submit a product or service campaign for review. You will be alerted when approved, rejected (with reason), active, or ended.
            </p>
            <div>
              <label htmlFor="promo-title" className="block text-xs font-medium text-slate-600 mb-1">
                Listing to promote
              </label>
              <input
                id="promo-title"
                required
                value={promoTitle}
                onChange={(e) => setPromoTitle(e.target.value)}
                placeholder="e.g., Heavyweight Hoodie"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="promo-budget" className="block text-xs font-medium text-slate-600 mb-1">
                  Budget (₦)
                </label>
                <input
                  id="promo-budget"
                  required
                  type="number"
                  min={500}
                  value={promoBudget}
                  onChange={(e) => setPromoBudget(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="promo-days" className="block text-xs font-medium text-slate-600 mb-1">
                  Duration (days)
                </label>
                <input
                  id="promo-days"
                  required
                  type="number"
                  min={1}
                  max={90}
                  value={promoDays}
                  onChange={(e) => setPromoDays(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
            >
              Submit campaign
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {promotions.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No promotion campaigns submitted yet.</p>
            ) : (
              promotions.map((promo) => (
                <div key={promo.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#172C35] truncate">{promo.listingTitle}</p>
                    <span className="text-xs font-semibold capitalize text-[#2457D6] shrink-0">
                      {promo.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 tabular-nums">
                    Budget: {formatNaira(promo.budgetKobo)} · {promo.durationDays} days
                  </p>
                  {promo.rejectionReason && (
                    <p className="text-xs text-red-700">Reason: {promo.rejectionReason}</p>
                  )}
                  <p className="text-[11px] text-slate-400">
                    Campaign analytics appear once live promotion tracking is connected.
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void updateStoreSettings({ description: storeDesc, location: storeLoc });
          }}
          className="bg-white border border-slate-200 rounded-2xl p-6 max-w-xl space-y-4"
        >
          <h2 className="text-base font-bold text-[#172C35]">Store settings</h2>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-desc">
              Store description
            </label>
            <textarea
              id="st-desc"
              rows={3}
              value={storeDesc}
              onChange={(e) => setStoreDesc(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-loc">
              Operating location
            </label>
            <select
              id="st-loc"
              value={storeLoc}
              onChange={(e) => setStoreLoc(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white"
            >
              {NIGERIA_LOCATIONS.map((l) => (
                <option key={l} value={l}>{l}</option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-6 rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
          >
            Save store settings
          </button>
        </form>
      )}
    </div>
  );
};
