import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MessageSquare, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { EmptyState } from '../../components/EmptyState';
import { ListingVisual } from '../../components/ListingVisual';
import { FulfillmentType } from '../../types/marketplace';
import { DELIVERY_FEE_KOBO, formatNaira } from '../../utils/format';
import {
  buildCanonicalListingUrl,
  buildWhatsAppUrl,
  getCartInquiryMessage,
} from '../../utils/whatsapp';

export const CartPage: React.FC = () => {
  const {
    cart,
    stores,
    cartStoreName,
    cartSubtotalKobo,
    updateCartQty,
    removeFromCart,
    clearCart,
  } = useMarketplace();
  const navigate = useNavigate();
  const [fulfillment, setFulfillment] = useState<FulfillmentType>('delivery');

  if (cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-8">
        <h1 className="text-2xl font-extrabold text-[#172C35] mb-6">Your cart</h1>
        <EmptyState
          Icon={ShoppingBag}
          title="Your cart is empty"
          description="Add products from any approved YardPlug store to get started."
          actionLabel="Shop products"
          onAction={() => navigate('/explore?tab=products')}
        />
      </div>
    );
  }

  const deliveryFee = fulfillment === 'delivery' ? DELIVERY_FEE_KOBO : 0;
  const total = cartSubtotalKobo + deliveryFee;
  const cartStore = cart[0] ? stores.find((s) => s.id === cart[0].storeId) : undefined;
  const sellerWhatsappUrl =
    cartStore?.enableWhatsAppContact && cartStore?.whatsappPhone
      ? buildWhatsAppUrl(
          cartStore.whatsappPhone,
          getCartInquiryMessage(
            cartStoreName || cart[0].storeName,
            cart.map((item) => ({
              title: item.title,
              quantity: item.quantity,
              url: buildCanonicalListingUrl(`/products/${item.productId}`),
            })),
            formatNaira(total),
            fulfillment,
            cart[0] ? buildCanonicalListingUrl(`/stores/${cart[0].storeId}`) : undefined
          )
        )
      : '';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">Your cart</h1>
          <p className="text-sm text-slate-600 mt-1">
            Single-vendor checkout from <strong className="text-[#172C35]">{cartStoreName}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={clearCart}
          className="text-xs font-semibold text-slate-500 hover:text-red-700"
        >
          Clear cart
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {cart.map((item) => (
            <div key={item.productId} className="p-4 flex gap-4">
              <Link
                to={`/products/${item.productId}`}
                className="w-24 h-20 rounded-xl overflow-hidden bg-slate-100 shrink-0"
              >
                <ListingVisual
                  src={item.imageUrl}
                  alt={item.title}
                  variant={item.visualVariant}
                />
              </Link>
              <div className="flex-1 min-w-0">
                <Link
                  to={`/products/${item.productId}`}
                  className="text-sm font-bold text-[#172C35] line-clamp-2 hover:text-[#2457D6]"
                >
                  {item.title}
                </Link>
                <p className="mt-0.5 text-xs text-slate-500">{item.location}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 border border-slate-200 rounded-lg px-1.5 py-0.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-100"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs font-bold tabular-nums min-w-[20px] text-center">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-100"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <p className="text-sm font-bold text-[#172C35] tabular-nums">
                      {formatNaira(item.priceKobo * item.quantity)}
                    </p>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.productId)}
                      aria-label="Remove item"
                      className="p-1.5 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-bold text-[#172C35]">Order summary</h2>

          <div>
            <p className="text-xs font-medium text-slate-600 mb-2">Fulfillment method</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFulfillment('delivery')}
                className={`min-h-[42px] rounded-xl border text-sm font-semibold transition-colors ${
                  fulfillment === 'delivery'
                    ? 'bg-[#2457D6] text-white border-[#2457D6]'
                    : 'bg-white text-[#172C35] border-slate-200'
                }`}
              >
                Delivery
              </button>
              <button
                type="button"
                onClick={() => setFulfillment('pickup')}
                className={`min-h-[42px] rounded-xl border text-sm font-semibold transition-colors ${
                  fulfillment === 'pickup'
                    ? 'bg-[#2457D6] text-white border-[#2457D6]'
                    : 'bg-white text-[#172C35] border-slate-200'
                }`}
              >
                Store pickup
              </button>
            </div>
          </div>

          <div className="space-y-2.5 text-sm border-t border-slate-100 pt-4">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="font-semibold text-[#172C35] tabular-nums">
                {formatNaira(cartSubtotalKobo)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">
                {fulfillment === 'delivery' ? 'Local delivery' : 'Pickup fee'}
              </span>
              <span className="font-semibold text-[#172C35] tabular-nums">
                {deliveryFee === 0 ? 'Free' : formatNaira(deliveryFee)}
              </span>
            </div>
            <div className="flex justify-between pt-3 border-t border-slate-100 text-base">
              <span className="font-bold text-[#172C35]">Total</span>
              <span className="font-extrabold text-[#2457D6] tabular-nums">
                {formatNaira(total)}
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {sellerWhatsappUrl && (
              <a
                href={sellerWhatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-xs"
              >
                <MessageSquare className="w-4 h-4" />
                Order on WhatsApp
              </a>
            )}
            <button
              type="button"
              onClick={() => navigate(`/checkout?fulfillment=${fulfillment}`)}
              className="w-full min-h-[48px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors"
            >
              Contact Seller to Order
            </button>
            <p className="text-[11px] text-slate-500 leading-relaxed text-center">
              Coordinate pickup, delivery, and payment directly with the seller.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};
