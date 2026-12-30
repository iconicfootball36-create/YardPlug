interface ApiReq {
  method?: string;
}

interface ApiRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

const BLUE_TICK_FEE_NGN = 1000;
const BLUE_TICK_FEE_KOBO = BLUE_TICK_FEE_NGN * 100;
const PROMOTION_PLANS_SERVER = [
  { id: 'promo_3d', name: 'Starter Boost', feeNgn: 500, feeKobo: 50000, durationDays: 3 },
  { id: 'promo_7d', name: 'Weekly Spotlight', feeNgn: 1000, feeKobo: 100000, durationDays: 7 },
  { id: 'promo_14d', name: 'Campus Push', feeNgn: 2000, feeKobo: 200000, durationDays: 14 },
  { id: 'promo_30d', name: 'Monthly Showcase', feeNgn: 4000, feeKobo: 400000, durationDays: 30 },
];
const LISTING_PACKAGES_SERVER = [
  { id: 'pkg_starter_15', name: 'Starter Pack', feeNgn: 500, feeKobo: 50000, listingLimit: 10, durationDays: 7 },
  { id: 'pkg_growth_40', name: 'Growth Store', feeNgn: 1000, feeKobo: 100000, listingLimit: 20, durationDays: 15 },
  { id: 'pkg_pro_150', name: 'Pro Store', feeNgn: 2500, feeKobo: 250000, listingLimit: 35, durationDays: 20 },
];

function isConfigured(): boolean {
  const raw = (process.env.FLUTTERWAVE_SECRET_KEY || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  return Boolean(raw && !raw.startsWith('MY_'));
}

export default function handler(req: ApiReq, res: ApiRes): void {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  res.status(200).json({
    provider: 'flutterwave',
    configured: isConfigured(),
    feeNgn: BLUE_TICK_FEE_NGN,
    feeKobo: BLUE_TICK_FEE_KOBO,
    currency: 'NGN',
    promotionPlans: PROMOTION_PLANS_SERVER,
    listingPackages: LISTING_PACKAGES_SERVER,
  });
}
