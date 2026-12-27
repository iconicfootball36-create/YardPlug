/**
 * WhatsApp integration utility for YardPlug.
 * Provides validation, standard E.164-style number formatting (specifically for Nigerian and international numbers),
 * and prefilled inquiry message generators.
 */

export function cleanWhatsAppNumber(phone: string): string {
  if (!phone) return '';
  // Remove spaces, hyphens, brackets, plus signs
  let digits = phone.replace(/[^0-9]/g, '');

  // Nigerian standard local prefix 080..., 090..., 070..., 081..., 091... -> convert 0 to 234
  if (digits.startsWith('0') && digits.length === 11) {
    digits = '234' + digits.slice(1);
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

export function getProductInquiryMessage(productTitle: string, storeName: string): string {
  return `Hello, I found your product "${productTitle}" from ${storeName} on YardPlug and would like to make an inquiry.`;
}

export function getServiceInquiryMessage(serviceTitle: string, providerName: string): string {
  return `Hello, I found your service "${serviceTitle}" by ${providerName} on YardPlug and would like to make an inquiry or book an appointment.`;
}

export function getStoreInquiryMessage(storeName: string): string {
  return `Hello, I found your store "${storeName}" on YardPlug and would like to make an inquiry about your offerings.`;
}
