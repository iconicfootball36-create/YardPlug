/**
 * Payment gateway client helpers for YardPlug.
 *
 * Security notes:
 * - No secret payment keys are ever stored in frontend code.
 * - Frontend never trusts client-supplied amounts or marks payments verified.
 * - Real Flutterwave payments are initiated and verified via `/api/payments/flutterwave/*`
 *   on the Express server using `FLUTTERWAVE_SECRET_KEY`.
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

export async function getFlutterwaveStatus(): Promise<FlutterwaveStatusResult> {
  try {
    const res = await fetch('/api/payments/flutterwave/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { provider: 'flutterwave', configured: false, feeNgn: 1000, feeKobo: 100000, currency: 'NGN' };
    }
    return (await res.json()) as FlutterwaveStatusResult;
  } catch {
    return { provider: 'flutterwave', configured: false, feeNgn: 1000, feeKobo: 100000, currency: 'NGN' };
  }
}

export async function initiateBlueTickFlutterwavePayment(
  req: BlueTickFlutterwaveInitRequest
): Promise<BlueTickFlutterwaveInitResult> {
  const res = await fetch('/api/payments/flutterwave/initiate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(req),
  });

  const data = (await res.json().catch(() => null)) as
    | (Partial<BlueTickFlutterwaveInitResult> & { error?: string })
    | null;

  if (!res.ok || data?.error) {
    return {
      configured: Boolean(data?.configured),
      provider: 'flutterwave',
      reference: data?.reference || '',
      message: data?.error || data?.message || 'Could not start Flutterwave checkout right now.',
      error: data?.error || data?.message || 'Could not start Flutterwave checkout right now.',
    };
  }

  return {
    configured: Boolean(data?.configured),
    provider: 'flutterwave',
    reference: data?.reference || '',
    paymentUrl: data?.paymentUrl,
    feeNgn: data?.feeNgn,
    currency: data?.currency,
    message: data?.message || 'Flutterwave checkout ready.',
  };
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

  const res = await fetch(`/api/payments/flutterwave/verify?${qs.toString()}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  const data = (await res.json().catch(() => null)) as
    | (Partial<FlutterwaveVerifyResult> & { error?: string })
    | null;

  if (!res.ok) {
    return {
      configured: Boolean(data?.configured ?? true),
      verified: false,
      status: 'error',
      message: data?.error || data?.message || 'Could not verify payment with Flutterwave right now.',
      error: data?.error || data?.message,
    };
  }

  return {
    configured: Boolean(data?.configured),
    verified: Boolean(data?.verified),
    status: data?.status || 'unknown',
    reference: data?.reference,
    flwRef: data?.flwRef,
    transactionId: data?.transactionId,
    amountNgn: data?.amountNgn,
    currency: data?.currency,
    payerName: data?.payerName,
    message: data?.message || (data?.verified ? 'Payment verified with Flutterwave.' : 'Payment not confirmed yet.'),
  };
}
