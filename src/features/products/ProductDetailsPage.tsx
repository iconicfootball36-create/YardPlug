import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  Minus,
  Plus,
  Settings,
  Share2,
  ShieldAlert,
  ShoppingBag,
  Star,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { ListingVisual } from '../../components/ListingVisual';
import { PresenceBadge } from '../../components/PresenceBadge';
import { ProductCard } from '../../components/ProductCard';
import { VerifiedBlueTick } from '../../components/VerificationBadge';
import { isProductActivelyPromoted } from '../../constants/promotionPlans';
import { usePresenceMap } from '../../hooks/usePresence';
import { db, firebaseConfigured } from '../../lib/firebase';
import { Product, Store } from '../../types/marketplace';
import { categoryLabel, formatDateUTC, formatNaira } from '../../utils/format';
import { getListingRatingStats } from '../../utils/ratings';
import { buildCanonicalListingUrl, buildWhatsAppUrl, getProductInquiryMessage } from '../../utils/whatsapp';

const toIso = (v: unknown): string => {
  if (v && typeof (v as { toDate?: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof v === 'string' && v) return v;
  return new Date().toISOString();
};

export const ProductDetailsPage: React.FC = () => {
  const { productId } = useParams();
  const navigate = useNavigate();
  const {
    products,
    productsLoaded,
    stores,
    favorites,
    toggleFavorite,
    addToCart,
    reviews,
    addReview,
    submitReport,
    userInterests,
    toggleFollowStore,
    startOrOpenConversation,
    trackPromotionProductView,
    profile,
    firebaseUser,
    isDemoMode,
    pushToast,
  } = useMarketplace();

  const contextProduct = useMemo(
    () => products.find((p) => p.id === productId) ?? null,
    [productId, products]
  );
  const [fetchedProduct, setFetchedProduct] = useState<Product | null>(null);
  const [fetchedStore, setFetchedStore] = useState<Store | null>(null);
  const [directLoading, setDirectLoading] = useState<boolean>(Boolean(firebaseConfigured && productId));
  const [directDone, setDirectDone] = useState<boolean>(!firebaseConfigured || !productId);

  useEffect(() => {
    let active = true;
    setFetchedProduct(null);
    setFetchedStore(null);
    if (!firebaseConfigured || !productId) {
      setDirectLoading(false);
      setDirectDone(true);
      return;
    }

    setDirectLoading(true);
    setDirectDone(false);
    const loadDirect = async () => {
      try {
        const snap = await getDoc(doc(db, 'products', productId));
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const rc = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          const loaded: Product = {
            ...(data as unknown as Product),
            id: snap.id,
            rating: rc > 0 ? Number(data.rating || 0) : 0,
            reviewCount: rc,
            promotedUntil: data.promotedUntil ? toIso(data.promotedUntil) : undefined,
            activePromotionId: data.activePromotionId ? String(data.activePromotionId) : undefined,
            createdAt: toIso(data.createdAt),
            updatedAt: toIso(data.updatedAt),
          };
          setFetchedProduct(loaded);
          if (loaded.storeId) {
            const storeSnap = await getDoc(doc(db, 'stores', loaded.storeId)).catch(() => null);
            if (active && storeSnap && storeSnap.exists()) {
              const sData = storeSnap.data() as Record<string, unknown>;
              const sRc = Math.max(0, Math.trunc(Number(sData.reviewCount || 0)));
              setFetchedStore({
                ...(sData as unknown as Store),
                id: storeSnap.id,
                rating: sRc > 0 ? Number(sData.rating || 0) : 0,
                reviewCount: sRc,
                followersCount: Math.max(0, Math.trunc(Number(sData.followersCount || 0))),
                verifiedPaidAt: sData.verifiedPaidAt ? toIso(sData.verifiedPaidAt) : undefined,
                createdAt: toIso(sData.createdAt),
                updatedAt: toIso(sData.updatedAt),
              });
            }
          }
        }
      } catch (err) {
        console.warn('Direct product lookup failed:', err);
      } finally {
        if (active) {
          setDirectLoading(false);
          setDirectDone(true);
        }
      }
    };
    void loadDirect();
    return () => {
      active = false;
    };
  }, [productId]);

  const product = contextProduct ?? fetchedProduct;
  const productStore = useMemo(
    () =>
      product
        ? stores.find((s) => s.id === product.storeId) ??
          (fetchedStore && fetchedStore.id === product.storeId ? fetchedStore : null)
        : null,
    [fetchedStore, product, stores]
  );

  const verifiedStoreIds = new Set(stores.filter((s) => s.verified).map((s) => s.id));
  const isVerifiedVendor = product
    ? verifiedStoreIds.has(product.storeId) || Boolean(productStore?.verified)
    : false;
  const isPromoted = product ? isProductActivelyPromoted(product) : false;
  const { presenceMap, nowMs } = usePresenceMap([product?.ownerUid]);
  const [qty, setQty] = useState(1);
  const [activeImg, setActiveImg] = useState(0);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');

  useEffect(() => {
    if (product && isPromoted && product.activePromotionId) {
      trackPromotionProductView(product.activePromotionId, product.ownerUid);
    }
  }, [isPromoted, product, trackPromotionProductView]);

  if (!product && (!productsLoaded || directLoading || !directDone)) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6 pb-12">
        <div className="h-5 w-28 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
          <div className="lg:col-span-7 aspect-[4/3] rounded-3xl bg-slate-200" />
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 space-y-4">
            <div className="h-4 w-32 bg-slate-100 rounded" />
            <div className="h-7 w-64 bg-slate-200 rounded" />
            <div className="h-8 w-36 bg-slate-200 rounded" />
            <div className="h-24 w-full bg-slate-100 rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <EmptyState
          Icon={ShoppingBag}
          title="Product not found"
          description="This listing may have been removed or paused by the vendor."
          actionLabel="Back to Explore"
          onAction={() => navigate('/explore')}
        />
      </div>
    );
  }

  const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';
  const isOwnListing = Boolean(activeUid && product.ownerUid === activeUid);
  const gallery = product.gallery?.length ? product.gallery : product.imageUrl ? [product.imageUrl] : [];
  const isFav = favorites.includes(product.id);
  const productReviews = reviews.filter((r) => r.targetId === product.id);
  const ratingStats = getListingRatingStats(product.id, product.rating, product.reviewCount, reviews);
  const related = products
    .filter((p) => p.id !== product.id && p.status === 'active')
    .slice(0, 4);

  const handleAdd = () => {
    addToCart(product, qty);
  };

  const canonicalProductUrl = buildCanonicalListingUrl(`/products/${product.id}`);
  const whatsappUrl =
    !isOwnListing && productStore?.enableWhatsAppContact && productStore?.whatsappPhone
      ? buildWhatsAppUrl(
          productStore.whatsappPhone,
          getProductInquiryMessage(
            product.title,
            product.vendorName,
            qty,
            formatNaira(product.priceKobo * qty),
            canonicalProductUrl
          )
        )
      : '';

  const handleShare = async () => {
    const shareUrl = canonicalProductUrl;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.title, text: `Check out ${product.title} on YardPlug`, url: shareUrl });
        return;
      } catch {
        // user cancelled or unavailable
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast('Link copied', 'Product link copied to clipboard.', 'success');
    } catch {
      pushToast('Copy link', shareUrl, 'info');
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewComment.trim().length < 3 || isOwnListing) return;
    await addReview(product.id, 'product', reviewRating, reviewComment);
    setReviewComment('');
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reportReason.trim().length < 5) return;
    await submitReport(product.id, 'product', reportReason);
    setReportReason('');
    setReportOpen(false);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-10">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/explore?tab=products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#172C35]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to products
        </Link>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#2457D6]"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share
          </button>
          {!isOwnListing && (
            <button
              type="button"
              onClick={() => setReportOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#172C35]"
            >
              <Flag className="w-3.5 h-3.5" />
              Report
            </button>
          )}
        </div>
      </div>

      {reportOpen && (
        <form onSubmit={handleReportSubmit} className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <p className="text-sm font-semibold text-[#172C35]">Report this listing</p>
          <textarea
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            rows={2}
            required
            minLength={5}
            placeholder="Describe the issue (e.g., misleading price, prohibited item, inaccurate details)."
            className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-[#2457D6] focus:outline-none"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[38px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold"
            >
              Submit report
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Gallery */}
        <div className="lg:col-span-7 space-y-3">
          <div className="aspect-[4/3] w-full rounded-3xl overflow-hidden bg-slate-100 border border-slate-200/80">
            <ListingVisual
              src={gallery[activeImg] ?? product.imageUrl}
              alt={product.title}
              variant={product.visualVariant}
            />
          </div>
          {gallery.length > 1 && (
            <div className="flex gap-3 overflow-x-auto no-scrollbar">
              {gallery.map((img, i) => (
                <button
                  key={img + i}
                  type="button"
                  onClick={() => setActiveImg(i)}
                  className={`w-20 h-16 rounded-xl overflow-hidden border-2 shrink-0 ${
                    activeImg === i ? 'border-[#2457D6]' : 'border-transparent'
                  }`}
                >
                  <img src={img} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Purchase Module */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-5 lg:sticky lg:top-24">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {isPromoted && (
                  <span className="px-2 py-0.5 rounded-md bg-[#172C35] text-[#B8E34A] text-[10px] font-bold uppercase tracking-wide">
                    Promoted
                  </span>
                )}
                <p className="text-xs font-medium text-slate-500">
                  {categoryLabel(product.category)} · {product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}
                </p>
              </div>
              <h1 className="mt-1.5 text-2xl font-extrabold text-[#172C35] leading-snug">
                {product.title}
              </h1>
              <p className="mt-3 text-3xl font-extrabold text-[#2457D6] tabular-nums">
                {formatNaira(product.priceKobo)}
              </p>
            </div>

            <div className="space-y-3 py-3 border-y border-slate-100">
              <Link
                to={`/stores/${product.storeId}`}
                className="flex items-center gap-3 group rounded-xl p-1 -m-1 hover:bg-slate-50 transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-[#172C35] text-white text-xs font-bold flex items-center justify-center shrink-0 overflow-hidden border border-slate-200">
                  {productStore?.logoUrl ? (
                    <img src={productStore.logoUrl} alt={product.vendorName} className="w-full h-full object-cover" />
                  ) : (
                    product.vendorName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-[#172C35] group-hover:text-[#2457D6] truncate">
                      {product.vendorName}
                    </span>
                    {isVerifiedVendor && <VerifiedBlueTick showLabel size="md" />}
                  </div>
                  <p className="text-xs text-slate-500 inline-flex items-center gap-1 mt-0.5 flex-wrap tabular-nums">
                    <MapPin className="w-3 h-3" />
                    {product.location} ·{' '}
                    {ratingStats.reviewCount > 0
                      ? `★ ${ratingStats.rating.toFixed(1)} (${ratingStats.reviewCount})`
                      : 'No reviews yet'}{' '}
                    · View store
                  </p>
                  <div className="mt-1">
                    <PresenceBadge presence={presenceMap[product.ownerUid]} prefix="Seller" nowMs={nowMs} />
                  </div>
                </div>
              </Link>

              {isOwnListing ? (
                <Link
                  to="/sell"
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#172C35] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-95"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Manage your listing in Seller Dashboard
                </Link>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleFollowStore(product.storeId)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      userInterests.favouriteStores.includes(product.storeId)
                        ? 'bg-[#2457D6]/10 text-[#2457D6] border-[#2457D6]/30'
                        : 'bg-white text-[#172C35] border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {userInterests.favouriteStores.includes(product.storeId) ? 'Following store' : 'Follow store'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!profile) {
                        navigate('/auth');
                        return;
                      }
                      const convId = await startOrOpenConversation({
                        storeId: product.storeId,
                        vendorUid: product.ownerUid,
                        storeName: product.vendorName,
                        listingTitle: product.title,
                        listingUrl: `/products/${product.id}`,
                      });
                      if (convId) navigate(`/messages/${convId}`);
                    }}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center justify-center gap-1.5 hover:bg-slate-50"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[#2457D6]" />
                    Message seller
                  </button>
                </div>
              )}
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">{product.description}</p>

            {/* Quantity */}
            {!isOwnListing && (
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[#172C35]">Quantity</span>
                <div className="inline-flex items-center gap-3 border border-slate-200 rounded-xl px-2 py-1">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-100"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="min-w-[24px] text-center text-sm font-bold tabular-nums">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(Math.max(1, product.stock), q + 1))}
                    className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-100"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  <MessageSquare className="w-4 h-4" />
                  Buy on WhatsApp
                </a>
              )}
              {!isOwnListing && (
                <div className="grid grid-cols-5 gap-2.5">
                  <button
                    type="button"
                    onClick={handleAdd}
                    disabled={product.stock <= 0}
                    className="col-span-4 min-h-[46px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors disabled:opacity-40 inline-flex items-center justify-center gap-2"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {product.stock > 0 ? 'Save to cart' : 'Out of stock'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(product.id)}
                    aria-label={isFav ? 'Remove favourite' : 'Save favourite'}
                    className="col-span-1 min-h-[46px] rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50"
                  >
                    <Heart className={`w-5 h-5 ${isFav ? 'fill-[#2457D6] text-[#2457D6]' : 'text-[#172C35]'}`} />
                  </button>
                </div>
              )}
              <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 flex items-start gap-2 text-[11px] text-amber-900">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  YardPlug does not currently process or guarantee payments made directly between buyers and sellers. Inspect items in safe public locations before paying.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="max-w-3xl space-y-5">
        <h2 className="text-xl font-bold text-[#172C35]">Buyer reviews ({productReviews.length})</h2>
        {!isOwnListing && (
          <form onSubmit={handleReviewSubmit} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-[#172C35]" htmlFor="prod-review">
                Leave a review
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
              id="prod-review"
              rows={2}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share how this item looks or performs..."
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
          {productReviews.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No reviews yet. Be the first buyer to review this product.</p>
          ) : (
            productReviews.map((rev) => (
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

      {/* Related Products */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-[#172C35]">Related products</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
          {related.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              isFavorite={favorites.includes(p.id)}
              isVerifiedVendor={verifiedStoreIds.has(p.storeId)}
              onToggleFavorite={toggleFavorite}
              onQuickAdd={(item) => addToCart(item, 1)}
            />
          ))}
        </div>
      </section>
    </div>
  );
};
