export function formatNaira(kobo: number): string {
  const naira = Math.round(kobo) / 100;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: naira % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(naira);
}

export function nairaToKobo(naira: number): number {
  if (!Number.isFinite(naira) || naira < 0) return 0;
  return Math.round(naira * 100);
}

export function formatDateUTC(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Just now';
  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Africa/Lagos',
  }).format(d);
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function createSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${Date.now()}_${rand}`;
}

export function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export function categoryLabel(slug: string): string {
  const map: Record<string, string> = {
    all: 'All Categories',
    fashion: 'Fashion',
    food: 'Food',
    electronics: 'Electronics',
    beauty: 'Beauty',
    accessories: 'Accessories',
    groceries: 'Groceries',
    education: 'Education',
    'home-essentials': 'Home Essentials',
  };
  return map[slug] ?? slug;
}

export const NIGERIA_LOCATIONS = [
  'Oye-Ekiti',
  'Oye Phase II (FUOYE)',
  'Ikole-Ekiti',
  'Ado-Ekiti',
  'Ilupeju-Ekiti',
  'Akure',
  'Lagos',
];

export const DELIVERY_FEE_KOBO = 80000; // ₦800 local campus/town delivery
export const BLUE_TICK_FEE_KOBO = 100000; // ₦1,000 one-time verified seller Blue Tick fee
