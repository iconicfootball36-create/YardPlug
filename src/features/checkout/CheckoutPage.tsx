import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { initiateBackendPayment } from '../../services/payments';
import { FulfillmentType, PaymentMethod } from '../../types/marketplace';
import { DELIVERY_FEE_KOBO, formatNaira } from '../../utils/format';

export const CheckoutPage: React.FC = () => {
  const {
    cart,
    cartStoreName,
    cartSubtotalKobo,
    profile,
    firebaseUser,
    isDemoMode,
    resendVerification,
    placeOrder,
    pushToast,
  } = useMarketplace();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [fulfillment, setFulfillment] = useState<FulfillmentType>(
    params.get('fulfillment') === 'pickup' ? 'pickup' : 'delivery'
  );
  const [customerName, setCustomerName] = useState(profile?.displayName || '');
  const [customerPhone, setCustomerPhone] = useState(profile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(profile?.email || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('flutterwave_pending');
  const [submitting, setSubmitting] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [orderDoneId, setOrderDoneId] = useState<string | null>(null);

  if (orderDoneId) {
    return (
      <div className="max-w-xl mx-auto px-4 pt-10">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#B8E34A]/50 text-[#172C35] mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Order submitted</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Reference <strong>{orderDoneId}</strong> has been logged for <strong>{cartStoreName || 'the vendor'}</strong>.
            {paymentNotice ? ` ${paymentNotice}` : ' Pay on pickup directly with the verified store.'}
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Link
              to="/orders"
              className="flex-1 min-h-[46px] rounded-xl bg-[#2457D6] text-white text-sm font-bold inline-flex items-center justify-center hover:bg-[#1B46B3]"
            >
              View my orders
            </Link>
            <Link
              to="/"
              className="flex-1 min-h-[46px] rounded-xl border border-slate-200 text-sm font-semibold text-[#172C35] inline-flex items-center justify-center"
            >
              Back home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 pt-10">
        <EmptyState
          Icon={ShieldCheck}
          title="Nothing to check out"
          description="Your cart is currently empty."
          actionLabel="Explore products"
          onAction={() => navigate('/explore?tab=products')}
        />
      </div>
    );
  }

  const deliveryFee = fulfillment === 'delivery' ? DELIVERY_FEE_KOBO : 0;
  const totalKobo = cartSubtotalKobo + deliveryFee;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || customerPhone.trim().length < 7) return;
    if (fulfillment === 'delivery' && deliveryAddress.trim().length < 5) {
      pushToast('Delivery address required', 'Please enter a hostel, street, or landmark.', 'warning');
      return;
    }

    if (!isDemoMode && !firebaseUser) {
      pushToast('Sign in required', 'Please sign in to place your order with verified stores.', 'warning');
      navigate('/auth?redirect=/checkout');
      return;
    }

    if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
      try {
        await firebaseUser.reload();
      } catch {}
      if (!firebaseUser.emailVerified) {
        pushToast('Verification required', 'Please verify your email before confirming your order.', 'warning');
        return;
      }
    }

    setSubmitting(true);
    try {
      const itemsSummary = cart
        .map((i) => `${i.quantity}× ${i.title}`)
        .join(', ')
        .slice(0, 390);
      const itemsCount = cart.reduce((acc, i) => acc + i.quantity, 0);

      const order = await placeOrder({
        vendorUid: cart[0].vendorUid,
        storeId: cart[0].storeId,
        storeName: cart[0].storeName,
        fulfillment,
        deliveryAddress: fulfillment === 'delivery' ? deliveryAddress.trim() : '',
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        subtotalKobo: cartSubtotalKobo,
        deliveryFeeKobo: deliveryFee,
        totalKobo,
        paymentMethod,
        itemsCount,
        itemsSummary,
      });

      if (paymentMethod === 'flutterwave_pending') {
        const res = await initiateBackendPayment({
          orderId: order.id,
          amountKobo: totalKobo,
          customerEmail: customerEmail || 'buyer@example.ng',
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          currency: 'NGN',
        });
        setPaymentNotice(res.message);
      }

      setOrderDoneId(order.id);
      pushToast('Order logged', 'Order sent directly to the vendor with live notifications.', 'success');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">Checkout</h1>
        <p className="text-sm text-slate-600 mt-1">
          Store: <strong className="text-[#172C35]">{cartStoreName}</strong>
        </p>
      </div>

      {!firebaseUser && !isDemoMode && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm text-blue-950">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#2457D6] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Sign in to complete order</p>
              <p className="text-xs text-blue-800">
                Sign in with email verification so the seller receives your order and you can track real-time handover updates.
              </p>
            </div>
          </div>
          <Link
            to="/auth?redirect=/checkout"
            className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-bold inline-flex items-center justify-center shrink-0 hover:bg-[#1B46B3]"
          >
            Sign in
          </Link>
        </div>
      )}

      {firebaseUser && !firebaseUser.emailVerified && !isDemoMode && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm text-amber-950">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Email verification required</p>
              <p className="text-xs text-amber-800">
                Check {firebaseUser.email} to verify before submitting this order to the vendor.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                await resendVerification();
              }}
              className="min-h-[36px] px-3 rounded-lg border border-amber-300 text-xs font-semibold hover:bg-amber-100"
            >
              Resend email
            </button>
            <button
              type="button"
              onClick={async () => {
                await firebaseUser.reload();
                if (firebaseUser.emailVerified) {
                  pushToast('Verified!', 'Your email is confirmed. You can now place your order.', 'success');
                } else {
                  pushToast('Not verified yet', 'Please click the link in your email first, then tap refresh.', 'info');
                }
              }}
              className="min-h-[36px] px-3 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700"
            >
              Refresh
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleConfirm} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* Customer Details */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-[#172C35]">1. Customer details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="co-name">
                  Full name
                </label>
                <input
                  id="co-name"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="co-phone">
                  Phone number
                </label>
                <input
                  id="co-phone"
                  required
                  minLength={7}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0803 000 0000"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="co-email">
                Email (for order receipt)
              </label>
              <input
                id="co-email"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
              />
            </div>
          </section>

          {/* Delivery or Pickup */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-[#172C35]">2. Delivery or pickup</h2>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFulfillment('delivery')}
                className={`min-h-[46px] rounded-xl border text-sm font-semibold ${
                  fulfillment === 'delivery'
                    ? 'bg-[#2457D6] text-white border-[#2457D6]'
                    : 'bg-white text-[#172C35] border-slate-200'
                }`}
              >
                Delivery ({formatNaira(DELIVERY_FEE_KOBO)})
              </button>
              <button
                type="button"
                onClick={() => setFulfillment('pickup')}
                className={`min-h-[46px] rounded-xl border text-sm font-semibold ${
                  fulfillment === 'pickup'
                    ? 'bg-[#2457D6] text-white border-[#2457D6]'
                    : 'bg-white text-[#172C35] border-slate-200'
                }`}
              >
                Vendor pickup (Free)
              </button>
            </div>
            {fulfillment === 'delivery' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="co-addr">
                  Delivery address / landmark
                </label>
                <input
                  id="co-addr"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="e.g., Phase II, beside Faculty Gate, Oye-Ekiti"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>
            )}
          </section>

          {/* Payment Method */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="text-base font-bold text-[#172C35]">3. Payment method</h2>
            <div className="space-y-2.5">
              <label
                className={`flex items-start gap-3 rounded-xl border p-4 cursor-pointer ${
                  paymentMethod === 'flutterwave_pending'
                    ? 'border-[#2457D6] bg-[#2457D6]/5'
                    : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="pay"
                  checked={paymentMethod === 'flutterwave_pending'}
                  onChange={() => setPaymentMethod('flutterwave_pending')}
                  className="mt-1"
                />
                <div>
                  <p className="text-sm font-bold text-[#172C35]">Flutterwave (Backend integration placeholder)</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Card, transfer, and USSD checkout will be verified exclusively via a trusted backend webhook.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 rounded-xl border p-4 cursor-pointer ${
                  paymentMethod === 'pay_on_pickup'
                    ? 'border-[#2457D6] bg-[#2457D6]/5'
                    : 'border-slate-200'
                }`}
              >
                <input
                  type="radio"
                  name="pay"
                  checked={paymentMethod === 'pay_on_pickup'}
                  onChange={() => setPaymentMethod('pay_on_pickup')}
                  className="mt-1"
                />
                <div>
                  <p className="text-sm font-bold text-[#172C35]">Pay on pickup / vendor confirmation</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Arrange payment directly with the approved vendor upon handover.
                  </p>
                </div>
              </label>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-3 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                No live charge is processed in this frontend build. YardPlug never fakes payment success or holds funds in a buyer wallet.
              </span>
            </div>
          </section>
        </div>

        {/* Summary */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 lg:sticky lg:top-24">
          <h2 className="text-base font-bold text-[#172C35]">Order summary</h2>
          <div className="divide-y divide-slate-100 text-sm">
            {cart.map((item) => (
              <div key={item.productId} className="py-2.5 flex justify-between gap-3">
                <span className="text-slate-700 truncate">
                  {item.quantity}× {item.title}
                </span>
                <span className="font-semibold text-[#172C35] tabular-nums shrink-0">
                  {formatNaira(item.priceKobo * item.quantity)}
                </span>
              </div>
            ))}
          </div>
          <div className="border-t border-slate-100 pt-3 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="font-semibold tabular-nums">{formatNaira(cartSubtotalKobo)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Delivery</span>
              <span className="font-semibold tabular-nums">
                {deliveryFee === 0 ? 'Free' : formatNaira(deliveryFee)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-100 text-base">
              <span className="font-bold text-[#172C35]">Total</span>
              <span className="font-extrabold text-[#2457D6] tabular-nums">
                {formatNaira(totalKobo)}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors disabled:opacity-50"
          >
            {submitting
              ? 'Submitting order…'
              : !firebaseUser && !isDemoMode
                ? 'Sign in to confirm order'
                : firebaseUser && !firebaseUser.emailVerified && !isDemoMode
                  ? 'Verify email to confirm order'
                  : 'Confirm order'}
          </button>
        </aside>
      </form>
    </div>
  );
};
