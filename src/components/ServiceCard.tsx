import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, MapPin, Star } from 'lucide-react';
import { useMarketplace } from '../app/MarketplaceContext';
import { Service } from '../types/marketplace';
import { categoryLabel, formatNaira } from '../utils/format';
import { getListingRatingStats } from '../utils/ratings';
import { ListingVisual } from './ListingVisual';
import { VerifiedBlueTick } from './VerificationBadge';

interface ServiceCardProps {
  service: Service;
  isFavorite: boolean;
  isVerifiedVendor?: boolean;
  onToggleFavorite: (id: string) => void;
}

export const ServiceCard: React.FC<ServiceCardProps> = ({
  service,
  isFavorite,
  isVerifiedVendor = false,
  onToggleFavorite,
}) => {
  const { reviews } = useMarketplace();
  const ratingStats = getListingRatingStats(service.id, service.rating, service.reviewCount, reviews);

  return (
    <article className="group flex flex-col bg-white rounded-2xl border border-slate-200/80 overflow-hidden transition-transform duration-200 hover:-translate-y-0.5">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        <Link to={`/services/${service.id}`} className="block w-full h-full">
          <ListingVisual
            src={service.imageUrl}
            alt={service.title}
            variant={service.visualVariant}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </Link>
        {service.isSponsored && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#172C35]/85 backdrop-blur-sm text-white text-[10px] font-bold uppercase tracking-wide">
            Sponsored
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onToggleFavorite(service.id);
          }}
          aria-label={isFavorite ? 'Remove from favourites' : 'Save to favourites'}
          className="absolute top-2.5 right-2.5 w-9 h-9 rounded-full bg-white/95 border border-slate-200/70 flex items-center justify-center text-[#172C35] hover:bg-white transition-colors"
        >
          <Heart
            className={`w-4 h-4 ${isFavorite ? 'fill-[#2457D6] text-[#2457D6]' : 'text-[#172C35]'}`}
          />
        </button>
      </div>

      <div className="flex flex-col flex-1 p-3.5 sm:p-4">
        <p className="text-[11px] font-medium text-slate-500 flex items-center gap-1 min-w-0">
          <span className="truncate">
            {categoryLabel(service.category)} · {service.providerName}
          </span>
          {isVerifiedVendor && <VerifiedBlueTick size="xs" />}
        </p>
        <Link
          to={`/services/${service.id}`}
          className="mt-1 text-sm sm:text-[15px] font-semibold text-[#172C35] leading-snug line-clamp-2 hover:text-[#2457D6] transition-colors"
        >
          {service.title}
        </Link>
        <div className="mt-auto pt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500">From</p>
            <p className="text-[15px] sm:text-base font-bold text-[#172C35] tabular-nums">
              {formatNaira(service.startingPriceKobo)}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="inline-flex items-center gap-1 text-xs font-semibold text-[#172C35] tabular-nums">
              <Star
                className={`w-3.5 h-3.5 ${
                  ratingStats.reviewCount > 0 ? 'fill-[#B8E34A] text-[#172C35]' : 'text-slate-300'
                }`}
              />
              {ratingStats.reviewCount > 0 ? ratingStats.rating.toFixed(1) : 'New'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 inline-flex items-center justify-end gap-1 max-w-[120px] truncate">
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate">{service.location}</span>
            </p>
          </div>
        </div>
      </div>
    </article>
  );
};
