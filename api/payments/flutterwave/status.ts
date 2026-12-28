interface ApiReq {
  method?: string;
}

interface ApiRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

const BLUE_TICK_FEE_NGN = 1000;
const BLUE_TICK_FEE_KOBO = BLUE_TICK_FEE_NGN * 100;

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
  });
}
