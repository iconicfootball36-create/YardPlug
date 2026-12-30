import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Briefcase,
  Home,
  MapPin,
  MessageSquare,
  ShoppingBag,
  Sparkles,
  UploadCloud,
  UserCheck,
} from 'lucide-react';

interface WhySellShowcaseProps {
  onStartSelling: () => void;
  onBack?: () => void;
  ctaLabel?: string;
  secondaryNote?: string;
}

const SELLER_BENEFITS = [
  {
    icon: Banknote,
    title: 'Zero Rent · 5 Free Listings',
    description:
      'Start selling with 5 active product listings free. Expand to 10, 20, or 35 slots anytime from ₦500.',
  },
  {
    icon: Home,
    title: 'Sell from Hostel or Home',
    description:
      'No physical shop needed — run your store straight from your hostel room, apartment, or workshop.',
  },
  {
    icon: MapPin,
    title: 'Oye-Ekiti & FUOYE Buyers',
    description:
      'Reach local shoppers across Oye-Ekiti, FUOYE Main Gate, Phase II, and Ikole for easy delivery or pickup.',
  },
  {
    icon: UploadCloud,
    title: 'Instant Mobile Upload',
    description:
      'Snap product photos, set Naira prices, adjust stock, or pause items anytime straight from your phone.',
  },
  {
    icon: MessageSquare,
    title: 'In-App & WhatsApp Orders',
    description:
      'Receive checkout orders inside YardPlug or connect your WhatsApp number so buyers message you directly.',
  },
  {
    icon: ShoppingBag,
    title: 'Products & Bookable Services',
    description:
      'Sell fashion, food, gadgets, groceries, or hair and beauty — plus accept service bookings in one store.',
  },
  {
    icon: Sparkles,
    title: 'Blue Tick & Featured Boosts',
    description:
      'Promote items to Featured Products from ₦500 or unlock the Blue Tick badge to earn buyer confidence.',
  },
  {
    icon: Briefcase,
    title: 'Build Your Brand Name',
    description:
      'Grow a dedicated storefront with store followers, verified buyer ratings, and repeat local customers.',
  },
  {
    icon: UserCheck,
    title: 'Run Solo in One Hub',
    description:
      'Track incoming orders, customer reviews, bookings, and ad impressions yourself without hiring staff.',
  },
] as const;

export const WhySellShowcase: React.FC<WhySellShowcaseProps> = ({
  onStartSelling,
  onBack,
  ctaLabel = 'Start Selling',
  secondaryNote = 'Free manual verification · 5 active product listings included free',
}) => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-12 space-y-6">
      {/* Header */}
      <div className="flex items-start gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 bg-white text-[#172C35] hover:bg-slate-50 inline-flex items-center justify-center shrink-0 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <div className="flex-1 text-center sm:text-left">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35] tracking-tight">
            Why Sell on <span className="text-[#2457D6]">YardPlug</span>?
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1.5 max-w-2xl">
            Open your store around Oye-Ekiti and FUOYE — reach local buyers directly with zero shop rent.
          </p>
        </div>
      </div>

      {/* Benefits Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        {SELLER_BENEFITS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 hover:border-[#2457D6]/35 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#2457D6] flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-[15px] font-bold text-[#172C35] leading-snug">
                  {item.title}
                </h2>
                <p className="text-xs sm:text-[13px] text-slate-600 mt-1 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Conversion Banner */}
      <div className="rounded-2xl bg-[#172C35] text-white p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-base sm:text-lg font-extrabold">
            Ready to launch your YardPlug storefront?
          </p>
          <p className="text-xs sm:text-sm text-slate-300">{secondaryNote}</p>
        </div>
        <button
          type="button"
          onClick={onStartSelling}
          className="min-h-[48px] px-6 rounded-xl bg-[#B8E34A] text-[#172C35] text-sm font-extrabold hover:brightness-95 active:scale-[0.99] transition inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <ShoppingBag className="w-4 h-4" />
          {ctaLabel}
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
