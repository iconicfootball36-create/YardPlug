import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const BLUE_TICK_FEE_NGN = 1000;
const BLUE_TICK_FEE_KOBO = BLUE_TICK_FEE_NGN * 100;
const FLW_API_BASE = 'https://api.flutterwave.com/v3';

function getFlutterwaveSecretKey(): string {
  const raw = (process.env.FLUTTERWAVE_SECRET_KEY || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  if (!raw || raw.startsWith('MY_')) return '';
  return raw;
}

function getFlutterwaveWebhookHash(): string {
  const raw = (process.env.FLUTTERWAVE_WEBHOOK_HASH || '')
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

function isValidTxRef(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{4,120}$/.test(raw);
}

function isValidTransactionId(raw: string): boolean {
  return /^\d{1,32}$/.test(raw);
}

function buildSafeRedirectUrl(req: Request, candidate: unknown): string {
  const fallbackOrigin = (() => {
    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl && !appUrl.startsWith('MY_')) {
      try {
        return new URL(appUrl).origin;
      } catch {
        // ignore invalid APP_URL
      }
    }
    const protoHeader = req.header('x-forwarded-proto');
    const proto = protoHeader ? protoHeader.split(',')[0].trim() : req.protocol || 'http';
    const host = req.header('x-forwarded-host') || req.header('host') || `localhost:${PORT}`;
    return `${proto}://${host}`;
  })();

  const defaultRedirect = `${fallbackOrigin}/sell?tab=bluetick`;

  if (typeof candidate !== 'string' || !candidate.trim()) {
    return defaultRedirect;
  }

  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return defaultRedirect;
    }

    const allowedOrigins = new Set<string>([fallbackOrigin]);
    const originHeader = req.header('origin');
    if (originHeader) {
      try {
        allowedOrigins.add(new URL(originHeader).origin);
      } catch {
        // ignore malformed origin
      }
    }

    if (!allowedOrigins.has(parsed.origin)) {
      return defaultRedirect;
    }

    return parsed.toString();
  } catch {
    return defaultRedirect;
  }
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/payments/flutterwave/status', (_req: Request, res: Response) => {
    res.json({
      provider: 'flutterwave',
      configured: Boolean(getFlutterwaveSecretKey()),
      feeNgn: BLUE_TICK_FEE_NGN,
      feeKobo: BLUE_TICK_FEE_KOBO,
      currency: 'NGN',
    });
  });

  app.post('/api/payments/flutterwave/initiate', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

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
    const secretKey = getFlutterwaveSecretKey();

    if (!secretKey) {
      res.status(200).json({
        configured: false,
        provider: 'flutterwave',
        reference: txRef,
        feeNgn: BLUE_TICK_FEE_NGN,
        currency: 'NGN',
        message:
          'Flutterwave live payments are not configured yet. Add FLUTTERWAVE_SECRET_KEY in Settings -> Secrets to enable real checkout.',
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

        console.warn('Flutterwave initiate failed:', flwResponse.status, upstreamMsg);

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
    } catch (err) {
      console.error('Flutterwave initiate network error:', err);
      res.status(502).json({
        configured: true,
        provider: 'flutterwave',
        error: 'Could not reach Flutterwave servers right now. Please try again.',
      });
    }
  });

  app.get('/api/payments/flutterwave/verify', async (req: Request, res: Response) => {
    const secretKey = getFlutterwaveSecretKey();
    if (!secretKey) {
      res.status(200).json({
        configured: false,
        verified: false,
        status: 'unconfigured',
        message: 'Flutterwave is not configured yet. Add FLUTTERWAVE_SECRET_KEY in Settings -> Secrets to verify live payments.',
      });
      return;
    }

    const transactionId = typeof req.query.transaction_id === 'string' ? req.query.transaction_id.trim() : '';
    const txRef = typeof req.query.tx_ref === 'string' ? req.query.tx_ref.trim() : '';
    const storeId = typeof req.query.store_id === 'string' ? req.query.store_id.trim() : '';

    if (!transactionId && !txRef) {
      res.status(400).json({ error: 'Provide either transaction_id or tx_ref to verify payment.' });
      return;
    }
    if (transactionId && !isValidTransactionId(transactionId)) {
      res.status(400).json({ error: 'Invalid transaction_id format.' });
      return;
    }
    if (txRef && !isValidTxRef(txRef)) {
      res.status(400).json({ error: 'Invalid tx_ref format.' });
      return;
    }

    const verifyUrl = transactionId
      ? `${FLW_API_BASE}/transactions/${encodeURIComponent(transactionId)}/verify`
      : `${FLW_API_BASE}/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`;

    try {
      const flwResponse = await fetch(verifyUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
      });

      const flwJson = (await flwResponse.json().catch(() => null)) as {
        status?: string;
        message?: string;
        data?: {
          id?: number | string;
          tx_ref?: string;
          flw_ref?: string;
          status?: string;
          amount?: number;
          currency?: string;
          customer?: { name?: string; email?: string };
          meta?: { storeId?: string; purpose?: string };
        };
      } | null;

      if (!flwResponse.ok || flwJson?.status !== 'success' || !flwJson?.data) {
        const upstreamMsg = (flwJson?.message || '').trim();
        const isAuthRejected =
          flwResponse.status === 401 ||
          flwResponse.status === 403 ||
          /invalid authorization key|invalid secret key|unauthorized/i.test(upstreamMsg);

        if (isAuthRejected) {
          res.status(422).json({
            configured: true,
            verified: false,
            status: 'invalid_key',
            error:
              'Flutterwave rejected your FLUTTERWAVE_SECRET_KEY ("Invalid authorization key"). Make sure you set a Flutterwave v3 Secret Key (starts with FLWSECK- or FLWSECK_TEST-, without quotes).',
          });
          return;
        }

        res.status(200).json({
          configured: true,
          verified: false,
          status: 'not_found',
          reference: txRef || undefined,
          message: upstreamMsg || 'No matching Flutterwave transaction found yet.',
        });
        return;
      }

      const tx = flwJson.data;
      const amountNgn = Number(tx.amount || 0);
      const currency = String(tx.currency || '').toUpperCase();
      const txStatus = String(tx.status || '').toLowerCase();
      const returnedTxRef = String(tx.tx_ref || '');
      const refMatches = !txRef || returnedTxRef === txRef;
      const storeMatches = !storeId || !tx.meta?.storeId || String(tx.meta.storeId) === storeId;
      const amountValid = currency === 'NGN' && amountNgn >= BLUE_TICK_FEE_NGN;
      const verified = txStatus === 'successful' && refMatches && storeMatches && amountValid;

      let message = 'Payment verified with Flutterwave.';
      if (!verified) {
        if (txStatus !== 'successful') {
          message = `Flutterwave reports this payment is currently "${txStatus || 'pending'}".`;
        } else if (!amountValid) {
          message = `Payment amount (${currency} ${amountNgn}) does not meet the required ₦${BLUE_TICK_FEE_NGN.toLocaleString('en-NG')} fee.`;
        } else if (!refMatches) {
          message = 'Transaction reference does not match your checkout session.';
        } else if (!storeMatches) {
          message = 'This transaction belongs to a different store.';
        }
      }

      res.status(200).json({
        configured: true,
        verified,
        status: txStatus || 'unknown',
        reference: returnedTxRef,
        flwRef: tx.flw_ref ? String(tx.flw_ref) : undefined,
        transactionId: tx.id !== undefined ? String(tx.id) : undefined,
        amountNgn,
        currency,
        payerName: tx.customer?.name || undefined,
        message,
      });
    } catch (err) {
      console.error('Flutterwave verify network error:', err);
      res.status(502).json({
        configured: true,
        verified: false,
        status: 'error',
        error: 'Could not reach Flutterwave verification servers right now.',
      });
    }
  });

  app.post('/api/payments/flutterwave/webhook', (req: Request, res: Response) => {
    const expectedHash = getFlutterwaveWebhookHash();
    const receivedHash = (req.header('verif-hash') || '').trim();

    if (!expectedHash || !receivedHash || !timingSafeMatch(receivedHash, expectedHash)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const payload = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      event?: string;
      data?: { tx_ref?: string; status?: string; id?: number | string };
    };

    console.info('Flutterwave webhook received:', {
      event: typeof payload.event === 'string' ? payload.event : 'unknown',
      txRef: typeof payload.data?.tx_ref === 'string' ? payload.data.tx_ref : 'unknown',
      status: typeof payload.data?.status === 'string' ? payload.data.status : 'unknown',
    });

    res.status(200).json({ received: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.use((_req: Request, res: Response) => {
      res.status(503).send('Build output not found. Run npm run build first.');
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`YardPlug server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start YardPlug server:', err);
  process.exit(1);
});
