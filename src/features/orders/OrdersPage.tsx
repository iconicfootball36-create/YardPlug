import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, Package, Store } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { formatDateUTC, formatNaira } from '../../utils/format';

export const OrdersPage: React.FC = () => {
  const { orders, profile, updateOrderStatus } = useMarketplace();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'active' | 'history'>('active');

  const buyerOrders = profile ? orders.filter((o) => o.buyerUid === profile.uid) : orders;
  const filtered = buyerOrders.filter((o) => {
    const terminal = ['completed', 'cancelled', 'rejected'].includes(o.status);
    return filter === 'active' ? !terminal : terminal;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">Orders</h1>
          <p className="text-sm text-slate-600 mt-1">
            Track current product orders and past purchases.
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
          Current orders
        </button>
        <button
          type="button"
          onClick={() => setFilter('history')}
          className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold transition-colors ${
            filter === 'history' ? 'bg-white text-[#172C35] shadow-sm' : 'text-slate-600'
          }`}
        >
          History
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          Icon={Package}
          title={filter === 'active' ? 'No active orders' : 'No completed orders yet'}
          description="When you place an order from a YardPlug store, live status updates appear here."
          actionLabel="Browse products"
          onAction={() => navigate('/explore?tab=products')}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((order) => (
            <article
              key={order.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Order {order.id.slice(-8)} · {formatDateUTC(order.createdAt)}
                  </p>
                  <p className="mt-1 text-base font-bold text-[#172C35] inline-flex items-center gap-1.5">
                    <Store className="w-4 h-4 text-[#2457D6]" />
                    {order.storeName}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-base font-extrabold text-[#172C35] tabular-nums">
                    {formatNaira(order.totalKobo)}
                  </p>
                  <p className="text-xs font-semibold capitalize text-[#2457D6]">
                    {order.status} · Payment: {order.paymentStatus.replace('_', ' ')}
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-700">{order.itemsSummary}</p>
              <p className="text-xs text-slate-500">
                Fulfillment: <span className="capitalize">{order.fulfillment}</span>
                {order.deliveryAddress ? ` · ${order.deliveryAddress}` : ''}
              </p>

              {order.status === 'pending' && (
                <div className="pt-2 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'cancelled')}
                    className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors"
                  >
                    Cancel order
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
