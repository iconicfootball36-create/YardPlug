import { Product, Review, Service, Store } from '../types/marketplace';

export interface RatingStats {
  rating: number;
  reviewCount: number;
}

export function getListingRatingStats(
  targetId: string,
  fallbackRating: number | undefined,
  fallbackCount: number | undefined,
  reviews: Review[]
): RatingStats {
  const matching = reviews.filter((r) => r.targetId === targetId);
  if (matching.length > 0 && matching.length >= (fallbackCount || 0)) {
    const sum = matching.reduce((acc, r) => acc + Number(r.rating || 0), 0);
    const avg = sum / matching.length;
    return {
      rating: Number(avg.toFixed(1)),
      reviewCount: matching.length,
    };
  }
  const safeCount = Math.max(0, Math.trunc(Number(fallbackCount || 0)));
  if (safeCount > 0 && typeof fallbackRating === 'number' && fallbackRating > 0) {
    return {
      rating: Number(fallbackRating.toFixed(1)),
      reviewCount: safeCount,
    };
  }
  if (matching.length > 0) {
    const sum = matching.reduce((acc, r) => acc + Number(r.rating || 0), 0);
    return {
      rating: Number((sum / matching.length).toFixed(1)),
      reviewCount: matching.length,
    };
  }
  return { rating: 0, reviewCount: 0 };
}

export function getStoreRatingStats(
  store: Pick<Store, 'id' | 'rating' | 'reviewCount'>,
  storeProducts: Array<Pick<Product, 'id' | 'storeId'>>,
  storeServices: Array<Pick<Service, 'id' | 'storeId'>>,
  reviews: Review[]
): RatingStats {
  const productIds = new Set(storeProducts.filter((p) => p.storeId === store.id).map((p) => p.id));
  const serviceIds = new Set(storeServices.filter((s) => s.storeId === store.id).map((s) => s.id));

  const seen = new Set<string>();
  const relatedReviews: Review[] = [];
  for (const rev of reviews) {
    if (seen.has(rev.id)) continue;
    if (
      rev.targetId === store.id ||
      productIds.has(rev.targetId) ||
      serviceIds.has(rev.targetId)
    ) {
      seen.add(rev.id);
      relatedReviews.push(rev);
    }
  }

  if (relatedReviews.length > 0) {
    const sum = relatedReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0);
    return {
      rating: Number((sum / relatedReviews.length).toFixed(1)),
      reviewCount: relatedReviews.length,
    };
  }

  const safeCount = Math.max(0, Math.trunc(Number(store.reviewCount || 0)));
  if (safeCount > 0 && typeof store.rating === 'number' && store.rating > 0) {
    return {
      rating: Number(store.rating.toFixed(1)),
      reviewCount: safeCount,
    };
  }

  return { rating: 0, reviewCount: 0 };
}
