import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, Package } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { BookingStatus } from '../../types/marketplace';
import { formatDateUTC, formatNaira } from '../../utils/format';

export const BookingsPage: React.FC = () => {
  const { bookings, profile, updateBookingStatus } = useMarketplace();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | BookingStatus>('all');

  const buyerBookings = profile ? bookings.filter((b) => b.buyerUid === profile.uid) : bookings;
  const filtered =
    filter === 'all' ? buyerBookings : buyerBookings.filter((b) => b.status === filter);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">Bookings</h1>
          <p className="text-sm text-slate-600 mt-1">
            Track requested, confirmed, completed, and cancelled appointments.
          </p>
        </div>
        <Link
          to="/orders"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#2457D6] hover:underline self-start sm:self-auto"
        >
          <Package className="w-4 h-4" />
          View product orders
        </Link>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(['all', 'requested', 'confirmed', 'completed', 'cancelled'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`min-h-[38px] px-4 rounded-xl border text-xs sm:text-sm font-semibold capitalize whitespace-nowrap shrink-0 transition-colors ${
              filter === status
                ? 'bg-[#172C35] text-white border-[#172C35]'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          Icon={CalendarClock}
          title="No service bookings found"
          description="Book a hairstylist, barber, tailor, laundry pickup, or repair technician directly from YardPlug."
          actionLabel="Explore services"
          onAction={() => navigate('/explore?tab=services')}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((booking) => (
            <article
              key={booking.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {booking.providerName} · Requested {formatDateUTC(booking.createdAt)}
                  </p>
                  <h2 className="mt-1 text-base font-bold text-[#172C35]">
                    {booking.serviceTitle}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-base font-extrabold text-[#172C35] tabular-nums">
                    {formatNaira(booking.priceKobo)}
                  </p>
                  <p className="text-xs font-semibold capitalize text-[#2457D6]">
                    {booking.status}
                  </p>
                </div>
              </div>
              <p className="text-sm text-slate-700 font-medium">
                Slot: {booking.appointmentSlot}
              </p>
              {booking.note && <p className="text-xs text-slate-600">Note: {booking.note}</p>}

              {['requested', 'confirmed'].includes(booking.status) && (
                <div className="pt-2 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => updateBookingStatus(booking.id, 'cancelled')}
                    className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors"
                  >
                    Cancel booking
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
