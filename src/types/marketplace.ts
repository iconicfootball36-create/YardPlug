export type VendorApplicationStatus =
  | 'draft'
  | 'pending'
  | 'under_review'
  | 'more_info_required'
  | 'approved'
  | 'rejected'
  | 'suspended';
export type VendorStatus = 'none' | VendorApplicationStatus;
export type VendorType = 'individual' | 'registered_business';
export type ListingStatus = 'active' | 'draft' | 'paused' | 'removed';
export type OrderStatus = 'pending' | 'accepted' | 'preparing' | 'ready' | 'dispatched' | 'completed' | 'cancelled' | 'rejected';
export type BookingStatus = 'requested' | 'confirmed' | 'rescheduled' | 'completed' | 'cancelled' | 'rejected';
export type PaymentMethod = 'flutterwave_pending' | 'pay_on_pickup' | 'pay_online';
export type PaymentStatus = 'unpaid' | 'pending_verification' | 'verified';
export type FulfillmentType = 'delivery' | 'pickup';
export type CategorySlug =
  | 'all'
  | 'fashion'
  | 'food'
  | 'electronics'
  | 'beauty'
  | 'accessories'
  | 'groceries'
  | 'education'
  | 'home-essentials';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  location?: string;
  avatarUrl?: string;
  vendorStatus: VendorStatus;
  storeId?: string;
  favoriteIds?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface VendorEvidenceFile {
  name: string;
  path: string;
  contentType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface VendorInternalNote {
  id: string;
  authorUid: string;
  authorEmail?: string;
  text: string;
  createdAt: string;
}

export interface VendorApplication {
  id: string;
  applicantUid: string;
  userId?: string;
  fullName?: string;
  businessName: string;
  vendorType?: VendorType;
  description: string;
  category: string;
  contactPhone: string;
  phoneNumber?: string;
  contactEmail: string;
  email?: string;
  location: string;
  address?: string;
  offerings?: string;
  cacNumber?: string;
  evidenceFiles?: VendorEvidenceFile[];
  logoUrl?: string;
  kycNote?: string;
  status: VendorApplicationStatus;
  reviewNote?: string;
  rejectionReason?: string;
  infoRequestNote?: string;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Store {
  id: string;
  ownerUid: string;
  name: string;
  tagline?: string;
  description?: string;
  category: string;
  location: string;
  address?: string;
  businessHours?: string;
  contactPhone?: string;
  contactEmail?: string;
  socialHandle?: string;
  logoUrl?: string;
  bannerUrl?: string;
  verified: boolean;
  verifiedPaidAt?: string;
  rating: number;
  reviewCount: number;
  followersCount?: number;
  status: 'active' | 'suspended';
  accentTone?: 'blue' | 'lime' | 'charcoal' | 'slate';
  whatsappPhone?: string;
  enableWhatsAppContact?: boolean;
  listingAllowance?: number;
  activePackageId?: string;
  activePackageName?: string;
  activePackagePurchaseId?: string;
  packageExpiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: CategorySlug;
  type: 'product' | 'service' | 'both';
  sortOrder: number;
}

export interface Product {
  id: string;
  storeId: string;
  ownerUid: string;
  vendorName: string;
  title: string;
  description: string;
  category: CategorySlug;
  priceKobo: number;
  compareAtPriceKobo?: number;
  stock: number;
  location: string;
  imageUrl?: string;
  gallery?: string[];
  rating: number;
  reviewCount: number;
  status: ListingStatus;
  isSponsored?: boolean;
  promotedUntil?: string;
  activePromotionId?: string;
  visualVariant?: 'apparel' | 'leather' | 'food' | 'audio' | 'groceries' | 'books' | 'home' | 'beauty';
  createdAt: string;
  updatedAt: string;
}

export interface Service {
  id: string;
  storeId: string;
  ownerUid: string;
  providerName: string;
  title: string;
  description: string;
  category: CategorySlug;
  startingPriceKobo: number;
  durationMinutes: number;
  location: string;
  imageUrl?: string;
  availableSlots: string[];
  rating: number;
  reviewCount: number;
  status: ListingStatus;
  isSponsored?: boolean;
  visualVariant?: 'braids' | 'barber' | 'makeup' | 'photo' | 'laundry' | 'repair' | 'tailor' | 'lashes';
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  storeId: string;
  vendorUid: string;
  storeName: string;
  title: string;
  priceKobo: number;
  quantity: number;
  stock: number;
  imageUrl?: string;
  visualVariant?: Product['visualVariant'];
  location: string;
}

export interface Order {
  id: string;
  buyerUid: string;
  vendorUid: string;
  storeId: string;
  storeName: string;
  fulfillment: FulfillmentType;
  deliveryAddress?: string;
  customerName: string;
  customerPhone: string;
  subtotalKobo: number;
  deliveryFeeKobo: number;
  totalKobo: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  itemsCount: number;
  itemsSummary: string;
  pickupCode?: string;
  deliveryInformation?: string;
  source?: 'online_checkout' | 'direct_sale';
  buyerNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  buyerUid: string;
  vendorUid: string;
  storeId: string;
  serviceId: string;
  serviceTitle: string;
  providerName: string;
  customerName: string;
  customerPhone: string;
  appointmentSlot: string;
  note?: string;
  priceKobo: number;
  paymentStatus: PaymentStatus;
  status: BookingStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Review {
  id: string;
  targetId: string;
  targetType: 'product' | 'service' | 'store';
  authorUid: string;
  authorName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export type NotificationCategory = 'orders' | 'bookings' | 'messages' | 'updates' | 'promotions';

export interface AppNotification {
  id: string;
  userId: string;
  type?: string;
  category?: NotificationCategory;
  title: string;
  body: string;
  actionUrl?: string;
  sourceEventId?: string;
  read: boolean;
  createdAt: string;
  expiresAt?: string;
}

export interface NotificationChannels {
  inApp: boolean;
  push: boolean;
  email: boolean;
}

export interface NotificationCategoryPrefs {
  orders: boolean;
  bookings: boolean;
  messages: boolean;
  updates: boolean;
  promotions: boolean;
}

export interface QuietHoursPrefs {
  enabled: boolean;
  startHour: number; // 0-23 (WAT)
  endHour: number;   // 0-23 (WAT)
}

export interface NotificationPreferences {
  userId: string;
  channels: NotificationChannels;
  categories: NotificationCategoryPrefs;
  quietHours: QuietHoursPrefs;
  marketingEnabled: boolean;
  abandonedCartEnabled: boolean;
  updatedAt: string;
}

export interface DeviceToken {
  id: string;
  userId: string;
  token: string;
  platform: string;
  browser: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastUsedAt?: string;
}

export interface UserInterests {
  userId: string;
  favouriteProductCategories: string[];
  favouriteServiceCategories: string[];
  favouriteStores: string[];
  wishlistProductIds: string[];
  locationPreferences: string[];
  updatedAt: string;
}

export type NotificationJobStatus = 'pending' | 'processing' | 'sent' | 'cancelled' | 'failed';

export interface NotificationJob {
  id: string;
  userId: string;
  type: string;
  referenceId: string;
  scheduledAt: string;
  status: NotificationJobStatus;
  attempts: number;
  lastError?: string;
  createdAt: string;
  processedAt?: string;
}

export type CampaignAudience = 'all_buyers' | 'all_sellers' | 'all_users' | 'category' | 'location';
export type CampaignStatus = 'draft' | 'scheduled' | 'sending' | 'sent' | 'cancelled' | 'failed';

export interface NotificationCampaign {
  id: string;
  title: string;
  message: string;
  audience: CampaignAudience;
  targetValue?: string;
  actionUrl?: string;
  status: CampaignStatus;
  scheduledAt?: string;
  sentAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface NotificationDeliveryLog {
  id: string;
  notificationId: string;
  userId: string;
  channel: 'in_app' | 'push' | 'email';
  status: 'queued' | 'sent' | 'skipped' | 'failed';
  providerResponse?: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  buyerUid: string;
  buyerName: string;
  vendorUid: string;
  storeId: string;
  storeName: string;
  listingTitle?: string;
  listingUrl?: string;
  lastMessageText?: string;
  lastSenderUid?: string;
  buyerUnreadCount: number;
  vendorUnreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  replyToId?: string;
  replyToSenderName?: string;
  replyToText?: string;
  editedAt?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface UserPresence {
  uid: string;
  isOnline: boolean;
  lastActiveAt: string;
}

export type PromotionStatus = 'pending' | 'approved' | 'rejected' | 'active' | 'ended';
export type PromotionPlanId = 'promo_3d' | 'promo_7d' | 'promo_14d' | 'promo_30d';
export type PromotionPaymentMethod = 'flutterwave';
export type PromotionPaymentStatus = 'pending_verification' | 'paid' | 'verified' | 'failed';

export interface Promotion {
  id: string;
  storeId: string;
  vendorUid: string;
  storeName: string;
  productId?: string;
  listingType?: 'product' | 'service';
  listingTitle: string;
  planId?: PromotionPlanId;
  budgetKobo: number;
  durationDays: number;
  paymentMethod?: PromotionPaymentMethod;
  paymentStatus?: PromotionPaymentStatus;
  paymentReference?: string;
  flwTransactionId?: string;
  payerName?: string;
  proofImageUrl?: string;
  status: PromotionStatus;
  startsAt?: string;
  expiresAt?: string;
  endedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectionReason?: string;
  impressionsCount?: number;
  productViewsCount?: number;
  salesCount?: number;
  salesRevenueKobo?: number;
  renewalCount?: number;
  lastRenewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type VerificationPaymentMethod = 'flutterwave' | 'flutterwave_pending';
export type VerificationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface VerificationRequest {
  id: string;
  storeId: string;
  vendorUid: string;
  storeName: string;
  amountKobo: number;
  paymentMethod: VerificationPaymentMethod;
  paymentReference: string;
  payerName?: string;
  fullName?: string;
  idType?: 'student_id' | 'national_id' | 'voters_card' | 'drivers_license' | 'passport';
  idNumber?: string;
  idDocumentUrl?: string;
  selfieUrl?: string;
  businessProofUrl?: string;
  cacNumber?: string;
  proofImageUrl?: string;
  status: VerificationRequestStatus;
  rejectionReason?: string;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListingPackage {
  id: string;
  name: string;
  description: string;
  priceKobo: number;
  listingLimit: number;
  durationDays: number;
  isAvailable: boolean;
  isPopular?: boolean;
  sortOrder: number;
}

export interface ListingPackagePurchase {
  id: string;
  storeId: string;
  vendorUid: string;
  storeName: string;
  packageId: string;
  packageName: string;
  listingLimit: number;
  durationDays: number;
  amountKobo: number;
  paymentMethod: 'flutterwave';
  paymentStatus: 'verified';
  paymentReference: string;
  flwTransactionId?: string;
  payerName?: string;
  activatedAt?: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CheckoutWaitlistEntry {
  id: string;
  userId?: string;
  email: string;
  phone?: string;
  notifyPreferences: 'email' | 'in_app' | 'both';
  source: 'checkout_page' | 'product_page' | 'cart_page';
  createdAt: string;
}

export interface CartSnapshot {
  userId: string;
  storeId?: string;
  itemsCount: number;
  subtotalKobo: number;
  status: 'active' | 'completed' | 'cleared';
  updatedAt: string;
}

export interface Report {
  id: string;
  reporterUid: string;
  targetId: string;
  targetType: 'product' | 'service' | 'store' | 'order' | 'booking';
  reason: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: string;
}

export type DisputeStatus = 'open' | 'under_review' | 'resolved' | 'closed';
export type RefundStatus = 'requested' | 'under_review' | 'approved' | 'processing' | 'successful' | 'failed' | 'rejected';

export interface Dispute {
  id: string;
  orderId: string;
  buyerUid: string;
  vendorUid: string;
  reason: string;
  description: string;
  evidenceUrl?: string;
  sellerResponse?: string;
  status: DisputeStatus;
  adminNotes?: string;
  resolution?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface Refund {
  id: string;
  orderId: string;
  paymentId?: string;
  buyerUid: string;
  vendorUid: string;
  amountKobo: number;
  reason: string;
  status: RefundStatus;
  providerRefundReference?: string;
  rejectionReason?: string;
  requestedAt: string;
  processedAt?: string;
  reviewedBy?: string;
}

export interface AdminAuditLog {
  id: string;
  adminUid: string;
  action: string;
  targetPath: string;
  note?: string;
  createdAt: string;
}

export type SupportThreadStatus = 'open' | 'resolved';
export type SupportSenderRole = 'user' | 'admin';

export interface SupportThread {
  id: string;
  userUid: string;
  userName: string;
  userEmail?: string;
  vendorStatus?: VendorStatus;
  storeName?: string;
  subject?: string;
  status: SupportThreadStatus;
  lastMessageText?: string;
  lastSenderUid?: string;
  lastSenderRole?: SupportSenderRole;
  userUnreadCount: number;
  adminUnreadCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: SupportSenderRole;
  text: string;
  replyToId?: string;
  replyToSenderName?: string;
  replyToText?: string;
  editedAt?: string;
  updatedAt?: string;
  createdAt: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}
