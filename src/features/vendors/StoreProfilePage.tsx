import React from 'react';
import {
  ArrowLeft,
  Clock,
  Globe,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Share2,
  ShieldAlert,
  Star,
  Store as StoreIcon,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMarketplace } from '../../app/MarketplaceContext';
import { ProductCard } from '../../components/ProductCard';
import { PresenceBadge } from '../../components/PresenceBadge';
import { ServiceCard } from '../../components/ServiceCard';
import { VerifiedBlueTick } from '../../components/VerificationBadge';
import { usePresenceMap } from '../../hooks/usePresence';
import { buildWhatsAppUrl, getStoreInquiryMessage } from '../../utils/whatsapp';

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
    pushToast,
  } = useMarketplace();

  const store = stores.find((s) => s.id === storeId && s.status === 'active') ?? null;
  const { presenceMap, nowMs } = usePresenceMap([store?.ownerUid]);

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
  const hasSocialUrl = Boolean(
    store.socialHandle && /^https?:\/\//i.test(store.socialHandle.trim())
  );
  const showPublicPhone = Boolean(store.enableWhatsAppContact);
  const whatsappUrl =
    store.enableWhatsAppContact && store.whatsappPhone
      ? buildWhatsAppUrl(store.whatsappPhone, getStoreInquiryMessage(store.name))
      : '';

  const handleShareStore = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: store.name, text: `Visit ${store.name} on YardPlug`, url: shareUrl });
        return;
      } catch {
        // cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast('Link copied', 'Store link copied to clipboard.', 'success');
    } catch {
      pushToast('Copy link', shareUrl, 'info');
    }
  };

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
      <section className="bg-white border border-slate-200 rounded-3xl overflow-hidden">
        {store.bannerUrl && (
          <div className="h-36 sm:h-48 w-full bg-slate-100 overflow-hidden border-b border-slate-100">
            <img
              src={store.bannerUrl}
              alt={`${store.name} cover`}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="p-5 sm:p-8 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#172C35] text-white text-xl sm:text-2xl font-extrabold flex items-center justify-center shrink-0 overflow-hidden border border-slate-200 ${
                  store.bannerUrl ? '-mt-12 sm:-mt-14 ring-4 ring-white shadow-sm' : ''
                }`}
              >
                {store.logoUrl ? (
                  <img
                    src={store.logoUrl}
                    alt={store.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  monogram || 'YP'
                )}
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35] tracking-tight">
                    {store.name}
                  </h1>
                  {isVerified && <VerifiedBlueTick showLabel size="lg" />}
                </div>
                {store.tagline && (
                  <p className="text-sm font-semibold text-[#2457D6]">{store.tagline}</p>
                )}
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
                  <PresenceBadge presence={presenceMap[store.ownerUid]} prefix="Seller" nowMs={nowMs} />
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
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2"
                >
                  <MessageSquare className="w-4 h-4" />
                  WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleShareStore()}
                className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white text-[#172C35] text-xs sm:text-sm font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5"
                aria-label="Share store"
              >
                <Share2 className="w-4 h-4 text-[#2457D6]" />
                Share
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 flex items-start gap-2 text-xs text-amber-900">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              YardPlug does not currently process or guarantee direct buyer–seller payments. Always inspect items in safe public locations before paying.
            </p>
          </div>

          {(store.address || store.businessHours || (showPublicPhone && store.contactPhone) || store.contactEmail || store.socialHandle) && (
            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs sm:text-sm text-slate-600">
              {store.address && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#2457D6] shrink-0" />
                  <span>{store.address}</span>
                </span>
              )}
              {store.businessHours && (
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#2457D6] shrink-0" />
                  <span>{store.businessHours}</span>
                </span>
              )}
              {showPublicPhone && store.contactPhone && (
                <a
                  href={`tel:${store.contactPhone.replace(/[^+\d]/g, '')}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[#172C35] hover:text-[#2457D6]"
                >
                  <Phone className="w-4 h-4 text-[#2457D6] shrink-0" />
                  <span>{store.contactPhone}</span>
                </a>
              )}
              {store.contactEmail && (
                <a
                  href={`mailto:${store.contactEmail}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[#172C35] hover:text-[#2457D6]"
                >
                  <Mail className="w-4 h-4 text-[#2457D6] shrink-0" />
                  <span>{store.contactEmail}</span>
                </a>
              )}
              {store.socialHandle && (
                hasSocialUrl ? (
                  <a
                    href={store.socialHandle.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-medium text-[#2457D6] hover:underline"
                  >
                    <Globe className="w-4 h-4 shrink-0" />
                    <span>{store.socialHandle.trim()}</span>
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Globe className="w-4 h-4 text-[#2457D6] shrink-0" />
                    <span>{store.socialHandle}</span>
                  </span>
                )
              )}
            </div>
          )}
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
