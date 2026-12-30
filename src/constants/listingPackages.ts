import type { ListingPackage, Store } from '../types/marketplace';

export const FREE_LISTING_ALLOWANCE = 5;

export const DEFAULT_LISTING_PACKAGES: ListingPackage[] = [
  {
    id: 'pkg_starter_15',
    name: 'Starter Pack',
    description: 'Great for growing campus vendors adding extra inventory.',
    priceKobo: 50000, // ₦500
    listingLimit: 10,
    durationDays: 7,
    isAvailable: true,
    sortOrder: 1,
  },
  {
    id: 'pkg_growth_40',
    name: 'Growth Store',
    description: 'Best value for active fashion, footwear, and gadget sellers.',
    priceKobo: 100000, // ₦1,000
    listingLimit: 20,
    durationDays: 15,
    isAvailable: true,
    isPopular: true,
    sortOrder: 2,
  },
  {
    id: 'pkg_pro_150',
    name: 'Pro Store',
    description: 'Built for mini-marts, boutiques, and larger product catalogs.',
    priceKobo: 250000, // ₦2,500
    listingLimit: 35,
    durationDays: 20,
    isAvailable: true,
    sortOrder: 3,
  },
];

export function resolveAvailableListingPackages(adminPackages: ListingPackage[]): ListingPackage[] {
  const byId = new Map<string, ListingPackage>();
  for (const pkg of DEFAULT_LISTING_PACKAGES) {
    byId.set(pkg.id, pkg);
  }
  for (const pkg of adminPackages) {
    byId.set(pkg.id, pkg);
  }
  return Array.from(byId.values())
    .filter((pkg) => pkg.isAvailable)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function isStorePackageActive(
  store: Pick<Store, 'activePackageId' | 'packageExpiresAt'> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!store?.activePackageId || !store.packageExpiresAt) return false;
  const expiresMs = Date.parse(store.packageExpiresAt);
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

export function getStorePackageDaysRemaining(
  store: Pick<Store, 'packageExpiresAt'> | null | undefined,
  nowMs = Date.now()
): number {
  if (!store?.packageExpiresAt) return 0;
  const expiresMs = Date.parse(store.packageExpiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) return 0;
  return Math.max(1, Math.ceil((expiresMs - nowMs) / (24 * 60 * 60 * 1000)));
}

export function getEffectiveListingAllowance(
  store: Pick<Store, 'listingAllowance' | 'activePackageId' | 'packageExpiresAt'> | null | undefined,
  nowMs = Date.now()
): number {
  if (!store) return FREE_LISTING_ALLOWANCE;

  if (store.activePackageId || store.packageExpiresAt) {
    if (isStorePackageActive(store, nowMs)) {
      const limit = Math.trunc(Number(store.listingAllowance || FREE_LISTING_ALLOWANCE));
      return Math.max(FREE_LISTING_ALLOWANCE, limit);
    }
    return FREE_LISTING_ALLOWANCE;
  }

  if (typeof store.listingAllowance === 'number' && Number.isFinite(store.listingAllowance) && store.listingAllowance > 0) {
    return Math.max(FREE_LISTING_ALLOWANCE, Math.trunc(store.listingAllowance));
  }

  return FREE_LISTING_ALLOWANCE;
}
