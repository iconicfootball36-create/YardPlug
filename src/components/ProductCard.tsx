import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MapPin, ShoppingBag } from 'lucide-react';
import { useMarketplace } from '../app/MarketplaceContext';
import { isProductActivelyPromoted } from '../constants/promotionPlans';
import { Product } from '../types/marketplace';
import { categoryLabel, formatNaira } from '../utils/format';
import { ListingVisual } from './ListingVisual';
import { VerifiedBlueTick } from './VerificationBadge';

interface ProductCardProps {
  product: Product;
  isFavorite: boolean;
  isVerifiedVendor?: boolean;
  onToggleFavorite: (id: string) => void;
  onQuickAdd?: (product: Product) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isFavorite,
  isVerifiedVendor = false,
  onToggleFavorite,
  onQuickAdd,
}) => {
  const { trackPromotionImpression } = useMarketplace();
  const isPromoted = isProductActivelyPromoted(product);

  useEffect(() => {
    if (isPromoted && product.activePromotionId) {
      trackPromotionImpression(product.activePromotionId, product.ownerUid);
    }
  }, [isPromoted, product.activePromotionId, product.ownerUid, trackPromotionImpression]);

  return (
    <article
      className={`group flex flex-col bg-white rounded-2xl border overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 ${
        isPromoted ? 'border-[#2457D6]/35 shadow-xs' : 'border-slate-200/80'
      }`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
        <Link to={`/products/${product.id}`} className="block w-full h-full">
          <ListingVisual
            src={product.imageUrl}
            alt={product.title}
            variant={product.visualVariant}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </Link>
        {isPromoted && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-[#172C35]/90 backdrop-blur-sm text-[#B8E34A] text-[10px] font-bold uppercase tracking-wide">
            Promoted
          </span>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onToggleFavorite(product.id);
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
            {categoryLabel(product.category)} · {product.vendorName}
          </span>
          {isVerifiedVendor && <VerifiedBlueTick size="xs" />}
        </p>
        <Link
          to={`/products/${product.id}`}
          className="mt-1 text-sm sm:text-[15px] font-semibold text-[#172C35] leading-snug line-clamp-2 hover:text-[#2457D6] transition-colors"
        >
          {product.title}
        </Link>
        <div className="mt-auto pt-3 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[15px] sm:text-base font-bold text-[#172C35] tabular-nums">
              {formatNaira(product.priceKobo)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 inline-flex items-center gap-1 truncate max-w-full">
              <MapPin className="w-3 h-3 shrink-0" />
              <span className="truncate">{product.location}</span>
            </p>
          </div>
          {onQuickAdd && (
            <button
              type="button"
              onClick={() => onQuickAdd(product)}
              disabled={product.stock <= 0}
              aria-label={`Add ${product.title} to cart`}
              className="w-10 h-10 shrink-0 rounded-xl bg-[#F5F7FA] border border-slate-200 text-[#172C35] flex items-center justify-center hover:bg-[#2457D6] hover:border-[#2457D6] hover:text-white transition-colors disabled:opacity-40"
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
