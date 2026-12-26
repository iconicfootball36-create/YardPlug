import React from 'react';
import { ArrowLeft, MapPin, MessageSquare, Star, Store as StoreIcon } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMarketplace } from '../../app/MarketplaceContext';
import { ProductCard } from '../../components/ProductCard';
import { ServiceCard } from '../../components/ServiceCard';
import { VerifiedBlueTick } from '../../components/VerificationBadge';

export const StoreProfilePage: React.FC = () => {
  const { storeId } = useParams<{ storeId: string }>();
  const navigate = useNavigate();
  const {
    stores,
    products,
    services,
    favorites,
    toggleFavorite,
    addToCart,
    profile,
    userInterests,
    toggleFollowStore,
    startOrOpenConversation,
  } = useMarketplace();

  const store = stores.find((s) => s.id === storeId && s.status === 'active') ?? null;

  if (!store) {
    return (
      <div className="max-w-3xl mx-auto px-4 pt-12 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center">
          <StoreIcon className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-bold text-[#172C35]">Seller store not found</h1>
        <p className="text-sm text-slate-500">
          This store may be paused or no longer active on YardPlug.
        </p>
        <Link
          to="/explore"
          className="inline-flex min-h-[42px] px-5 rounded-xl bg-[#2457D6] text-white text-sm font-semibold items-center"
        >
          Browse marketplace
        </Link>
      </div>
    );
  }

  const storeProducts = products.filter((p) => p.storeId === store.id && p.status === 'active');
  const storeServices = services.filter((s) => s.storeId === store.id && s.status === 'active');
  const isVerified = Boolean(store.verified);
  const isFollowing = userInterests.favouriteStores.includes(store.id);
  const monogram = store.name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-8 pb-10">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#172C35] hover:text-[#2457D6]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back
      </button>

      {/* Buyer-facing Seller Profile Header */}
      <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start sm:items-center gap-4 min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#172C35] text-white text-xl sm:text-2xl font-extrabold flex items-center justify-center shrink-0">
            {monogram || 'YP'}
          </div>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35] tracking-tight">
                {store.name}
              </h1>
              {isVerified && <VerifiedBlueTick showLabel size="lg" />}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 font-medium">
              <span>{store.category}</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#2457D6]" />
                {store.location}
              </span>
              <span className="inline-flex items-center gap-1 text-[#172C35] font-semibold">
                <Star className="w-3.5 h-3.5 fill-[#B8E34A] text-[#172C35]" />
                {store.rating.toFixed(1)} ({store.reviewCount})
              </span>
            </div>
            {store.description && (
              <p className="text-sm text-slate-600 leading-relaxed max-w-2xl pt-0.5">
                {store.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void toggleFollowStore(store.id)}
            className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-colors ${
              isFollowing
                ? 'bg-[#2457D6]/10 text-[#2457D6] border-[#2457D6]/30'
                : 'bg-white text-[#172C35] border-slate-200 hover:bg-slate-50'
            }`}
          >
            {isFollowing ? 'Following store' : 'Follow store'}
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!profile) {
                navigate('/auth');
                return;
              }
              const convId = await startOrOpenConversation({
                storeId: store.id,
                vendorUid: store.ownerUid,
                storeName: store.name,
              });
              if (convId) navigate(`/messages/${convId}`);
            }}
            className="min-h-[42px] px-4 rounded-xl bg-[#2457D6] text-white text-xs sm:text-sm font-bold hover:bg-[#1B46B3] inline-flex items-center gap-2"
          >
            <MessageSquare className="w-4 h-4" />
            Message seller
          </button>
        </div>
      </section>

      {storeProducts.length === 0 && storeServices.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          This seller has not published any active products or services yet.
        </div>
      ) : (
        <>
          {storeProducts.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-lg sm:text-xl font-bold text-[#172C35]">
                Products ({storeProducts.length})
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                {storeProducts.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    isFavorite={favorites.includes(product.id)}
                    isVerifiedVendor={isVerified}
                    onToggleFavorite={toggleFavorite}
                    onQuickAdd={(p) => addToCart(p, 1)}
                  />
                ))}
              </div>
            </section>
          )}

          {storeServices.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-lg sm:text-xl font-bold text-[#172C35]">
                Services ({storeServices.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {storeServices.map((service) => (
                  <ServiceCard
                    key={service.id}
                    service={service}
                    isFavorite={favorites.includes(service.id)}
                    isVerifiedVendor={isVerified}
                    onToggleFavorite={toggleFavorite}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
