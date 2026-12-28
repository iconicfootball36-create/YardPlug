import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { ProductCard } from '../../components/ProductCard';
import { ServiceCard } from '../../components/ServiceCard';
import { isProductActivelyPromoted } from '../../constants/promotionPlans';
import { NIGERIA_LOCATIONS } from '../../utils/format';

type ExploreTab = 'products' | 'services';
type SortKey = 'newest' | 'price_asc' | 'price_desc' | 'popular';

export const ExplorePage: React.FC = () => {
  const { products, services, stores, categories, favorites, toggleFavorite, addToCart } = useMarketplace();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const verifiedStoreIds = useMemo(
    () => new Set(stores.filter((s) => s.verified).map((s) => s.id)),
    [stores]
  );

  const initialTab = params.get('tab') === 'services' ? 'services' : 'products';
  const [tab, setTab] = useState<ExploreTab>(initialTab);
  const [search, setSearch] = useState(params.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState(params.get('category') || 'all');
  const [selectedLocation, setSelectedLocation] = useState('all');
  const [maxPriceNaira, setMaxPriceNaira] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [showFilters, setShowFilters] = useState(false);

  const handleTabChange = (next: ExploreTab) => {
    setTab(next);
    const updated = new URLSearchParams(params);
    updated.set('tab', next);
    setParams(updated, { replace: true });
  };

  const resetFilters = () => {
    setSearch('');
    setSelectedCategory('all');
    setSelectedLocation('all');
    setMaxPriceNaira('');
    setSortBy('newest');
    setParams({}, { replace: true });
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const maxKobo = maxPriceNaira ? Number(maxPriceNaira) * 100 : Infinity;
    const list = products.filter((p) => {
      if (p.status !== 'active') return false;
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (selectedLocation !== 'all' && p.location !== selectedLocation) return false;
      if (Number.isFinite(maxKobo) && p.priceKobo > maxKobo) return false;
      if (
        q &&
        !`${p.title} ${p.description} ${p.vendorName} ${p.category} ${p.location}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.priceKobo - b.priceKobo;
      if (sortBy === 'price_desc') return b.priceKobo - a.priceKobo;
      const aPromoted = isProductActivelyPromoted(a) ? 1 : 0;
      const bPromoted = isProductActivelyPromoted(b) ? 1 : 0;
      if (aPromoted !== bPromoted) return bPromoted - aPromoted;
      if (sortBy === 'popular') return b.reviewCount - a.reviewCount;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [maxPriceNaira, products, search, selectedCategory, selectedLocation, sortBy]);

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    const maxKobo = maxPriceNaira ? Number(maxPriceNaira) * 100 : Infinity;
    const list = services.filter((s) => {
      if (s.status !== 'active') return false;
      if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
      if (selectedLocation !== 'all' && s.location !== selectedLocation) return false;
      if (Number.isFinite(maxKobo) && s.startingPriceKobo > maxKobo) return false;
      if (
        q &&
        !`${s.title} ${s.description} ${s.providerName} ${s.category} ${s.location}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.startingPriceKobo - b.startingPriceKobo;
      if (sortBy === 'price_desc') return b.startingPriceKobo - a.startingPriceKobo;
      if (sortBy === 'popular') return b.reviewCount - a.reviewCount;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [maxPriceNaira, search, selectedCategory, selectedLocation, services, sortBy]);

  const resultCount = tab === 'products' ? filteredProducts.length : filteredServices.length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">Explore</h1>
          <p className="text-sm text-slate-600 mt-1">
            Discover products and bookable services from independent vendors.
          </p>
        </div>

        {/* Products / Services Segmented Control */}
        <div
          className="inline-flex p-1 rounded-xl bg-slate-200/70 self-start sm:self-auto"
          role="tablist"
          aria-label="Listing type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'products'}
            onClick={() => handleTabChange('products')}
            className={`min-h-[40px] px-5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              tab === 'products'
                ? 'bg-white text-[#172C35] shadow-sm'
                : 'text-slate-600 hover:text-[#172C35]'
            }`}
          >
            Products
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'services'}
            onClick={() => handleTabChange('services')}
            className={`min-h-[40px] px-5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
              tab === 'services'
                ? 'bg-white text-[#172C35] shadow-sm'
                : 'text-slate-600 hover:text-[#172C35]'
            }`}
          >
            Services
          </button>
        </div>
      </div>

      {/* Search + Filter Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3.5 min-h-[46px] focus-within:border-[#2457D6]">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${tab}, stores, or areas...`}
            className="flex-1 min-w-0 bg-transparent text-sm text-[#172C35] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="p-1 text-slate-400 hover:text-[#172C35]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className="min-h-[46px] px-4 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-[#172C35] inline-flex items-center justify-center gap-2 hover:border-[#2457D6] transition-colors shrink-0 sm:hidden"
        >
          <SlidersHorizontal className="w-4 h-4" />
          Filters
        </button>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          aria-label="Sort results"
          className="min-h-[46px] px-3.5 rounded-xl bg-white border border-slate-200 text-sm font-medium text-[#172C35] focus:border-[#2457D6] focus:outline-none"
        >
          <option value="newest">Sort: Newest</option>
          <option value="popular">Sort: Popular</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
        </select>
      </div>

      {/* Category Filter Row */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`min-h-[38px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors border ${
            selectedCategory === 'all'
              ? 'bg-[#172C35] text-white border-[#172C35]'
              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
          }`}
        >
          All Categories
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSelectedCategory(cat.slug)}
            className={`min-h-[38px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors border ${
              selectedCategory === cat.slug
                ? 'bg-[#2457D6] text-white border-[#2457D6]'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Secondary Filter Controls */}
      <div
        className={`${showFilters ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-slate-200 rounded-2xl p-4`}
      >
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="filter-location">
            Location
          </label>
          <select
            id="filter-location"
            value={selectedLocation}
            onChange={(e) => setSelectedLocation(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-[#172C35] focus:border-[#2457D6] focus:outline-none"
          >
            <option value="all">All Locations</option>
            {NIGERIA_LOCATIONS.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1.5" htmlFor="filter-price">
            Maximum price (₦)
          </label>
          <input
            id="filter-price"
            type="number"
            min={0}
            step={500}
            value={maxPriceNaira}
            onChange={(e) => setMaxPriceNaira(e.target.value)}
            placeholder="No limit"
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-[#172C35] focus:border-[#2457D6] focus:outline-none tabular-nums"
          />
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={resetFilters}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 text-sm font-semibold text-[#172C35] hover:bg-slate-50 transition-colors"
          >
            Reset filters
          </button>
        </div>
      </div>

      <p className="text-xs font-medium text-slate-500 tabular-nums">
        Showing {resultCount} {tab === 'products' ? 'product' : 'service'}
        {resultCount === 1 ? '' : 's'}
      </p>

      {resultCount === 0 ? (
        !search.trim() &&
        selectedCategory === 'all' &&
        selectedLocation === 'all' &&
        !maxPriceNaira &&
        (tab === 'products' ? !products.some((p) => p.status === 'active') : !services.some((s) => s.status === 'active')) ? (
          <EmptyState
            Icon={Search}
            title={`No ${tab} published yet`}
            description={`Approved YardPlug vendors can publish ${tab} from their Seller Dashboard.`}
            actionLabel="Start selling"
            onAction={() => navigate('/sell')}
          />
        ) : (
          <EmptyState
            Icon={Search}
            title="No matches found"
            description="Try broadening your search term, clearing the price cap, or switching between Products and Services."
            actionLabel="Clear all filters"
            onAction={resetFilters}
          />
        )
      ) : tab === 'products' ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {filteredProducts.map((product) => (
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
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredServices.map((service) => (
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
    </div>
  );
};
