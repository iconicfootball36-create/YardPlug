import crypto from 'node:crypto';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

const BLUE_TICK_FEE_NGN = 1000;
const FLW_API_BASE = 'https://api.flutterwave.com/v3';

function getHeader(req: ApiReq, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return (raw[0] || '').trim();
  return (raw || '').trim();
}

function getSecretKey(): string {
  const raw = (process.env.FLUTTERWAVE_SECRET_KEY || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  if (!raw || raw.startsWith('MY_')) return '';
  return raw;
}

function sanitizeIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'store';
}

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) && raw.length <= 160;
}

function buildSafeRedirectUrl(req: ApiReq, candidate: unknown): string {
  const allowedOrigins = new Set<string>();

  const appUrl = (process.env.APP_URL || '').trim();
  if (appUrl && !appUrl.startsWith('MY_')) {
    try {
      allowedOrigins.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }

  const vercelUrl = (process.env.VERCEL_URL || '').trim();
  if (vercelUrl) {
    try {
      allowedOrigins.add(new URL(`https://${vercelUrl}`).origin);
    } catch {
      // ignore invalid VERCEL_URL
    }
  }

  const protoHeader = getHeader(req, 'x-forwarded-proto');
  const proto = protoHeader ? protoHeader.split(',')[0].trim() : 'https';
  const host = getHeader(req, 'x-forwarded-host') || getHeader(req, 'host');
  let fallbackOrigin = '';
  if (host) {
    fallbackOrigin = `${proto}://${host}`;
    allowedOrigins.add(fallbackOrigin);
  }

  const originHeader = getHeader(req, 'origin');
  if (originHeader) {
    try {
      allowedOrigins.add(new URL(originHeader).origin);
    } catch {
      // ignore malformed origin
    }
  }

  const defaultOrigin = fallbackOrigin || [...allowedOrigins][0] || 'https://yard-plug.vercel.app';
  const defaultRedirect = `${defaultOrigin}/sell?tab=bluetick`;

  if (typeof candidate !== 'string' || !candidate.trim()) {
    return defaultRedirect;
  }

  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return defaultRedirect;
    }
    if (!allowedOrigins.has(parsed.origin)) {
      return defaultRedirect;
    }
    return parsed.toString();
  } catch {
    return defaultRedirect;
  }
}

export default async function handler(req: ApiReq, res: ApiRes): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const rawBody =
    typeof req.body === 'string'
      ? (() => {
          try {
            return JSON.parse(req.body) as unknown;
          } catch {
            return {};
          }
        })()
      : req.body;

  const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;

  const storeIdRaw = typeof body.storeId === 'string' ? body.storeId.trim() : '';
  const storeNameRaw = typeof body.storeName === 'string' ? body.storeName.trim() : '';
  const customerEmailRaw = typeof body.customerEmail === 'string' ? body.customerEmail.trim() : '';
  const customerNameRaw = typeof body.customerName === 'string' ? body.customerName.trim() : '';
  const customerPhoneRaw = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';

  if (!storeIdRaw || storeIdRaw.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(storeIdRaw)) {
    res.status(400).json({ error: 'A valid storeId is required.' });
    return;
  }
  if (!storeNameRaw || storeNameRaw.length < 2 || storeNameRaw.length > 100) {
    res.status(400).json({ error: 'A valid storeName is required.' });
    return;
  }
  if (!customerEmailRaw || !isValidEmail(customerEmailRaw)) {
    res.status(400).json({ error: 'A valid email address is required to start Flutterwave checkout.' });
    return;
  }

  const txRef = `YP-BT-${sanitizeIdPart(storeIdRaw)}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const secretKey = getSecretKey();

  if (!secretKey) {
    res.status(200).json({
      configured: false,
      provider: 'flutterwave',
      reference: txRef,
      feeNgn: BLUE_TICK_FEE_NGN,
      currency: 'NGN',
      message:
        'Flutterwave live payments are not configured yet. Add FLUTTERWAVE_SECRET_KEY in your hosting environment variables and redeploy.',
    });
    return;
  }

  if (secretKey.toUpperCase().startsWith('FLWPUBK')) {
    res.status(400).json({
      configured: true,
      provider: 'flutterwave',
      error:
        'You entered a Flutterwave Public Key (FLWPUBK...) in FLUTTERWAVE_SECRET_KEY. Please replace it with your Secret Key (FLWSECK-... or FLWSECK_TEST-) from Flutterwave Dashboard -> Settings -> API Keys.',
    });
    return;
  }

  const redirectUrl = buildSafeRedirectUrl(req, body.redirectUrl);
  const safeName = (customerNameRaw || storeNameRaw).slice(0, 100);
  const safePhone = customerPhoneRaw.replace(/[^\d+]/g, '').slice(0, 20);

  try {
    const flwResponse = await fetch(`${FLW_API_BASE}/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: txRef,
        // Server-authoritative Blue Tick review fee — never read from client body.
        amount: BLUE_TICK_FEE_NGN,
        currency: 'NGN',
        redirect_url: redirectUrl,
        customer: {
          email: customerEmailRaw,
          name: safeName,
          ...(safePhone ? { phonenumber: safePhone } : {}),
        },
        customizations: {
          title: 'YardPlug Verified',
          description: `Blue Tick verification review fee (₦${BLUE_TICK_FEE_NGN.toLocaleString('en-NG')}) for ${storeNameRaw}`,
        },
        meta: {
          purpose: 'blue_tick_verification',
          storeId: storeIdRaw,
          storeName: storeNameRaw,
        },
      }),
    });

    const flwJson = (await flwResponse.json().catch(() => null)) as
      | { status?: string; message?: string; data?: { link?: string } }
      | null;

    if (!flwResponse.ok || flwJson?.status !== 'success' || !flwJson?.data?.link) {
      const upstreamMsg = (flwJson?.message || '').trim();
      const isAuthRejected =
        flwResponse.status === 401 ||
        flwResponse.status === 403 ||
        /invalid authorization key|invalid secret key|unauthorized/i.test(upstreamMsg);

      if (isAuthRejected) {
        res.status(422).json({
          configured: true,
          provider: 'flutterwave',
          error:
            'Flutterwave rejected your FLUTTERWAVE_SECRET_KEY ("Invalid authorization key"). Make sure you set a Flutterwave v3 Secret Key (starts with FLWSECK- or FLWSECK_TEST-, without quotes) from Flutterwave Dashboard -> Settings -> API Keys — not a v4 Client Secret, Public Key, or Encryption Key.',
        });
        return;
      }

      res.status(flwResponse.status >= 500 ? 502 : 400).json({
        configured: true,
        provider: 'flutterwave',
        error: upstreamMsg || 'Flutterwave could not create a payment link right now. Please try again.',
      });
      return;
    }

    res.status(200).json({
      configured: true,
      provider: 'flutterwave',
      reference: txRef,
      paymentUrl: flwJson.data.link,
      feeNgn: BLUE_TICK_FEE_NGN,
      currency: 'NGN',
      message: 'Flutterwave checkout link created.',
    });
  } catch {
    res.status(502).json({
      configured: true,
      provider: 'flutterwave',
      error: 'Could not reach Flutterwave servers right now. Please try again.',
    });
  }
}
