import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Globe,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Settings,
  Share2,
  ShieldAlert,
  Star,
  Store as StoreIcon,
  Users,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMarketplace } from '../../app/MarketplaceContext';
import { ProductCard } from '../../components/ProductCard';
import { PresenceBadge } from '../../components/PresenceBadge';
import { ServiceCard } from '../../components/ServiceCard';
import { VerifiedBlueTick } from '../../components/VerificationBadge';
import { usePresenceMap } from '../../hooks/usePresence';
import { db, firebaseConfigured } from '../../lib/firebase';
import { Product, Service, Store } from '../../types/marketplace';
import { formatDateUTC } from '../../utils/format';
import { getStoreRatingStats } from '../../utils/ratings';
import { buildCanonicalListingUrl, buildWhatsAppUrl, getStoreInquiryMessage } from '../../utils/whatsapp';

const toIso = (v: unknown): string => {
  if (v && typeof (v as { toDate?: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof v === 'string' && v) return v;
  return new Date().toISOString();
};

export const StoreProfilePage: React.FC = () => {
  const { storeId } = useParams<{ storeId: string }>();
  const navigate = useNavigate();
  const {
    stores,
    storesLoaded,
    products,
    services,
    reviews,
    addReview,
    favorites,
    toggleFavorite,
    addToCart,
    profile,
    firebaseUser,
    isDemoMode,
    userInterests,
    toggleFollowStore,
    startOrOpenConversation,
    pushToast,
  } = useMarketplace();

  const contextStore = useMemo(
    () => stores.find((s) => s.id === storeId && s.status === 'active') ?? null,
    [storeId, stores]
  );

  const [fetchedStore, setFetchedStore] = useState<Store | null>(null);
  const [fetchedProducts, setFetchedProducts] = useState<Product[]>([]);
  const [fetchedServices, setFetchedServices] = useState<Service[]>([]);
  const [directLoading, setDirectLoading] = useState<boolean>(Boolean(firebaseConfigured && storeId));
  const [directDone, setDirectDone] = useState<boolean>(!firebaseConfigured || !storeId);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  useEffect(() => {
    let active = true;
    setFetchedStore(null);
    setFetchedProducts([]);
    setFetchedServices([]);

    if (!firebaseConfigured || !storeId) {
      setDirectLoading(false);
      setDirectDone(true);
      return;
    }

    setDirectLoading(true);
    setDirectDone(false);

    const loadDirectStore = async () => {
      try {
        const snap = await getDoc(doc(db, 'stores', storeId));
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          if (data.status === 'active') {
            const safeReviewCount = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
            setFetchedStore({
              ...(data as unknown as Store),
              id: snap.id,
              rating: safeReviewCount > 0 ? Number(data.rating || 0) : 0,
              reviewCount: safeReviewCount,
              followersCount: Math.max(0, Math.trunc(Number(data.followersCount || 0))),
              verifiedPaidAt: data.verifiedPaidAt ? toIso(data.verifiedPaidAt) : undefined,
              createdAt: toIso(data.createdAt),
              updatedAt: toIso(data.updatedAt),
            });

            const [prodSnap, srvSnap] = await Promise.all([
              getDocs(
                query(
                  collection(db, 'products'),
                  where('storeId', '==', storeId),
                  where('status', '==', 'active'),
                  limit(60)
                )
              ).catch(() => null),
              getDocs(
                query(
                  collection(db, 'services'),
                  where('storeId', '==', storeId),
                  where('status', '==', 'active'),
                  limit(60)
                )
              ).catch(() => null),
            ]);
            if (!active) return;
            if (prodSnap) {
              setFetchedProducts(
                prodSnap.docs.map((d) => {
                  const pData = d.data() as Record<string, unknown>;
                  const rc = Math.max(0, Math.trunc(Number(pData.reviewCount || 0)));
                  return {
                    ...(pData as unknown as Product),
                    id: d.id,
                    rating: rc > 0 ? Number(pData.rating || 0) : 0,
                    reviewCount: rc,
                    promotedUntil: pData.promotedUntil ? toIso(pData.promotedUntil) : undefined,
                    activePromotionId: pData.activePromotionId ? String(pData.activePromotionId) : undefined,
                    createdAt: toIso(pData.createdAt),
                    updatedAt: toIso(pData.updatedAt),
                  };
                })
              );
            }
            if (srvSnap) {
              setFetchedServices(
                srvSnap.docs.map((d) => {
                  const sData = d.data() as Record<string, unknown>;
                  const rc = Math.max(0, Math.trunc(Number(sData.reviewCount || 0)));
                  return {
                    ...(sData as unknown as Service),
                    id: d.id,
                    rating: rc > 0 ? Number(sData.rating || 0) : 0,
                    reviewCount: rc,
                    createdAt: toIso(sData.createdAt),
                    updatedAt: toIso(sData.updatedAt),
                  };
                })
              );
            }
          }
        }
      } catch (err) {
        console.warn('Direct store lookup failed:', err);
      } finally {
        if (active) {
          setDirectLoading(false);
          setDirectDone(true);
        }
      }
    };

    void loadDirectStore();
    return () => {
      active = false;
    };
  }, [storeId]);

  const store = contextStore ?? fetchedStore;
  const { presenceMap, nowMs } = usePresenceMap([store?.ownerUid]);

  const storeProducts = useMemo(() => {
    if (!store) return [];
    const map = new Map<string, Product>();
    fetchedProducts.forEach((p) => {
      if (p.storeId === store.id && p.status === 'active') map.set(p.id, p);
    });
    products.forEach((p) => {
      if (p.storeId === store.id && p.status === 'active') map.set(p.id, p);
    });
    return Array.from(map.values());
  }, [fetchedProducts, products, store]);

  const storeServices = useMemo(() => {
    if (!store) return [];
    const map = new Map<string, Service>();
    fetchedServices.forEach((s) => {
      if (s.storeId === store.id && s.status === 'active') map.set(s.id, s);
    });
    services.forEach((s) => {
      if (s.storeId === store.id && s.status === 'active') map.set(s.id, s);
    });
    return Array.from(map.values());
  }, [fetchedServices, services, store]);

  if (!store && (!storesLoaded || directLoading || !directDone)) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6 pb-12">
        <div className="h-5 w-20 bg-slate-200 rounded animate-pulse" />
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-5 animate-pulse">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-200 shrink-0" />
            <div className="space-y-2.5 flex-1">
              <div className="h-6 w-48 bg-slate-200 rounded" />
              <div className="h-4 w-72 max-w-full bg-slate-100 rounded" />
              <div className="h-3.5 w-56 bg-slate-100 rounded" />
            </div>
          </div>
          <div className="h-12 w-full bg-slate-100 rounded-xl" />
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 animate-pulse">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-56 bg-white border border-slate-200 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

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

  const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';
  const isOwnStore = Boolean(activeUid && store.ownerUid === activeUid);
  const isVerified = Boolean(store.verified);
  const isFollowing = userInterests.favouriteStores.includes(store.id);
  const followersCount = Math.max(0, Math.trunc(Number(store.followersCount ?? 0)));
  const ratingStats = getStoreRatingStats(store, storeProducts, storeServices, reviews);
  const directStoreReviews = reviews.filter((r) => r.targetId === store.id);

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
  const canonicalStoreUrl = buildCanonicalListingUrl(`/stores/${store.id}`);
  const whatsappUrl =
    store.enableWhatsAppContact && store.whatsappPhone
      ? buildWhatsAppUrl(store.whatsappPhone, getStoreInquiryMessage(store.name, canonicalStoreUrl))
      : '';

  const handleShareStore = async () => {
    const shareUrl = canonicalStoreUrl;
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

  const handleStoreReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewComment.trim().length < 3 || isOwnStore) return;
    await addReview(store.id, 'store', reviewRating, reviewComment);
    setReviewComment('');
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

      {/* Seller Profile Header */}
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
                  <span className="inline-flex items-center gap-1 text-[#172C35] font-semibold tabular-nums">
                    <Users className="w-3.5 h-3.5 text-[#2457D6]" />
                    {followersCount} {followersCount === 1 ? 'follower' : 'followers'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#172C35] font-semibold tabular-nums">
                    <Star
                      className={`w-3.5 h-3.5 ${
                        ratingStats.reviewCount > 0
                          ? 'fill-[#B8E34A] text-[#172C35]'
                          : 'text-slate-300'
                      }`}
                    />
                    {ratingStats.reviewCount > 0
                      ? `${ratingStats.rating.toFixed(1)} (${ratingStats.reviewCount})`
                      : 'No reviews yet'}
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
              {isOwnStore ? (
                <Link
                  to="/sell"
                  className="min-h-[42px] px-4 rounded-xl bg-[#172C35] text-white text-xs sm:text-sm font-bold hover:opacity-95 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <Settings className="w-4 h-4" />
                  Manage your store
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleFollowStore(store.id)}
                    className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 ${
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
                    className="min-h-[42px] px-4 rounded-xl bg-[#2457D6] text-white text-xs sm:text-sm font-bold hover:bg-[#1B46B3] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <MessageSquare className="w-4 h-4" />
                    Message seller
                  </button>
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <MessageSquare className="w-4 h-4" />
                      WhatsApp
                    </a>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => void handleShareStore()}
                className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white text-[#172C35] text-xs sm:text-sm font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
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

      {/* Store Reviews */}
      <section className="max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-[#172C35]">
            Store reviews ({directStoreReviews.length})
          </h2>
          {ratingStats.reviewCount > 0 && (
            <span className="text-xs font-semibold text-slate-600 tabular-nums">
              Overall store rating: {ratingStats.rating.toFixed(1)} ★ ({ratingStats.reviewCount} total)
            </span>
          )}
        </div>

        {!isOwnStore && (
          <form onSubmit={handleStoreReviewSubmit} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-[#172C35]" htmlFor="store-review">
                Rate this store
              </label>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setReviewRating(n)}
                    aria-label={`Rate ${n} stars`}
                    className="p-0.5"
                  >
                    <Star
                      className={`w-5 h-5 ${n <= reviewRating ? 'fill-[#B8E34A] text-[#172C35]' : 'text-slate-300'}`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="store-review"
              rows={2}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share your experience buying from this seller..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-[#2457D6] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-[#172C35] text-white text-sm font-semibold hover:bg-[#172C35]/90 transition-colors"
            >
              Post review
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-2xl">
          {directStoreReviews.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              No direct store reviews yet.
            </p>
          ) : (
            directStoreReviews.map((rev) => (
              <div key={rev.id} className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#172C35]">{rev.authorName}</p>
                  <p className="text-xs text-slate-500">{formatDateUTC(rev.createdAt)}</p>
                </div>
                <p className="mt-1 text-xs font-semibold text-[#172C35]">
                  {'★'.repeat(rev.rating)}
                  <span className="text-slate-300">{'★'.repeat(5 - rev.rating)}</span>
                </p>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{rev.comment}</p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
