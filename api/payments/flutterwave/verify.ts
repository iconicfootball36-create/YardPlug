import fs from 'node:fs';
import path from 'node:path';

interface ApiReq {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface ApiRes {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => { json: (body: unknown) => void };
}

const BLUE_TICK_FEE_NGN = 1000;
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
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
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
    // ignore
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
      // fallback to built-in catalog
    }
  }

  return LISTING_PACKAGES_SERVER[cleanId] ?? null;
}

function getSecretKey(): string {
  const raw = (process.env.FLUTTERWAVE_SECRET_KEY || '')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim();
  if (!raw || raw.startsWith('MY_')) return '';
  return raw;
}

function getQueryParam(req: ApiReq, key: string): string {
  const raw = req.query?.[key];
  if (Array.isArray(raw)) return (raw[0] || '').trim();
  return (raw || '').trim();
}

function isValidTxRef(raw: string): boolean {
  return /^[a-zA-Z0-9_-]{4,120}$/.test(raw);
}

function isValidTransactionId(raw: string): boolean {
  return /^\d{1,32}$/.test(raw);
}

export default async function handler(req: ApiReq, res: ApiRes): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const secretKey = getSecretKey();
  if (!secretKey) {
    res.status(200).json({
      configured: false,
      verified: false,
      status: 'unconfigured',
      message:
        'Flutterwave is not configured yet. Add FLUTTERWAVE_SECRET_KEY in your hosting environment variables and redeploy.',
    });
    return;
  }

  const transactionId = getQueryParam(req, 'transaction_id');
  const txRef = getQueryParam(req, 'tx_ref');
  const storeId = getQueryParam(req, 'store_id');
  const requestedPurpose = getQueryParam(req, 'purpose');
  const requestedPlanId = getQueryParam(req, 'plan_id');
  const requestedPackageId = getQueryParam(req, 'package_id');
  const requestedProductId = getQueryParam(req, 'product_id');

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
        customer?: { name?: string };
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
  } catch {
    res.status(502).json({
      configured: true,
      verified: false,
      status: 'error',
      error: 'Could not reach Flutterwave verification servers right now.',
    });
  }
}
