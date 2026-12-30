/**
 * WhatsApp integration utility for YardPlug.
 * Provides validation, standard E.164-style number formatting (specifically for Nigerian and international numbers),
 * and prefilled inquiry message generators with direct product/service/store links.
 */

export function cleanWhatsAppNumber(phone: string): string {
  if (!phone) return '';
  // Remove spaces, hyphens, brackets, plus signs
  let digits = phone.replace(/[^0-9]/g, '');

  // Nigerian standard local prefix 080..., 090..., 070..., 081..., 091... -> convert 0 to 234
  if (digits.startsWith('0') && digits.length === 11) {
    digits = '234' + digits.slice(1);
  }
  // Handle accidental +234 0803... format -> remove extra 0 after 234
  if (digits.startsWith('2340') && digits.length === 14) {
    digits = '234' + digits.slice(4);
  }

  return digits;
}

export function isValidWhatsAppNumber(phone: string): boolean {
  const cleaned = cleanWhatsAppNumber(phone);
  // International format: 10 to 15 digits
  return /^[1-9]\d{9,14}$/.test(cleaned);
}

export function buildWhatsAppUrl(phone: string, text?: string): string {
  const cleaned = cleanWhatsAppNumber(phone);
  if (!cleaned) return '';
  const baseUrl = `https://wa.me/${cleaned}`;
  if (!text) return baseUrl;
  return `${baseUrl}?text=${encodeURIComponent(text.trim())}`;
}

export function buildCanonicalListingUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (typeof window === 'undefined' || !window.location?.origin) return cleanPath;
  return `${window.location.origin}${cleanPath}`;
}

export function getProductInquiryMessage(
  productTitle: string,
  storeName: string,
  quantity?: number,
  priceFormatted?: string,
  productUrl?: string
): string {
  const qtyText = quantity && quantity > 1 ? `${quantity}× ` : '';
  const priceText = priceFormatted ? ` (${priceFormatted})` : '';
  const linkLine = productUrl ? `\nProduct link: ${productUrl}` : '';
  return `Hello ${storeName}, I would like to buy ${qtyText}"${productTitle}"${priceText} from your store on YardPlug. Is it available?${linkLine}`;
}

export function getCartInquiryMessage(
  storeName: string,
  items: Array<{ title: string; quantity: number; url?: string }>,
  totalFormatted: string,
  fulfillment?: string,
  storeUrl?: string
): string {
  const lines = items
    .map((item) => `- ${item.quantity}× ${item.title}${item.url ? ` (${item.url})` : ''}`)
    .join('\n');
  const methodLine = fulfillment ? `\nFulfillment: ${fulfillment === 'pickup' ? 'Store pickup' : 'Local delivery'}` : '';
  const storeLine = storeUrl ? `\nStore link: ${storeUrl}` : '';
  return `Hello ${storeName}, I would like to buy these items from your store on YardPlug:\n${lines}${methodLine}\nTotal: ${totalFormatted}${storeLine}\nPlease confirm availability and how to proceed.`;
}

export function getServiceInquiryMessage(
  serviceTitle: string,
  providerName: string,
  serviceUrl?: string
): string {
  const linkLine = serviceUrl ? `\nService link: ${serviceUrl}` : '';
  return `Hello, I found your service "${serviceTitle}" by ${providerName} on YardPlug and would like to make an inquiry or book an appointment.${linkLine}`;
}

export function getStoreInquiryMessage(storeName: string, storeUrl?: string): string {
  const linkLine = storeUrl ? `\nStore link: ${storeUrl}` : '';
  return `Hello, I found your store "${storeName}" on YardPlug and would like to make an inquiry about your offerings.${linkLine}`;
}
