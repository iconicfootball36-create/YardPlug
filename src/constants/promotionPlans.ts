import type { Product, Promotion, PromotionPlanId, PromotionStatus } from '../types/marketplace';

export interface PromotionPlan {
  id: PromotionPlanId;
  name: string;
  tagline: string;
  budgetKobo: number;
  budgetNgn: number;
  durationDays: number;
  badge?: string;
}

export const MIN_PROMOTION_BUDGET_KOBO = 50_000; // ₦500
export const MIN_PROMOTION_DAYS = 3;

export const PROMOTION_PLANS: PromotionPlan[] = [
  {
    id: 'promo_3d',
    name: 'Starter Boost',
    tagline: 'Top of Featured Products for 3 days',
    budgetKobo: 50_000,
    budgetNgn: 500,
    durationDays: 3,
    badge: 'Min Plan',
  },
  {
    id: 'promo_7d',
    name: 'Weekly Spotlight',
    tagline: 'Full-week featured placement & search boost',
    budgetKobo: 100_000,
    budgetNgn: 1_000,
    durationDays: 7,
    badge: 'Popular',
  },
  {
    id: 'promo_14d',
    name: 'Campus Push',
    tagline: 'Two full weeks of high-visibility ad reach',
    budgetKobo: 200_000,
    budgetNgn: 2_000,
    durationDays: 14,
  },
  {
    id: 'promo_30d',
    name: 'Monthly Showcase',
    tagline: 'Continuous 30-day featured spotlight',
    budgetKobo: 400_000,
    budgetNgn: 4_000,
    durationDays: 30,
    badge: 'Best Value',
  },
];

export const PROMOTION_PLAN_MAP: Record<PromotionPlanId, PromotionPlan> = PROMOTION_PLANS.reduce(
  (acc, plan) => {
    acc[plan.id] = plan;
    return acc;
  },
  {} as Record<PromotionPlanId, PromotionPlan>
);

export const getPromotionPlanById = (planId?: string): PromotionPlan | undefined => {
  if (!planId) return undefined;
  return (PROMOTION_PLAN_MAP as Record<string, PromotionPlan | undefined>)[planId];
};

export const isPromotionLive = (promo: Pick<Promotion, 'status' | 'expiresAt'>, nowMs = Date.now()): boolean => {
  if (promo.status !== 'active') return false;
  if (!promo.expiresAt) return true;
  const expiresMs = Date.parse(promo.expiresAt);
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs > nowMs;
};

export const getEffectivePromotionStatus = (
  promo: Pick<Promotion, 'status' | 'expiresAt'>,
  nowMs = Date.now()
): PromotionStatus => {
  if (promo.status === 'active' && promo.expiresAt) {
    const expiresMs = Date.parse(promo.expiresAt);
    if (!Number.isNaN(expiresMs) && expiresMs <= nowMs) {
      return 'ended';
    }
  }
  return promo.status;
};

export const getPromotionDaysRemaining = (expiresAt?: string, nowMs = Date.now()): number => {
  if (!expiresAt) return 0;
  const expiresMs = Date.parse(expiresAt);
  if (Number.isNaN(expiresMs) || expiresMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((expiresMs - nowMs) / 86_400_000));
};

export const isProductActivelyPromoted = (
  product: Pick<Product, 'isSponsored' | 'promotedUntil' | 'status'>,
  nowMs = Date.now()
): boolean => {
  if (product.status !== 'active') return false;
  if (!product.isSponsored) return false;
  if (!product.promotedUntil) return true;
  const expiresMs = Date.parse(product.promotedUntil);
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs > nowMs;
};
