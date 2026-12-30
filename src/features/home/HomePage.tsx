import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  ChevronRight,
  Home as HomeIcon,
  MapPin,
  Search,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Store,
  Utensils,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { ProductCard } from '../../components/ProductCard';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import { ServiceCard } from '../../components/ServiceCard';
import { VerifiedBlueTick } from '../../components/VerificationBadge';
import { HERO_IMAGE } from '../../data/catalogSeed';
import { isProductActivelyPromoted } from '../../constants/promotionPlans';
import { CategorySlug } from '../../types/marketplace';
import { getGreeting } from '../../utils/format';

const CATEGORY_ICONS: Record<string, React.FC<{ className?: string }>> = {
  fashion: Shirt,
  food: Utensils,
  electronics: Smartphone,
  beauty: Sparkles,
  accessories: ShoppingBag,
  groceries: ShoppingBasket,
  education: BookOpen,
  'home-essentials': HomeIcon,
};

export const HomePage: React.FC = () => {
  const {
    categories,
    products,
    services,
    stores,
    favorites,
    toggleFavorite,
    addToCart,
    location,
  } = useMarketplace();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const sortedActiveProducts = products
    .filter((p) => p.status === 'active')
    .sort((a, b) => {
      const aPromoted = isProductActivelyPromoted(a) ? 1 : 0;
      const bPromoted = isProductActivelyPromoted(b) ? 1 : 0;
      if (aPromoted !== bPromoted) return bPromoted - aPromoted;
      return b.createdAt.localeCompare(a.createdAt);
    });
  const promotedCount = sortedActiveProducts.filter((p) => isProductActivelyPromoted(p)).length;
  const activeProducts = sortedActiveProducts.slice(0, Math.max(4, Math.min(8, promotedCount + 4)));
  const activeServices = services.filter((s) => s.status === 'active').slice(0, 3);
  const featuredStores = stores.filter((s) => s.status === 'active').slice(0, 6);
  const verifiedStoreIds = new Set(stores.filter((s) => s.verified).map((s) => s.id));

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/explore?q=${encodeURIComponent(trimmed)}` : '/explore');
  };

  const goCategory = (slug: CategorySlug) => {
    navigate(`/explore?category=${encodeURIComponent(slug)}`);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-10 sm:space-y-14">
      {/* Welcome & Split Hero */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-center">
          <p className="text-sm font-medium text-[#2457D6]">
            {getGreeting()} · {location}
          </p>
          <h1 className="mt-2 text-3xl sm:text-5xl font-extrabold tracking-tight text-[#172C35] leading-[1.08]">
            Find what you need.
          </h1>
          <p className="mt-3 text-base text-slate-600 max-w-xl leading-relaxed">
            Shop products and discover services around you. Everything You Need. All in One Place.
          </p>

          {/* Search bar */}
          <form onSubmit={handleSearch} className="mt-6 flex items-center gap-2 bg-white border border-slate-200 rounded-2xl p-1.5 pl-4 focus-within:border-[#2457D6] transition-colors">
            <Search className="w-5 h-5 text-slate-400 shrink-0" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products, services and stores..."
              aria-label="Search products, services and stores"
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-[15px] text-[#172C35] placeholder:text-slate-400 focus:outline-none py-2"
            />
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-[#2457D6] text-white text-sm font-semibold hover:bg-[#1B46B3] transition-colors whitespace-nowrap shrink-0"
            >
              Search
            </button>
          </form>

          {/* Two Primary Shortcuts */}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 max-w-xl">
            <Link
              to="/explore?tab=products"
              className="group min-h-[68px] rounded-2xl bg-white border border-slate-200 px-4 py-3 flex items-center justify-between gap-2 hover:border-[#2457D6] transition-colors"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#172C35] group-hover:text-[#2457D6] transition-colors truncate">
                  Shop Products
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">Fashion, food, tech</p>
              </div>
              <span className="w-9 h-9 rounded-xl bg-[#2457D6]/10 text-[#2457D6] flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </span>
            </Link>

            <Link
              to="/explore?tab=services"
              className="group min-h-[68px] rounded-2xl bg-white border border-slate-200 px-4 py-3 flex items-center justify-between gap-2 hover:border-[#172C35] transition-colors"
            >
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#172C35] truncate">
                  Explore Services
                </p>
                <p className="text-xs text-slate-500 mt-0.5 truncate">Braids, cuts, repairs</p>
              </div>
              <span className="w-9 h-9 rounded-xl bg-[#B8E34A]/50 text-[#172C35] flex items-center justify-center shrink-0">
                <CalendarClock className="w-4 h-4" />
              </span>
            </Link>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="relative w-full h-56 sm:h-72 lg:h-full lg:min-h-[340px] rounded-3xl overflow-hidden bg-slate-200 border border-slate-200/70">
            <img
              src={HERO_IMAGE}
              alt="Modern YardPlug marketplace showcase featuring leather tote, sneakers, earbuds, and skincare"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#172C35]/75 via-[#172C35]/15 to-transparent" />
            <div className="absolute bottom-4 left-4 right-4 text-white">
              <p className="text-xs font-medium text-[#B8E34A]">Oye-Ekiti &amp; FUOYE</p>
              <p className="mt-1 text-base sm:text-lg font-bold leading-snug">
                Independent sellers and trusted local studios in one place.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Install prompt banner if supported */}
      <PWAInstallButton variant="banner" />

      {/* Categories */}
      <section aria-labelledby="categories-heading">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 id="categories-heading" className="text-lg sm:text-xl font-bold text-[#172C35]">
            Browse categories
          </h2>
          <Link
            to="/explore"
            className="text-xs sm:text-sm font-semibold text-[#2457D6] inline-flex items-center gap-1 hover:underline whitespace-nowrap shrink-0"
          >
            View all
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 sm:gap-3">
          {categories.map((cat) => {
            const Icon = CATEGORY_ICONS[cat.slug] ?? ShoppingBag;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => goCategory(cat.slug)}
                className="group flex flex-col items-center justify-center rounded-2xl bg-white border border-slate-200/80 p-3 min-h-[82px] hover:border-[#2457D6] transition-colors"
              >
                <span className="w-9 h-9 rounded-xl bg-[#F5F7FA] text-[#2457D6] flex items-center justify-center group-hover:bg-[#2457D6] group-hover:text-white transition-colors">
                  <Icon className="w-4 h-4" />
                </span>
                <span className="mt-2 text-[11px] sm:text-xs font-medium text-[#172C35] text-center leading-tight line-clamp-1">
                  {cat.name}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Featured Products */}
      <section aria-labelledby="featured-products-heading">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 id="featured-products-heading" className="text-lg sm:text-xl font-bold text-[#172C35]">
              Featured products
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Everyday goods from approved sellers near you.
            </p>
          </div>
          <Link
            to="/explore?tab=products"
            className="text-xs sm:text-sm font-semibold text-[#2457D6] inline-flex items-center gap-1 hover:underline whitespace-nowrap shrink-0"
          >
            See products
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
        {activeProducts.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#172C35]">No products listed yet</p>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Verified vendors can publish products from their Seller Dashboard.
              </p>
            </div>
            <Link
              to="/sell"
              className="min-h-[40px] px-4 rounded-xl bg-[#2457D6] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#1B46B3] transition-colors shrink-0 self-start sm:self-auto"
            >
              Start selling
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {activeProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isFavorite={favorites.includes(product.id)}
                isVerifiedVendor={verifiedStoreIds.has(product.storeId)}
                onToggleFavorite={toggleFavorite}
                onQuickAdd={(p) => addToCart(p, 1)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Popular Services */}
      <section aria-labelledby="popular-services-heading">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div>
            <h2 id="popular-services-heading" className="text-lg sm:text-xl font-bold text-[#172C35]">
              Popular services
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Book appointments directly with local professionals.
            </p>
          </div>
          <Link
            to="/explore?tab=services"
            className="text-xs sm:text-sm font-semibold text-[#2457D6] inline-flex items-center gap-1 hover:underline whitespace-nowrap shrink-0"
          >
            See services
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
        {activeServices.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#172C35]">No services listed yet</p>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Approved local providers can publish bookable services once verified.
              </p>
            </div>
            <Link
              to="/sell"
              className="min-h-[40px] px-4 rounded-xl bg-[#172C35] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity shrink-0 self-start sm:self-auto"
            >
              Offer a service
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {activeServices.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                isFavorite={favorites.includes(service.id)}
                isVerifiedVendor={verifiedStoreIds.has(service.storeId)}
                onToggleFavorite={toggleFavorite}
              />
            ))}
          </div>
        )}
      </section>

      {/* Featured Stores */}
      <section aria-labelledby="featured-stores-heading">
        <div className="flex items-center justify-between gap-4 mb-4">
          <h2 id="featured-stores-heading" className="text-lg sm:text-xl font-bold text-[#172C35]">
            Featured stores
          </h2>
          <Link
            to="/explore"
            className="text-xs sm:text-sm font-semibold text-[#2457D6] inline-flex items-center gap-1 hover:underline whitespace-nowrap shrink-0"
          >
            Explore all
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
        {featuredStores.length === 0 ? (
          <div className="rounded-2xl bg-white border border-slate-200/80 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#172C35]">No verified stores yet</p>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Apply for a YardPlug vendor account to launch your store around Oye-Ekiti and FUOYE.
              </p>
            </div>
            <Link
              to="/sell"
              className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-[#172C35] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 hover:border-[#2457D6] transition-colors shrink-0 self-start sm:self-auto"
            >
              Become a vendor
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {featuredStores.map((store) => {
              const monogram = store.name
                .split(' ')
                .slice(0, 2)
                .map((w) => w[0])
                .join('')
                .toUpperCase();
              const bgTone =
                store.accentTone === 'lime'
                  ? 'bg-[#B8E34A] text-[#172C35]'
                  : store.accentTone === 'charcoal'
                    ? 'bg-[#172C35] text-white'
                    : store.accentTone === 'slate'
                      ? 'bg-slate-200 text-[#172C35]'
                      : 'bg-[#2457D6] text-white';
              return (
                <Link
                  key={store.id}
                  to={`/stores/${store.id}`}
                  className="flex items-center gap-3.5 rounded-2xl bg-white border border-slate-200/80 p-4 hover:border-[#2457D6] transition-colors"
                >
                  <div className={`w-12 h-12 rounded-2xl ${bgTone} font-bold text-sm flex items-center justify-center shrink-0 overflow-hidden border border-slate-100`}>
                    {store.logoUrl ? (
                      <img src={store.logoUrl} alt={store.name} className="w-full h-full object-cover" />
                    ) : (
                      monogram
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-extrabold text-[#172C35] truncate">{store.name}</p>
                      {store.verified && <VerifiedBlueTick size="md" />}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {store.tagline || store.category} · <MapPin className="w-3 h-3 inline -mt-0.5 mr-0.5" />
                      {store.location}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Vendor CTA Banner */}
      <section className="rounded-3xl bg-[#172C35] text-white p-6 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="max-w-xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#B8E34A]">
            <Store className="w-4 h-4" />
            <span>Sell on YardPlug</span>
          </div>
          <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold leading-tight">
            Open your store in Oye-Ekiti and reach more buyers.
          </h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            List products, manage inventory, accept service bookings, and track orders from your phone — one account for buying and selling.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            to="/why-sell"
            className="min-h-[48px] px-5 rounded-xl border border-white/25 text-white text-sm font-semibold inline-flex items-center justify-center hover:bg-white/10 transition whitespace-nowrap"
          >
            Why sell on YardPlug
          </Link>
          <Link
            to="/sell"
            className="min-h-[48px] px-6 rounded-xl bg-[#B8E34A] text-[#172C35] text-sm font-bold inline-flex items-center justify-center gap-2 hover:brightness-95 transition whitespace-nowrap"
          >
            Start selling
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>
    </div>
  );
};
