import React, { useState } from 'react';
import {
  BookOpen,
  Camera,
  Headphones,
  Lamp,
  Scissors,
  Shirt,
  ShoppingBasket,
  Sparkles,
  Utensils,
  Wrench,
} from 'lucide-react';
import { Product, Service } from '../types/marketplace';

interface ListingVisualProps {
  src?: string;
  alt: string;
  variant?: Product['visualVariant'] | Service['visualVariant'];
  className?: string;
}

const VARIANT_STYLES: Record<
  string,
  { bg: string; iconColor: string; accent: string; label: string; Icon: React.FC<{ className?: string }> }
> = {
  apparel: { bg: 'bg-[#E9EFFA]', iconColor: 'text-[#2457D6]', accent: 'bg-[#2457D6]/12', label: 'Fashion', Icon: Shirt },
  leather: { bg: 'bg-[#EFECE8]', iconColor: 'text-[#5A4231]', accent: 'bg-[#5A4231]/10', label: 'Accessories', Icon: ShoppingBasket },
  food: { bg: 'bg-[#F3F0E8]', iconColor: 'text-[#8C521D]', accent: 'bg-[#B8E34A]/35', label: 'Kitchen', Icon: Utensils },
  audio: { bg: 'bg-[#E8EEF5]', iconColor: 'text-[#172C35]', accent: 'bg-[#2457D6]/15', label: 'Electronics', Icon: Headphones },
  groceries: { bg: 'bg-[#EEF5E4]', iconColor: 'text-[#395D15]', accent: 'bg-[#B8E34A]/45', label: 'Groceries', Icon: ShoppingBasket },
  books: { bg: 'bg-[#EBF0F7]', iconColor: 'text-[#2457D6]', accent: 'bg-[#172C35]/10', label: 'Study Kit', Icon: BookOpen },
  home: { bg: 'bg-[#EDF1F4]', iconColor: 'text-[#172C35]', accent: 'bg-[#B8E34A]/35', label: 'Home Goods', Icon: Lamp },
  beauty: { bg: 'bg-[#F0EEF5]', iconColor: 'text-[#3B425E]', accent: 'bg-[#B8E34A]/30', label: 'Skincare', Icon: Sparkles },
  braids: { bg: 'bg-[#EFECE9]', iconColor: 'text-[#172C35]', accent: 'bg-[#B8E34A]/35', label: 'Hair Studio', Icon: Scissors },
  barber: { bg: 'bg-[#E9EEF1]', iconColor: 'text-[#172C35]', accent: 'bg-[#2457D6]/14', label: 'Grooming', Icon: Scissors },
  makeup: { bg: 'bg-[#F2ECEF]', iconColor: 'text-[#4F3545]', accent: 'bg-[#B8E34A]/30', label: 'Glam Studio', Icon: Sparkles },
  photo: { bg: 'bg-[#E8EDF2]', iconColor: 'text-[#172C35]', accent: 'bg-[#2457D6]/15', label: 'Photography', Icon: Camera },
  laundry: { bg: 'bg-[#E8F1FA]', iconColor: 'text-[#2457D6]', accent: 'bg-[#FFFFFF]/80', label: 'Laundry Care', Icon: Shirt },
  repair: { bg: 'bg-[#E8ECEF]', iconColor: 'text-[#172C35]', accent: 'bg-[#2457D6]/15', label: 'Tech Repair', Icon: Wrench },
  tailor: { bg: 'bg-[#EFECE8]', iconColor: 'text-[#36312C]', accent: 'bg-[#B8E34A]/35', label: 'Tailoring', Icon: Scissors },
  lashes: { bg: 'bg-[#F2EEF2]', iconColor: 'text-[#3D2E3D]', accent: 'bg-[#B8E34A]/35', label: 'Lash Studio', Icon: Sparkles },
};

export const ListingVisual: React.FC<ListingVisualProps> = ({
  src,
  alt,
  variant = 'apparel',
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover ${className}`}
        loading="lazy"
      />
    );
  }

  const style = VARIANT_STYLES[variant] ?? VARIANT_STYLES.apparel;
  const Icon = style.Icon;

  return (
    <div
      className={`relative w-full h-full flex flex-col items-center justify-center overflow-hidden ${style.bg} ${className}`}
      role="img"
      aria-label={alt}
    >
      <div className={`w-20 h-20 rounded-3xl ${style.accent} flex items-center justify-center`}>
        <Icon className={`w-9 h-9 ${style.iconColor}`} />
      </div>
      <span className="mt-3 text-[11px] font-medium tracking-wide text-[#475569]">
        {style.label}
      </span>
      <div className="pointer-events-none absolute -bottom-8 -right-8 w-24 h-24 rounded-full bg-white/40" />
      <div className="pointer-events-none absolute -top-6 -left-6 w-16 h-16 rounded-full bg-white/30" />
    </div>
  );
};
