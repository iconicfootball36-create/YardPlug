import React, { useState } from 'react';
import {
  CreditCard,
  Building2,
  PhoneCall,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Lock,
  Copy,
  ExternalLink,
} from 'lucide-react';
import { useMarketplace } from '../app/MarketplaceContext';
import { formatNaira } from '../utils/format';

interface FlutterwaveCheckoutModalProps {
  orderId: string;
  amountKobo: number;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  storeName: string;
  onSuccess: () => void;
  onClose: () => void;
}

type PayChannel = 'card' | 'transfer' | 'ussd';

export const FlutterwaveCheckoutModal: React.FC<FlutterwaveCheckoutModalProps> = ({
  orderId,
  amountKobo,
  customerEmail,
  customerName,
  customerPhone,
  storeName,
  onSuccess,
  onClose,
}) => {
  const { verifyPaymentSimulation, pushToast } = useMarketplace();
  const [channel, setChannel] = useState<PayChannel>('card');
  const [verifying, setVerifying] = useState(false);
  const [copiedAccount, setCopiedAccount] = useState(false);
  const [successPaid, setSuccessPaid] = useState(false);
  const [simulatedRef] = useState(`YP-FLW-${orderId.slice(-6).toUpperCase()}-${Date.now().toString().slice(-6)}`);

  // Simulated virtual account for transfer
  const virtualAccount = {
    bank: 'Wema Bank / Flutterwave',
    accountNumber: `029${orderId.replace(/\D/g, '').slice(-7).padStart(7, '489201')}`,
    accountName: `YardPlug / ${customerName.slice(0, 15)}`,
  };

  const handleCompletePayment = async () => {
    setVerifying(true);
    try {
      // Simulate Flutterwave Standard hosted callback verification on trusted backend
      const verified = await verifyPaymentSimulation(orderId, simulatedRef, amountKobo);
      if (verified) {
        setSuccessPaid(true);
        setTimeout(() => {
          onSuccess();
        }, 1200);
      } else {
        pushToast('Verification failed', 'Amount or signature mismatch. Please try again.', 'error');
      }
    } catch (err) {
      pushToast('Payment error', err instanceof Error ? err.message : 'Could not verify payment.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedAccount(true);
    pushToast('Copied', 'Account number copied to clipboard.', 'info');
    setTimeout(() => setCopiedAccount(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-200 my-auto">
        {/* Modal Top Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#2457D6]/10 text-[#2457D6] flex items-center justify-center font-bold">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-base font-extrabold text-[#172C35]">Flutterwave Checkout</h3>
                <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.5 rounded">
                  Sandbox
                </span>
              </div>
              <p className="text-xs text-slate-500">Paying store: {storeName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center hover:bg-slate-200 text-sm font-bold transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Big Amount Card */}
        <div className="bg-[#172C35] text-white rounded-2xl p-4 sm:p-5 text-center space-y-1 shadow-inner">
          <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Total Amount to Pay
          </p>
          <p className="text-3xl sm:text-4xl font-black text-[#B8E34A] tabular-nums tracking-tight">
            {formatNaira(amountKobo)}
          </p>
          <div className="text-[11px] text-slate-300 flex items-center justify-center gap-2 pt-1">
            <span className="font-mono">Ref: {simulatedRef}</span>
          </div>
        </div>

        {successPaid ? (
          <div className="py-8 text-center space-y-3 animate-in fade-in zoom-in-95">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h4 className="text-xl font-extrabold text-[#172C35]">Payment Verified!</h4>
            <p className="text-xs text-slate-600 max-w-xs mx-auto">
              Backend verified Flutterwave signature and settled {formatNaira(amountKobo)}. Redirecting to your order…
            </p>
          </div>
        ) : (
          <>
            {/* Payment Channel Tabs */}
            <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 text-xs font-semibold text-slate-600">
              <button
                type="button"
                onClick={() => setChannel('card')}
                className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  channel === 'card' ? 'bg-white text-[#2457D6] shadow-xs font-bold' : 'hover:text-[#172C35]'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5" />
                Card
              </button>
              <button
                type="button"
                onClick={() => setChannel('transfer')}
                className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  channel === 'transfer' ? 'bg-white text-[#2457D6] shadow-xs font-bold' : 'hover:text-[#172C35]'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Transfer
              </button>
              <button
                type="button"
                onClick={() => setChannel('ussd')}
                className={`py-2 rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  channel === 'ussd' ? 'bg-white text-[#2457D6] shadow-xs font-bold' : 'hover:text-[#172C35]'
                }`}
              >
                <PhoneCall className="w-3.5 h-3.5" />
                USSD
              </button>
            </div>

            {/* Channel Details */}
            {channel === 'card' && (
              <div className="space-y-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-xs text-slate-700">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Card Number</label>
                  <div className="relative">
                    <input
                      readOnly
                      value="5399 •••• •••• 8201 (Mastercard)"
                      className="w-full bg-white px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs text-[#172C35]"
                    />
                    <span className="absolute right-3 top-2.5 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                      Demo Card
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">Valid Thru</label>
                    <input
                      readOnly
                      value="12 / 28"
                      className="w-full bg-white px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs text-[#172C35]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">CVV</label>
                    <input
                      readOnly
                      value="•••"
                      className="w-full bg-white px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs text-[#172C35]"
                    />
                  </div>
                </div>
              </div>
            )}

            {channel === 'transfer' && (
              <div className="space-y-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-xs text-slate-700">
                <p className="text-[11px] text-slate-500">
                  Transfer the exact amount to the dedicated Flutterwave checkout account below:
                </p>
                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Bank:</span>
                    <span className="font-bold text-[#172C35]">{virtualAccount.bank}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Account Number:</span>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-black text-sm text-[#2457D6]">
                        {virtualAccount.accountNumber}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(virtualAccount.accountNumber)}
                        className="p-1 rounded hover:bg-slate-100 text-slate-600"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Beneficiary:</span>
                    <span className="font-semibold text-[#172C35]">{virtualAccount.accountName}</span>
                  </div>
                </div>
              </div>
            )}

            {channel === 'ussd' && (
              <div className="space-y-2 bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-xs text-slate-700 text-center">
                <p className="text-slate-500">Dial this code on your mobile phone to authorize:</p>
                <p className="text-base font-mono font-black text-[#2457D6] bg-white py-2 rounded-xl border border-slate-200">
                  *737*000*4928#
                </p>
                <p className="text-[11px] text-slate-400">Guaranty Trust Bank / Zenith / Access</p>
              </div>
            )}

            {/* Security note */}
            <div className="rounded-xl bg-blue-50/80 border border-blue-200 p-3 flex items-start gap-2.5 text-xs text-blue-900">
              <ShieldCheck className="w-4 h-4 text-[#2457D6] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Our backend independently validates transaction reference, amount ({formatNaira(amountKobo)}), and signature before marking this order as paid.
              </p>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={verifying}
                onClick={handleCompletePayment}
                className="w-full min-h-[50px] rounded-xl bg-[#2457D6] text-white text-base font-black hover:bg-[#1B46B3] transition-all flex items-center justify-center gap-2 shadow-md disabled:opacity-50"
              >
                {verifying ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Verifying with Flutterwave…
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    Pay {formatNaira(amountKobo)}
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={verifying}
                onClick={onClose}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
              >
                Close / Pay Later
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
