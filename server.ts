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
const PROMOTION_PLANS_SERVER: Record<
  string,
  { id: string; name: string; feeNgn: number; feeKobo: number; durationDays: number }
> = {
  promo_3d: { id: 'promo_3d', name: 'Starter Boost', feeNgn: 500, feeKobo: 50000, durationDays: 3 },
  promo_7d: { id: 'promo_7d', name: 'Weekly Spotlight', feeNgn: 1000, feeKobo: 100000, durationDays: 7 },
  promo_14d: { id: 'promo_14d', name: 'Campus Push', feeNgn: 2000, feeKobo: 200000, durationDays: 14 },
  promo_30d: { id: 'promo_30d', name: 'Monthly Showcase', feeNgn: 4000, feeKobo: 400000, durationDays: 30 },
};
const LISTING_PACKAGES_SERVER: Record<
  string,
  { id: string; name: string; feeNgn: number; feeKobo: number; listingLimit: number; durationDays: number }
> = {
  pkg_starter_15: { id: 'pkg_starter_15', name: 'Starter Pack', feeNgn: 500, feeKobo: 50000, listingLimit: 10, durationDays: 7 },
  pkg_growth_40: { id: 'pkg_growth_40', name: 'Growth Store', feeNgn: 1000, feeKobo: 100000, listingLimit: 20, durationDays: 15 },
  pkg_pro_150: { id: 'pkg_pro_150', name: 'Pro Store', feeNgn: 2500, feeKobo: 250000, listingLimit: 35, durationDays: 20 },
};
const FLW_API_BASE = 'https://api.flutterwave.com/v3';

function getFirebaseConfigForLookup(): { projectId: string; databaseId: string } | null {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    if (
      parsed.projectId &&
      /^[a-z0-9-]+$/.test(parsed.projectId) &&
      parsed.firestoreDatabaseId &&
      /^[a-zA-Z0-9_-]+$/.test(parsed.firestoreDatabaseId)
    ) {
      return { projectId: parsed.projectId, databaseId: parsed.firestoreDatabaseId };
    }
  } catch {
    // ignore missing config
  }
  return null;
}

async function resolveListingPackageFromServer(
  packageId: string
): Promise<{ id: string; name: string; feeNgn: number; feeKobo: number; listingLimit: number; durationDays: number } | null> {
  const cleanId = packageId.trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleanId)) return null;

  const fbCfg = getFirebaseConfigForLookup();
  if (fbCfg) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${fbCfg.projectId}/databases/${fbCfg.databaseId}/documents/listingPackages/${encodeURIComponent(cleanId)}`;
      const resp = await fetch(url, { method: 'GET', headers: { Accept: 'application/json' } });
      if (resp.ok) {
        const docJson = (await resp.json().catch(() => null)) as {
          fields?: Record<string, { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean }>;
        } | null;
        const fields = docJson?.fields;
        if (fields) {
          const isAvailable = fields.isAvailable?.booleanValue !== false;
          const priceKobo = Number(fields.priceKobo?.integerValue ?? fields.priceKobo?.doubleValue ?? 0);
          const listingLimit = Math.trunc(Number(fields.listingLimit?.integerValue ?? fields.listingLimit?.doubleValue ?? 0));
          const durationDays = Math.trunc(Number(fields.durationDays?.integerValue ?? fields.durationDays?.doubleValue ?? 30));
          const name = String(fields.name?.stringValue || cleanId).trim().slice(0, 100);
          if (isAvailable && priceKobo >= 10000 && listingLimit >= 6 && listingLimit <= 10000 && durationDays >= 1 && durationDays <= 365) {
            return {
              id: cleanId,
              name,
              feeKobo: Math.round(priceKobo),
              feeNgn: Math.round(priceKobo / 100),
              listingLimit,
              durationDays,
            };
          }
          if (!isAvailable) {
            return null;
          }
        }
      }
    } catch {
      // fallback to built-in package catalog
    }
  }

  return LISTING_PACKAGES_SERVER[cleanId] ?? null;
}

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

function buildSafeRedirectUrl(req: Request, candidate: unknown, defaultPath = '/sell?tab=bluetick'): string {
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

  const defaultRedirect = `${fallbackOrigin}${defaultPath}`;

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
      promotionPlans: Object.values(PROMOTION_PLANS_SERVER),
      listingPackages: Object.values(LISTING_PACKAGES_SERVER),
    });
  });

  app.post('/api/payments/flutterwave/initiate', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

    const purposeRaw = typeof body.purpose === 'string' ? body.purpose.trim() : 'blue_tick_verification';
    const isPromotion = purposeRaw === 'product_promotion';
    const isListingPackage = purposeRaw === 'listing_package';
    if (
      purposeRaw !== 'blue_tick_verification' &&
      purposeRaw !== 'product_promotion' &&
      purposeRaw !== 'listing_package'
    ) {
      res.status(400).json({ error: 'Unsupported payment purpose.' });
      return;
    }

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

    let feeNgn = BLUE_TICK_FEE_NGN;
    let feeKobo = BLUE_TICK_FEE_KOBO;
    let selectedPlan: { id: string; name: string; feeNgn: number; feeKobo: number; durationDays: number } | undefined;
    let selectedListingPkg:
      | { id: string; name: string; feeNgn: number; feeKobo: number; listingLimit: number; durationDays: number }
      | undefined;
    let productIdRaw = '';
    let productTitleRaw = '';

    if (isPromotion) {
      const planIdRaw = typeof body.planId === 'string' ? body.planId.trim() : '';
      selectedPlan = PROMOTION_PLANS_SERVER[planIdRaw];
      if (!selectedPlan) {
        res.status(400).json({ error: 'Select a valid promotion plan (minimum ₦500 for 3 days).' });
        return;
      }
      productIdRaw = typeof body.productId === 'string' ? body.productId.trim() : '';
      productTitleRaw = typeof body.productTitle === 'string' ? body.productTitle.trim() : '';
      if (!productIdRaw || productIdRaw.length > 100 || !/^[a-zA-Z0-9_-]+$/.test(productIdRaw)) {
        res.status(400).json({ error: 'A valid productId is required to promote a product.' });
        return;
      }
      if (!productTitleRaw || productTitleRaw.length < 2 || productTitleRaw.length > 120) {
        res.status(400).json({ error: 'A valid productTitle is required.' });
        return;
      }
      feeNgn = selectedPlan.feeNgn;
      feeKobo = selectedPlan.feeKobo;
    } else if (isListingPackage) {
      const packageIdRaw = typeof body.packageId === 'string' ? body.packageId.trim() : '';
      const resolvedPkg = await resolveListingPackageFromServer(packageIdRaw);
      if (!resolvedPkg) {
        res.status(400).json({ error: 'Select a valid available listing package.' });
        return;
      }
      selectedListingPkg = resolvedPkg;
      feeNgn = resolvedPkg.feeNgn;
      feeKobo = resolvedPkg.feeKobo;
    }

    const txRefPrefix = isPromotion ? 'YP-PR' : isListingPackage ? 'YP-LP' : 'YP-BT';
    const txRef = `${txRefPrefix}-${sanitizeIdPart(storeIdRaw)}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const secretKey = getFlutterwaveSecretKey();

    if (!secretKey) {
      res.status(200).json({
        configured: false,
        provider: 'flutterwave',
        reference: txRef,
        feeNgn,
        feeKobo,
        planId: selectedPlan?.id,
        packageId: selectedListingPkg?.id,
        packageName: selectedListingPkg?.name,
        listingLimit: selectedListingPkg?.listingLimit,
        durationDays: selectedPlan?.durationDays ?? selectedListingPkg?.durationDays,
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

    const redirectUrl = buildSafeRedirectUrl(
      req,
      body.redirectUrl,
      isPromotion ? '/sell?tab=promote' : isListingPackage ? '/sell?tab=products' : '/sell?tab=bluetick'
    );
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
          // Server-authoritative fee derived from catalog/plan — never read from client body.
          amount: feeNgn,
          currency: 'NGN',
          redirect_url: redirectUrl,
          customer: {
            email: customerEmailRaw,
            name: safeName,
            ...(safePhone ? { phonenumber: safePhone } : {}),
          },
          customizations:
            isPromotion && selectedPlan
              ? {
                  title: 'YardPlug Promote',
                  description: `${selectedPlan.name} (${selectedPlan.durationDays} days · ₦${feeNgn.toLocaleString('en-NG')}) for ${productTitleRaw}`,
                }
              : isListingPackage && selectedListingPkg
                ? {
                    title: 'YardPlug Store Plan',
                    description: `${selectedListingPkg.name} (up to ${selectedListingPkg.listingLimit} listings · ${selectedListingPkg.durationDays} days · ₦${feeNgn.toLocaleString('en-NG')}) for ${storeNameRaw}`,
                  }
                : {
                    title: 'YardPlug Verified',
                    description: `Blue Tick verification review fee (₦${BLUE_TICK_FEE_NGN.toLocaleString('en-NG')}) for ${storeNameRaw}`,
                  },
          meta:
            isPromotion && selectedPlan
              ? {
                  purpose: 'product_promotion',
                  planId: selectedPlan.id,
                  durationDays: String(selectedPlan.durationDays),
                  expectedAmountNgn: String(selectedPlan.feeNgn),
                  storeId: storeIdRaw,
                  storeName: storeNameRaw,
                  productId: productIdRaw,
                  productTitle: productTitleRaw,
                }
              : isListingPackage && selectedListingPkg
                ? {
                    purpose: 'listing_package',
                    packageId: selectedListingPkg.id,
                    packageName: selectedListingPkg.name,
                    listingLimit: String(selectedListingPkg.listingLimit),
                    durationDays: String(selectedListingPkg.durationDays),
                    expectedAmountNgn: String(selectedListingPkg.feeNgn),
                    storeId: storeIdRaw,
                    storeName: storeNameRaw,
                  }
                : {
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
        feeNgn,
        feeKobo,
        planId: selectedPlan?.id,
        packageId: selectedListingPkg?.id,
        packageName: selectedListingPkg?.name,
        listingLimit: selectedListingPkg?.listingLimit,
        durationDays: selectedPlan?.durationDays ?? selectedListingPkg?.durationDays,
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
    const requestedPurpose = typeof req.query.purpose === 'string' ? req.query.purpose.trim() : '';
    const requestedPlanId = typeof req.query.plan_id === 'string' ? req.query.plan_id.trim() : '';
    const requestedPackageId = typeof req.query.package_id === 'string' ? req.query.package_id.trim() : '';
    const requestedProductId = typeof req.query.product_id === 'string' ? req.query.product_id.trim() : '';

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
          meta?: {
            storeId?: string;
            purpose?: string;
            planId?: string;
            packageId?: string;
            packageName?: string;
            listingLimit?: string | number;
            productId?: string;
            durationDays?: string | number;
          };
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
      const txPurpose =
        tx.meta?.purpose ||
        (returnedTxRef.startsWith('YP-PR-')
          ? 'product_promotion'
          : returnedTxRef.startsWith('YP-LP-')
            ? 'listing_package'
            : 'blue_tick_verification');
      const resolvedPurpose = requestedPurpose || txPurpose;
      const isPromoTx = resolvedPurpose === 'product_promotion';
      const isListingPkgTx = resolvedPurpose === 'listing_package';
      const metaPlanId = tx.meta?.planId ? String(tx.meta.planId) : '';
      const activePlanId = requestedPlanId || metaPlanId;
      const resolvedPlan = activePlanId ? PROMOTION_PLANS_SERVER[activePlanId] : undefined;
      const metaPackageId = tx.meta?.packageId ? String(tx.meta.packageId) : '';
      const activePackageId = requestedPackageId || metaPackageId;
      const resolvedListingPkg = isListingPkgTx && activePackageId
        ? await resolveListingPackageFromServer(activePackageId)
        : null;
      const requiredAmountNgn = isPromoTx
        ? resolvedPlan?.feeNgn ?? 500
        : isListingPkgTx
          ? resolvedListingPkg?.feeNgn ?? 500
          : BLUE_TICK_FEE_NGN;

      const refMatches = !txRef || returnedTxRef === txRef;
      const storeMatches = !storeId || !tx.meta?.storeId || String(tx.meta.storeId) === storeId;
      const purposeMatches = !requestedPurpose || txPurpose === requestedPurpose;
      const planMatches = !requestedPlanId || !metaPlanId || metaPlanId === requestedPlanId;
      const packageMatches = !requestedPackageId || !metaPackageId || metaPackageId === requestedPackageId;
      const productMatches =
        !requestedProductId || !tx.meta?.productId || String(tx.meta.productId) === requestedProductId;
      const listingPkgValid = !isListingPkgTx || Boolean(resolvedListingPkg);
      const amountValid = currency === 'NGN' && amountNgn >= requiredAmountNgn;
      const verified =
        txStatus === 'successful' &&
        refMatches &&
        storeMatches &&
        purposeMatches &&
        planMatches &&
        packageMatches &&
        productMatches &&
        listingPkgValid &&
        amountValid;

      let message = 'Payment verified with Flutterwave.';
      if (!verified) {
        if (txStatus !== 'successful') {
          message = `Flutterwave reports this payment is currently "${txStatus || 'pending'}".`;
        } else if (!purposeMatches) {
          message = 'This transaction was created for a different payment type.';
        } else if (!planMatches) {
          message = 'This transaction was paid for a different promotion plan.';
        } else if (!packageMatches || !listingPkgValid) {
          message = 'This transaction does not match an available listing package.';
        } else if (!productMatches) {
          message = 'This transaction belongs to a different product listing.';
        } else if (!amountValid) {
          message = `Payment amount (${currency} ${amountNgn}) does not meet the required ₦${requiredAmountNgn.toLocaleString('en-NG')} fee.`;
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
        purpose: txPurpose,
        planId: metaPlanId || resolvedPlan?.id,
        packageId: metaPackageId || resolvedListingPkg?.id,
        packageName: resolvedListingPkg?.name ?? (tx.meta?.packageName ? String(tx.meta.packageName) : undefined),
        listingLimit: resolvedListingPkg?.listingLimit ?? (tx.meta?.listingLimit ? Number(tx.meta.listingLimit) : undefined),
        productId: tx.meta?.productId ? String(tx.meta.productId) : undefined,
        durationDays:
          resolvedListingPkg?.durationDays ??
          resolvedPlan?.durationDays ??
          (tx.meta?.durationDays ? Number(tx.meta.durationDays) : undefined),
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
