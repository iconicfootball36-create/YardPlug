/**
 * Payment gateway client helpers for YardPlug.
 *
 * Security notes:
 * - No secret payment keys are ever stored in frontend code.
 * - Frontend never trusts client-supplied amounts or marks payments verified.
 * - Real Flutterwave payments are initiated and verified via `/api/payments/flutterwave/*`
 *   (Express `server.ts` locally / AI Studio, and Vercel Serverless Functions in `/api/` on Vercel)
 *   using server-only `FLUTTERWAVE_SECRET_KEY`.
 */

export interface FlutterwaveStatusResult {
  provider: 'flutterwave';
  configured: boolean;
  feeNgn: number;
  feeKobo: number;
  currency: 'NGN';
}

export interface BlueTickFlutterwaveInitRequest {
  storeId: string;
  storeName: string;
  customerEmail: string;
  customerName: string;
  customerPhone?: string;
  redirectUrl?: string;
}

export interface BlueTickFlutterwaveInitResult {
  configured: boolean;
  provider: 'flutterwave';
  reference: string;
  paymentUrl?: string;
  feeNgn?: number;
  currency?: 'NGN';
  message: string;
  error?: string;
}

export interface FlutterwaveVerifyResult {
  configured: boolean;
  verified: boolean;
  status: string;
  reference?: string;
  flwRef?: string;
  transactionId?: string;
  amountNgn?: number;
  currency?: string;
  payerName?: string;
  message: string;
  error?: string;
}

/**
 * Safely converts any error/message field returned by a server or proxy
 * (including Vercel's `{ error: { code, message } }` JSON shape) into a plain string
 * so React never crashes trying to render an object as a child.
 */
function toErrorText(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return obj.error.trim();
    }
  }
  return fallback;
}

export async function getFlutterwaveStatus(): Promise<FlutterwaveStatusResult> {
  try {
    const res = await fetch('/api/payments/flutterwave/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { provider: 'flutterwave', configured: false, feeNgn: 1000, feeKobo: 100000, currency: 'NGN' };
    }
    const data = (await res.json().catch(() => null)) as Partial<FlutterwaveStatusResult> | null;
    return {
      provider: 'flutterwave',
      configured: Boolean(data?.configured),
      feeNgn: typeof data?.feeNgn === 'number' ? data.feeNgn : 1000,
      feeKobo: typeof data?.feeKobo === 'number' ? data.feeKobo : 100000,
      currency: 'NGN',
    };
  } catch {
    return { provider: 'flutterwave', configured: false, feeNgn: 1000, feeKobo: 100000, currency: 'NGN' };
  }
}

export async function initiateBlueTickFlutterwavePayment(
  req: BlueTickFlutterwaveInitRequest
): Promise<BlueTickFlutterwaveInitResult> {
  try {
    const res = await fetch('/api/payments/flutterwave/initiate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(req),
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;

    if (!res.ok || data?.error) {
      const friendlyFallback =
        res.status === 404
          ? 'Payment endpoint is not deployed on this host yet. Redeploy after adding the Vercel API routes and environment variables.'
          : 'Could not start Flutterwave checkout right now.';
      const errMsg = toErrorText(data?.error ?? data?.message, friendlyFallback);
      return {
        configured: Boolean(data?.configured),
        provider: 'flutterwave',
        reference: typeof data?.reference === 'string' ? data.reference : '',
        message: errMsg,
        error: errMsg,
      };
    }

    return {
      configured: Boolean(data?.configured),
      provider: 'flutterwave',
      reference: typeof data?.reference === 'string' ? data.reference : '',
      paymentUrl: typeof data?.paymentUrl === 'string' ? data.paymentUrl : undefined,
      feeNgn: typeof data?.feeNgn === 'number' ? data.feeNgn : undefined,
      currency: data?.currency === 'NGN' ? 'NGN' : undefined,
      message: toErrorText(data?.message, 'Flutterwave checkout ready.'),
    };
  } catch {
    const errMsg = 'Could not reach the payment server. Please check your connection and try again.';
    return {
      configured: false,
      provider: 'flutterwave',
      reference: '',
      message: errMsg,
      error: errMsg,
    };
  }
}

export async function verifyFlutterwavePayment(params: {
  transactionId?: string;
  txRef?: string;
  storeId?: string;
}): Promise<FlutterwaveVerifyResult> {
  const qs = new URLSearchParams();
  if (params.transactionId?.trim()) {
    qs.set('transaction_id', params.transactionId.trim());
  }
  if (params.txRef?.trim()) {
    qs.set('tx_ref', params.txRef.trim());
  }
  if (params.storeId?.trim()) {
    qs.set('store_id', params.storeId.trim());
  }

  try {
    const res = await fetch(`/api/payments/flutterwave/verify?${qs.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;

    if (!res.ok) {
      const errMsg = toErrorText(
        data?.error ?? data?.message,
        res.status === 404
          ? 'Payment verification endpoint is not deployed on this host yet.'
          : 'Could not verify payment with Flutterwave right now.'
      );
      return {
        configured: Boolean(data?.configured ?? res.status !== 404),
        verified: false,
        status: 'error',
        message: errMsg,
        error: errMsg,
      };
    }

    const verified = Boolean(data?.verified);
    return {
      configured: Boolean(data?.configured),
      verified,
      status: typeof data?.status === 'string' ? data.status : 'unknown',
      reference: typeof data?.reference === 'string' ? data.reference : undefined,
      flwRef: typeof data?.flwRef === 'string' ? data.flwRef : undefined,
      transactionId: typeof data?.transactionId === 'string' ? data.transactionId : undefined,
      amountNgn: typeof data?.amountNgn === 'number' ? data.amountNgn : undefined,
      currency: typeof data?.currency === 'string' ? data.currency : undefined,
      payerName: typeof data?.payerName === 'string' ? data.payerName : undefined,
      message: toErrorText(
        data?.message,
        verified ? 'Payment verified with Flutterwave.' : 'Payment not confirmed yet.'
      ),
    };
  } catch {
    const errMsg = 'Could not reach the payment verification server right now.';
    return {
      configured: false,
      verified: false,
      status: 'error',
      message: errMsg,
      error: errMsg,
    };
  }
}
