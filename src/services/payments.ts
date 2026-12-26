/**
 * Replaceable payment gateway abstraction for YardPlug.
 *
 * Security notes:
 * - No secret payment keys are ever stored in frontend code.
 * - Frontend never marks an order or booking as "paid" or "verified".
 * - In production, initiatePayment() calls a trusted backend endpoint
 *   (Cloud Run / Cloud Functions) which initializes Flutterwave with the
 *   secret key, handles webhooks, verifies the transaction server-side,
 *   and writes immutable records to `payments` and `transactions`.
 */

export interface PaymentInitRequest {
  orderId: string;
  amountKobo: number;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  currency: 'NGN';
}

export interface PaymentInitResult {
  configured: boolean;
  provider: 'flutterwave';
  reference: string;
  message: string;
}

export async function initiateBackendPayment(
  req: PaymentInitRequest
): Promise<PaymentInitResult> {
  const reference = `YP-FLW-${req.orderId}-${Date.now()}`;
  return {
    configured: false,
    provider: 'flutterwave',
    reference,
    message:
      'Flutterwave server-side verification is not connected yet. Your order is recorded as pending verification — never treated as paid until confirmed by the backend webhook.',
  };
}
