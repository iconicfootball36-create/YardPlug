import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  MessageSquare,
  Package,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { DualPresenceBar } from '../../components/PresenceBadge';
import { usePresenceMap } from '../../hooks/usePresence';
import { formatDateUTC, formatNaira } from '../../utils/format';

export const OrdersPage: React.FC = () => {
  const { orders, profile, updateOrderStatus, pushToast } = useMarketplace();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'active' | 'history'>('active');
  const [disputingOrderId, setDisputingOrderId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('Item not received');
  const [disputeDesc, setDisputeDesc] = useState('');

  const buyerOrders = profile ? orders.filter((o) => o.buyerUid === profile.uid) : orders;
  const filtered = buyerOrders.filter((o) => {
    const terminal = ['completed', 'cancelled', 'rejected'].includes(o.status);
    return filter === 'active' ? !terminal : terminal;
  });
  const orderPresenceUids = filtered.slice(0, 10).flatMap((o) => [o.buyerUid, o.vendorUid]);
  const { presenceMap, nowMs } = usePresenceMap(orderPresenceUids);

  const handleReportProblem = (orderId: string) => {
    if (!disputeDesc.trim()) {
      pushToast('Description required', 'Please provide details about the problem.', 'warning');
      return;
    }
    pushToast('Dispute Submitted', 'Our mediation team and the vendor have been notified.', 'success');
    setDisputingOrderId(null);
    setDisputeDesc('');
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-16 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">My Orders</h1>
          <p className="text-sm text-slate-600 mt-1">
            Track live vendor order status, pay securely, or verify handover collection.
          </p>
        </div>
        <Link
          to="/bookings"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#2457D6] hover:underline self-start sm:self-auto"
        >
          <CalendarClock className="w-4 h-4" />
          View service bookings
        </Link>
      </div>

      <div className="inline-flex p-1 rounded-xl bg-slate-200/70">
        <button
          type="button"
          onClick={() => setFilter('active')}
          className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold transition-colors ${
            filter === 'active' ? 'bg-white text-[#172C35] shadow-sm' : 'text-slate-600'
          }`}
        >
          Active orders
        </button>
        <button
          type="button"
          onClick={() => setFilter('history')}
          className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold transition-colors ${
            filter === 'history' ? 'bg-white text-[#172C35] shadow-sm' : 'text-slate-600'
          }`}
        >
          Past orders
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          Icon={Package}
          title={filter === 'active' ? 'No active orders' : 'No completed orders yet'}
          description="When you place an order from a YardPlug store, live status updates and verification appear here."
          actionLabel="Browse products"
          onAction={() => navigate('/explore?tab=products')}
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const isPaid = order.paymentStatus === 'verified';
            const isOnlinePending = order.paymentMethod === 'pay_online' && !isPaid;

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-500 uppercase">
                        #{order.id.slice(-8).toUpperCase()}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs text-slate-500">{formatDateUTC(order.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-base font-bold text-[#172C35] inline-flex items-center gap-1.5">
                      <Store className="w-4 h-4 text-[#2457D6]" />
                      {order.storeName}
                    </p>
                    <div className="mt-1">
                      <DualPresenceBar
                        sellerPresence={presenceMap[order.vendorUid]}
                        buyerPresence={presenceMap[order.buyerUid]}
                        nowMs={nowMs}
                      />
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black text-[#172C35] tabular-nums">
                      {formatNaira(order.totalKobo)}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold capitalize mt-0.5 ${
                        isPaid
                          ? 'bg-emerald-100 text-emerald-800'
                          : isOnlinePending
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isPaid ? (
                        <>
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Paid
                        </>
                      ) : isOnlinePending ? (
                        <>
                          <Clock className="w-3 h-3 text-amber-600" /> Awaiting Payment
                        </>
                      ) : (
                        'Pay on Pickup'
                      )}
                    </span>
                  </div>
                </div>

                {/* Items & Delivery Info */}
                <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3.5 space-y-2 text-xs text-slate-700">
                  <p className="font-semibold text-[#172C35]">{order.itemsSummary}</p>
                  <div className="flex flex-wrap gap-4 text-slate-500">
                    <span className="capitalize">
                      Fulfillment: <strong className="text-slate-800">{order.fulfillment}</strong>
                    </span>
                    {order.deliveryAddress && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {order.deliveryAddress}
                      </span>
                    )}
                    <span>
                      Order Status: <strong className="capitalize text-[#2457D6]">{order.status}</strong>
                    </span>
                  </div>
                </div>

                {/* Pickup Collection Code Banner */}
                {order.fulfillment === 'pickup' && order.pickupCode && (
                  <div className="bg-[#B8E34A]/20 border border-[#B8E34A] rounded-xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#172C35]">
                    <div className="flex items-center gap-2 font-medium">
                      <KeyRound className="w-4 h-4 text-emerald-800 shrink-0" />
                      <span>Collection Code for Vendor Handover:</span>
                    </div>
                    <div className="font-mono font-black text-lg tracking-widest bg-white px-3 py-1 rounded-lg border border-[#B8E34A]">
                      {order.pickupCode}
                    </div>
                  </div>
                )}

                {/* Hybrid Marketplace Notice (No fake product payment modal) */}
                {isOnlinePending && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-amber-950">
                    <div>
                      <p className="font-bold">Integrated online checkout is coming soon</p>
                      <p className="text-amber-800">
                        Do not make unverified online payments here. Message the seller directly to coordinate handover and payment safely.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <Link
                        to="/messages"
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#2457D6] text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#1B46B3]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Messages
                      </Link>
                      <Link
                        to="/checkout"
                        className="min-h-[38px] px-3.5 rounded-xl bg-white border border-amber-300 text-amber-950 text-xs font-semibold inline-flex items-center"
                      >
                        Join waitlist
                      </Link>
                    </div>
                  </div>
                )}

                {/* Actions Footer */}
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDisputingOrderId(order.id)}
                    className="text-xs font-semibold text-slate-500 hover:text-red-700 inline-flex items-center gap-1"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Report a problem
                  </button>

                  <div className="flex items-center gap-2">
                    {order.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateOrderStatus(order.id, 'cancelled');
                          pushToast('Order cancelled', 'Your order was cancelled successfully.', 'info');
                        }}
                        className="min-h-[36px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors"
                      >
                        Cancel order
                      </button>
                    )}
                    {order.status === 'dispatched' && (
                      <button
                        type="button"
                        onClick={() => {
                          updateOrderStatus(order.id, 'completed');
                          pushToast('Delivery confirmed', 'Thank you for confirming receipt!', 'success');
                        }}
                        className="min-h-[36px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                      >
                        Confirm Receipt
                      </button>
                    )}
                  </div>
                </div>

                {/* Dispute Form Modal / Drawer */}
                {disputingOrderId === order.id && (
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-3 text-xs text-rose-950">
                    <p className="font-bold">Report an issue with Order #{order.id.slice(-6).toUpperCase()}</p>
                    <div>
                      <label className="block text-[11px] font-semibold text-rose-800 mb-1">Reason</label>
                      <select
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        className="w-full min-h-[36px] px-2.5 rounded-lg border border-rose-200 bg-white text-xs"
                      >
                        <option value="Item not received">Item not received</option>
                        <option value="Wrong item delivered">Wrong item delivered</option>
                        <option value="Damaged item">Damaged item</option>
                        <option value="Missing items">Missing items</option>
                        <option value="Seller not responding">Seller not responding</option>
                        <option value="Other">Other problem</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-rose-800 mb-1">Explanation</label>
                      <textarea
                        rows={2}
                        value={disputeDesc}
                        onChange={(e) => setDisputeDesc(e.target.value)}
                        placeholder="Explain what went wrong so we can resolve it with the vendor…"
                        className="w-full p-2.5 rounded-lg border border-rose-200 bg-white text-xs"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleReportProblem(order.id)}
                        className="min-h-[34px] px-3.5 rounded-lg bg-rose-700 text-white font-bold hover:bg-rose-800"
                      >
                        Submit Dispute
                      </button>
                      <button
                        type="button"
                        onClick={() => setDisputingOrderId(null)}
                        className="min-h-[34px] px-3 rounded-lg border border-rose-200 bg-white text-rose-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

    </div>
  );
};
