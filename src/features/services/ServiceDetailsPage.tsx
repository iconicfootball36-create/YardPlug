import React, { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  Heart,
  MapPin,
  MessageSquare,
  Settings,
  Share2,
  ShieldAlert,
  Star,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { ListingVisual } from '../../components/ListingVisual';
import { PresenceBadge } from '../../components/PresenceBadge';
import { ServiceCard } from '../../components/ServiceCard';
import { VerifiedBlueTick } from '../../components/VerificationBadge';
import { usePresenceMap } from '../../hooks/usePresence';
import { db, firebaseConfigured } from '../../lib/firebase';
import { Service, Store } from '../../types/marketplace';
import { categoryLabel, formatDateUTC, formatNaira } from '../../utils/format';
import { getListingRatingStats } from '../../utils/ratings';
import { buildCanonicalListingUrl, buildWhatsAppUrl, getServiceInquiryMessage } from '../../utils/whatsapp';

const toIso = (v: unknown): string => {
  if (v && typeof (v as { toDate?: () => Date }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof v === 'string' && v) return v;
  return new Date().toISOString();
};

export const ServiceDetailsPage: React.FC = () => {
  const { serviceId } = useParams();
  const navigate = useNavigate();
  const {
    services,
    servicesLoaded,
    stores,
    favorites,
    toggleFavorite,
    profile,
    firebaseUser,
    isDemoMode,
    createBooking,
    reviews,
    addReview,
    userInterests,
    toggleFollowStore,
    startOrOpenConversation,
    pushToast,
  } = useMarketplace();

  const contextService = useMemo(
    () => services.find((s) => s.id === serviceId) ?? null,
    [serviceId, services]
  );
  const [fetchedService, setFetchedService] = useState<Service | null>(null);
  const [fetchedStore, setFetchedStore] = useState<Store | null>(null);
  const [directLoading, setDirectLoading] = useState<boolean>(Boolean(firebaseConfigured && serviceId));
  const [directDone, setDirectDone] = useState<boolean>(!firebaseConfigured || !serviceId);

  useEffect(() => {
    let active = true;
    setFetchedService(null);
    setFetchedStore(null);
    if (!firebaseConfigured || !serviceId) {
      setDirectLoading(false);
      setDirectDone(true);
      return;
    }

    setDirectLoading(true);
    setDirectDone(false);
    const loadDirect = async () => {
      try {
        const snap = await getDoc(doc(db, 'services', serviceId));
        if (!active) return;
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const rc = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          const loaded: Service = {
            ...(data as unknown as Service),
            id: snap.id,
            rating: rc > 0 ? Number(data.rating || 0) : 0,
            reviewCount: rc,
            createdAt: toIso(data.createdAt),
            updatedAt: toIso(data.updatedAt),
          };
          setFetchedService(loaded);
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
        console.warn('Direct service lookup failed:', err);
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
  }, [serviceId]);

  const service = contextService ?? fetchedService;
  const serviceStore = useMemo(
    () =>
      service
        ? stores.find((s) => s.id === service.storeId) ??
          (fetchedStore && fetchedStore.id === service.storeId ? fetchedStore : null)
        : null,
    [fetchedStore, service, stores]
  );

  const verifiedStoreIds = new Set(stores.filter((s) => s.verified).map((s) => s.id));
  const isVerifiedVendor = service
    ? verifiedStoreIds.has(service.storeId) || Boolean(serviceStore?.verified)
    : false;
  const { presenceMap, nowMs } = usePresenceMap([service?.ownerUid]);
  const [selectedSlot, setSelectedSlot] = useState(service?.availableSlots[0] || '');
  const [customerName, setCustomerName] = useState(profile?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');

  if (!service && (!servicesLoaded || directLoading || !directDone)) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-6 pb-12">
        <div className="h-5 w-28 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 animate-pulse">
          <div className="lg:col-span-7 aspect-[4/3] rounded-3xl bg-slate-200" />
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl p-6 space-y-4">
            <div className="h-4 w-32 bg-slate-100 rounded" />
            <div className="h-7 w-64 bg-slate-200 rounded" />
            <div className="h-24 w-full bg-slate-100 rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (!service) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <EmptyState
          Icon={CalendarClock}
          title="Service not found"
          description="This service listing may have been paused or removed."
          actionLabel="Explore services"
          onAction={() => navigate('/explore?tab=services')}
        />
      </div>
    );
  }

  const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';
  const isOwnListing = Boolean(activeUid && service.ownerUid === activeUid);
  const slotToUse = selectedSlot || service.availableSlots[0] || 'Flexible appointment';
  const isFav = favorites.includes(service.id);
  const serviceReviews = reviews.filter((r) => r.targetId === service.id);
  const ratingStats = getListingRatingStats(service.id, service.rating, service.reviewCount, reviews);
  const canonicalServiceUrl = buildCanonicalListingUrl(`/services/${service.id}`);
  const whatsappUrl =
    !isOwnListing && serviceStore?.enableWhatsAppContact && serviceStore?.whatsappPhone
      ? buildWhatsAppUrl(
          serviceStore.whatsappPhone,
          getServiceInquiryMessage(service.title, service.providerName, canonicalServiceUrl)
        )
      : '';

  const handleShare = async () => {
    const shareUrl = canonicalServiceUrl;
    if (navigator.share) {
      try {
        await navigator.share({ title: service.title, text: `Check out ${service.title} on YardPlug`, url: shareUrl });
        return;
      } catch {
        // cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast('Link copied', 'Service link copied to clipboard.', 'success');
    } catch {
      pushToast('Copy link', shareUrl, 'info');
    }
  };

  const related = services.filter((s) => s.id !== service.id && s.status === 'active').slice(0, 3);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || customerPhone.trim().length < 7 || isOwnListing) return;
    setSubmitting(true);
    try {
      await createBooking({
        vendorUid: service.ownerUid,
        storeId: service.storeId,
        serviceId: service.id,
        serviceTitle: service.title,
        providerName: service.providerName,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        appointmentSlot: slotToUse,
        note: note.trim(),
        priceKobo: service.startingPriceKobo,
      });
      navigate('/bookings');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewComment.trim().length < 3 || isOwnListing) return;
    await addReview(service.id, 'service', reviewRating, reviewComment);
    setReviewComment('');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-10">
      <Link
        to="/explore?tab=services"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#172C35]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to services
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-6">
          <div className="aspect-[4/3] w-full rounded-3xl overflow-hidden bg-slate-100 border border-slate-200/80">
            <ListingVisual
              src={service.imageUrl}
              alt={service.title}
              variant={service.visualVariant}
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500 inline-flex flex-wrap items-center gap-1.5">
                  <span>{categoryLabel(service.category)} ·</span>
                  <Link
                    to={`/stores/${service.storeId}`}
                    className="font-bold text-[#172C35] hover:text-[#2457D6] inline-flex items-center gap-1.5"
                  >
                    {serviceStore?.logoUrl && (
                      <img
                        src={serviceStore.logoUrl}
                        alt={service.providerName}
                        className="w-5 h-5 rounded-md object-cover border border-slate-200"
                      />
                    )}
                    {service.providerName}
                    {isVerifiedVendor && <VerifiedBlueTick size="sm" />}
                  </Link>
                </p>
                <h1 className="mt-1 text-2xl font-extrabold text-[#172C35]">{service.title}</h1>
              </div>
              {!isOwnListing && (
                <button
                  type="button"
                  onClick={() => toggleFavorite(service.id)}
                  aria-label="Toggle favourite"
                  className="w-11 h-11 rounded-xl border border-slate-200 flex items-center justify-center shrink-0 hover:bg-slate-50"
                >
                  <Heart className={`w-5 h-5 ${isFav ? 'fill-[#2457D6] text-[#2457D6]' : 'text-[#172C35]'}`} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Star
                  className={`w-4 h-4 ${
                    ratingStats.reviewCount > 0 ? 'fill-[#B8E34A] text-[#172C35]' : 'text-slate-300'
                  }`}
                />
                {ratingStats.reviewCount > 0
                  ? `${ratingStats.rating.toFixed(1)} (${ratingStats.reviewCount} reviews)`
                  : 'No reviews yet'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-4 h-4 text-[#2457D6]" />
                ~{service.durationMinutes} mins
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-4 h-4 text-[#2457D6]" />
                {service.location}
              </span>
              <PresenceBadge presence={presenceMap[service.ownerUid]} prefix="Seller" nowMs={nowMs} />
              {isVerifiedVendor && <VerifiedBlueTick showLabel size="md" />}
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">{service.description}</p>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              {isOwnListing ? (
                <Link
                  to="/sell"
                  className="min-h-[40px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-95"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Manage your service
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void toggleFollowStore(service.storeId)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border transition-colors ${
                      userInterests.favouriteStores.includes(service.storeId)
                        ? 'bg-[#2457D6]/10 text-[#2457D6] border-[#2457D6]/30'
                        : 'bg-white text-[#172C35] border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {userInterests.favouriteStores.includes(service.storeId) ? 'Following provider' : 'Follow provider'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!profile) {
                        navigate('/auth');
                        return;
                      }
                      const convId = await startOrOpenConversation({
                        storeId: service.storeId,
                        vendorUid: service.ownerUid,
                        storeName: service.providerName,
                        listingTitle: service.title,
                        listingUrl: `/services/${service.id}`,
                      });
                      if (convId) navigate(`/messages/${convId}`);
                    }}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[#2457D6]" />
                    Message provider
                  </button>
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white inline-flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Chat on WhatsApp
                    </a>
                  )}
                </>
              )}
              <button
                type="button"
                onClick={() => void handleShare()}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50"
              >
                <Share2 className="w-3.5 h-3.5 text-[#2457D6]" />
                Share
              </button>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 flex items-start gap-2 text-[11px] text-amber-900">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                YardPlug does not currently process or guarantee payments agreed directly between buyers and service providers.
              </p>
            </div>
          </div>
        </div>

        {/* Booking Request Card */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleBook}
            className="bg-white border border-slate-200 rounded-3xl p-6 space-y-5 lg:sticky lg:top-24"
          >
            <div>
              <p className="text-xs font-medium text-slate-500">Starting price</p>
              <p className="text-3xl font-extrabold text-[#2457D6] tabular-nums">
                {formatNaira(service.startingPriceKobo)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Coordinate timing and direct payment with the provider upon confirmation.
              </p>
            </div>

            {isOwnListing ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 space-y-2">
                <p className="font-bold text-[#172C35]">This is your service listing</p>
                <p>Manage your available slots and booking requests directly from your Seller Dashboard.</p>
                <Link
                  to="/sell"
                  className="inline-flex min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white font-bold items-center"
                >
                  Open Seller Dashboard
                </Link>
              </div>
            ) : (
              <>
                <div>
                  <p className="text-sm font-semibold text-[#172C35] mb-2">Choose appointment slot</p>
                  <div className="grid grid-cols-1 gap-2">
                    {service.availableSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`min-h-[44px] px-4 rounded-xl text-left text-sm font-medium border transition-colors ${
                          slotToUse === slot
                            ? 'bg-[#2457D6] text-white border-[#2457D6]'
                            : 'bg-white text-[#172C35] border-slate-200 hover:border-[#2457D6]'
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="bk-name">
                      Your name
                    </label>
                    <input
                      id="bk-name"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Full name"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="bk-phone">
                      Phone number
                    </label>
                    <input
                      id="bk-phone"
                      required
                      minLength={7}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="0803 000 0000"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="bk-note">
                      Preferences or note (optional)
                    </label>
                    <textarea
                      id="bk-note"
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Style notes, home service address, or timing..."
                      className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors disabled:opacity-50"
                >
                  {submitting ? 'Sending request…' : 'Book service'}
                </button>
              </>
            )}
          </form>
        </div>
      </div>

      {/* Reviews */}
      <section className="max-w-3xl space-y-5">
        <h2 className="text-xl font-bold text-[#172C35]">Client reviews ({serviceReviews.length})</h2>
        {!isOwnListing && (
          <form onSubmit={handleReviewSubmit} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-[#172C35]" htmlFor="srv-review">
                Rate this service
              </label>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setReviewRating(n)}
                    className="p-0.5"
                    aria-label={`Rate ${n} stars`}
                  >
                    <Star
                      className={`w-5 h-5 ${n <= reviewRating ? 'fill-[#B8E34A] text-[#172C35]' : 'text-slate-300'}`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <textarea
              id="srv-review"
              rows={2}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share your experience with this provider..."
              className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-[#2457D6] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[42px] px-5 rounded-xl bg-[#172C35] text-white text-sm font-semibold hover:bg-[#172C35]/90"
            >
              Post review
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-2xl">
          {serviceReviews.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No reviews yet.</p>
          ) : (
            serviceReviews.map((rev) => (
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

      {/* Related Services */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-[#172C35]">Related services</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {related.map((s) => (
            <ServiceCard
              key={s.id}
              service={s}
              isFavorite={favorites.includes(s.id)}
              isVerifiedVendor={verifiedStoreIds.has(s.storeId)}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </div>
      </section>
    </div>
  );
};
