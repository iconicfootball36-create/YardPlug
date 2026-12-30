import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  FREE_LISTING_ALLOWANCE,
  getEffectiveListingAllowance,
  resolveAvailableListingPackages,
} from '../constants/listingPackages';
import {
  MIN_PROMOTION_BUDGET_KOBO,
  MIN_PROMOTION_DAYS,
  getPromotionPlanById,
  isProductActivelyPromoted,
} from '../constants/promotionPlans';
import { INITIAL_CATEGORIES } from '../data/catalogSeed';
import {
  OperationType,
  auth,
  db,
  firebaseConfigured,
  googleProvider,
  handleFirestoreError,
} from '../lib/firebase';
import {
  PushCapability,
  checkPushCapability,
  detectDevicePlatform,
  isQuietHoursActive,
  requestPushPermissionAndGetToken,
  showDeviceNotification,
  subscribeForegroundMessages,
  syncExistingPushRegistration,
} from '../services/messaging';
import {
  createDefaultNotificationPreferences,
  createDefaultUserInterests,
} from '../services/notifications';
import {
  AdminAuditLog,
  AppNotification,
  Booking,
  BookingStatus,
  CampaignAudience,
  CartItem,
  Category,
  CheckoutWaitlistEntry,
  Conversation,
  DeviceToken,
  FulfillmentType,
  ListingPackage,
  ListingPackagePurchase,
  NotificationCampaign,
  NotificationCategory,
  NotificationDeliveryLog,
  NotificationJob,
  NotificationPreferences,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Product,
  Promotion,
  PromotionPaymentMethod,
  PromotionPaymentStatus,
  PromotionPlanId,
  PromotionStatus,
  Report,
  Review,
  Service,
  Store,
  SupportSenderRole,
  SupportThread,
  SupportThreadStatus,
  ToastMessage,
  UserInterests,
  UserPresence,
  UserProfile,
  VendorApplication,
  VendorApplicationStatus,
  VendorEvidenceFile,
  VendorType,
  VerificationPaymentMethod,
  VerificationRequest,
  VerificationRequestStatus,
} from '../types/marketplace';
import { BLUE_TICK_FEE_KOBO, createSafeId, formatNaira } from '../utils/format';
import { toIsoString } from '../utils/time';
import { cleanWhatsAppNumber, isValidWhatsAppNumber } from '../utils/whatsapp';

const CART_KEY = 'yardplug_cart_v1';
const LOC_KEY = 'yardplug_location_v1';
const FAV_KEY = 'yardplug_favorites_v1';
const PREF_KEY = 'yardplug_notif_prefs_v1';
const INTEREST_KEY = 'yardplug_interests_v1';
const DISMISSED_NOTIF_KEY = 'yardplug_dismissed_notifs_v1';
const READ_NOTIF_KEY = 'yardplug_read_notifs_v1';

const LEGACY_DEMO_IDS = new Set([
  'prod_cobalt_hoodie',
  'prod_leather_crossbody',
  'prod_jollof_box',
  'prod_wireless_earbuds',
  'prod_pantry_bundle',
  'prod_study_pack',
  'prod_shea_skincare',
  'prod_rechargeable_lamp',
  'srv_knotless_braids',
  'srv_taper_fade',
  'srv_laptop_repair',
  'srv_laundry_pickup',
  'srv_tailoring_fit',
  'srv_event_makeup',
  'store_ekiti_threads',
  'store_tunde_kitchen',
  'store_ada_leather',
  'store_velvet_braids',
  'store_crown_cuts',
  'store_bytefix_hub',
]);

function readIdList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeIdList(key: string, ids: Set<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // ignore storage quota or privacy mode errors
  }
}

function isLocalNotificationId(id: string): boolean {
  return id === 'notif_welcome' || id.startsWith('notif_welcome') || id.startsWith('notif_demo_');
}

function makePerUserTokenId(uid: string, token: string): string {
  const uidPart = uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'user';
  const tokenPart = token.slice(-40).replace(/[^a-zA-Z0-9_-]/g, '_');
  return `tok_${uidPart}_${tokenPart}`.slice(0, 128);
}

async function makeDeterministicNotifId(userId: string, sourceEventId: string): Promise<string> {
  const seed = `${userId}:${sourceEventId}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = new TextEncoder().encode(seed);
      const hashBuf = await crypto.subtle.digest('SHA-256', buf);
      const hex = Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `notif_${hex.slice(0, 28)}`;
    }
  } catch {
    // fallback below
  }
  return createSafeId('notif');
}

function buildWelcomeNotification(readIds: Set<string>): AppNotification {
  return {
    id: 'notif_welcome',
    userId: 'guest',
    type: 'welcome',
    category: 'updates',
    title: 'Welcome to YardPlug',
    body: 'Browse verified products and local services across Oye-Ekiti and FUOYE.',
    actionUrl: '/explore',
    read: readIds.has('notif_welcome'),
    createdAt: new Date().toISOString(),
  };
}

function getFriendlyAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please try again or reset your password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Sign in instead.';
    case 'auth/weak-password':
      return 'Please choose a password with at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    case 'auth/unauthorized-domain':
      return 'Add this domain to Firebase Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in Firebase Authentication.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in window was closed before finishing.';
    default:
      return fallback;
  }
}

interface PendingCartConflict {
  product: Product;
  quantity: number;
  currentStoreName: string;
}

interface MarketplaceContextValue {
  // Auth & mode
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isDemoMode: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  enableDemoMode: (role: 'buyer' | 'vendor' | 'admin') => void;
  updateUserProfile: (patch: { displayName: string; phone?: string; location?: string }) => Promise<void>;

  // Location & notifications
  location: string;
  setLocation: (loc: string) => void;
  notifications: AppNotification[];
  notificationsLoading: boolean;
  notificationsError: string | null;
  hasMoreNotifications: boolean;
  loadMoreNotifications: () => void;
  unreadCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearAllNotifications: () => Promise<void>;
  sendTestNotification: () => Promise<void>;
  notificationPrefs: NotificationPreferences;
  updateNotificationPreferences: (patch: Partial<NotificationPreferences>) => Promise<void>;
  resetNotificationPreferences: () => Promise<void>;
  pushCapability: PushCapability | null;
  refreshPushCapability: () => Promise<void>;
  deviceTokens: DeviceToken[];
  enablePushOnThisDevice: () => Promise<{ ok: boolean; message: string }>;
  disableDeviceToken: (tokenId: string) => Promise<void>;
  removeDeviceToken: (tokenId: string) => Promise<void>;
  userInterests: UserInterests;
  toggleFollowStore: (storeId: string) => Promise<void>;
  toggleFavouriteCategory: (type: 'product' | 'service', slug: string) => Promise<void>;
  toggleLocationInterest: (loc: string) => Promise<void>;

  // Messaging
  conversations: Conversation[];
  conversationsLoading: boolean;
  unreadMessagesCount: number;
  myPresence: UserPresence | null;
  reportPresence: (isOnline: boolean, force?: boolean) => Promise<void>;
  startOrOpenConversation: (input: {
    storeId: string;
    vendorUid: string;
    storeName: string;
    listingTitle?: string;
    listingUrl?: string;
  }) => Promise<string>;
  sendMessage: (
    conversationId: string,
    text: string,
    options?: {
      messageId?: string;
      replyTo?: {
        id: string;
        senderName: string;
        text: string;
      };
    }
  ) => Promise<boolean>;
  editMessage: (
    conversationId: string,
    messageId: string,
    newText: string,
    isLatestMessage?: boolean
  ) => Promise<boolean>;
  deleteMessage: (
    conversationId: string,
    messageId: string,
    fallbackLatest?: { text: string; senderUid: string } | null,
    wasLatestMessage?: boolean
  ) => Promise<boolean>;
  markConversationRead: (conversationId: string) => Promise<void>;

  // Support Chat (User <-> Admin)
  mySupportThread: SupportThread | null;
  supportThreads: SupportThread[];
  supportThreadsLoading: boolean;
  adminSupportUnreadCount: number;
  userSupportUnreadCount: number;
  sendSupportMessage: (
    text: string,
    options?: {
      threadId?: string;
      messageId?: string;
      subject?: string;
      replyTo?: {
        id: string;
        senderName: string;
        text: string;
      };
    }
  ) => Promise<boolean>;
  editSupportMessage: (
    threadId: string,
    messageId: string,
    newText: string,
    isLatestMessage?: boolean
  ) => Promise<boolean>;
  deleteSupportMessage: (
    threadId: string,
    messageId: string,
    fallbackLatest?: { text: string; senderUid: string; senderRole: SupportSenderRole } | null,
    wasLatestMessage?: boolean
  ) => Promise<boolean>;
  markSupportThreadRead: (threadId: string, readerRole: SupportSenderRole) => Promise<void>;
  updateSupportThreadStatus: (threadId: string, status: SupportThreadStatus) => Promise<void>;

  // YardPlug Promote
  promotions: Promotion[];
  submitPromotion: (input: {
    productId: string;
    listingTitle: string;
    planId?: PromotionPlanId;
    budgetKobo: number;
    durationDays: number;
    paymentMethod: PromotionPaymentMethod;
    paymentStatus: PromotionPaymentStatus;
    paymentReference: string;
    flwTransactionId?: string;
    payerName?: string;
    proofImageUrl?: string;
  }) => Promise<boolean>;
  renewPromotion: (
    promoId: string,
    input: {
      planId: PromotionPlanId;
      paymentMethod: PromotionPaymentMethod;
      paymentStatus: PromotionPaymentStatus;
      paymentReference: string;
      flwTransactionId?: string;
      payerName?: string;
      proofImageUrl?: string;
    }
  ) => Promise<boolean>;
  deletePromotion: (promoId: string) => Promise<boolean>;
  updatePromotionStatus: (promoId: string, status: PromotionStatus, rejectionReason?: string) => Promise<void>;
  trackPromotionImpression: (promotionId: string, ownerUid?: string) => void;
  trackPromotionProductView: (promotionId: string, ownerUid?: string) => void;
  logPromotionDirectSale: (promoId: string, quantity: number, revenueKobo: number) => Promise<boolean>;

  // Hybrid Marketplace: Listing Packages & Checkout Waitlist
  listingPackages: ListingPackage[];
  listingPackagePurchases: ListingPackagePurchase[];
  saveListingPackage: (pkg: ListingPackage) => Promise<boolean>;
  deleteListingPackage: (pkgId: string) => Promise<boolean>;
  activateListingPackagePurchase: (input: {
    packageId: string;
    paymentReference: string;
    flwTransactionId?: string;
    payerName?: string;
  }) => Promise<boolean>;
  checkoutWaitlist: CheckoutWaitlistEntry[];
  subscribeToCheckoutWaitlist: (
    email: string,
    phone?: string,
    notifyPreferences?: 'both' | 'in_app' | 'email',
    source?: CheckoutWaitlistEntry['source']
  ) => Promise<{ ok: boolean; message: string }>;
  toggleListingSponsored: (type: 'product' | 'service', id: string, isSponsored: boolean) => Promise<void>;

  // Admin Campaigns & Delivery
  campaigns: NotificationCampaign[];
  deliveryLogs: NotificationDeliveryLog[];
  notificationJobs: NotificationJob[];
  createNotificationCampaign: (input: {
    title: string;
    message: string;
    audience: CampaignAudience;
    targetValue?: string;
    actionUrl?: string;
    scheduledAt?: string;
  }) => Promise<void>;
  cancelNotificationCampaign: (campaignId: string) => Promise<void>;
  previewNotificationCampaign: (campaignId: string) => void;

  // Catalog
  categories: Category[];
  stores: Store[];
  products: Product[];
  services: Service[];
  reviews: Review[];
  storesLoaded: boolean;
  productsLoaded: boolean;
  servicesLoaded: boolean;
  catalogLoaded: boolean;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  addReview: (targetId: string, targetType: 'product' | 'service' | 'store', rating: number, comment: string) => Promise<void>;

  // Cart (single-vendor MVP)
  cart: CartItem[];
  cartCount: number;
  cartStoreId: string | null;
  cartStoreName: string | null;
  cartSubtotalKobo: number;
  addToCart: (product: Product, quantity?: number) => void;
  updateCartQty: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  pendingCartConflict: PendingCartConflict | null;
  confirmReplaceCart: () => void;
  cancelReplaceCart: () => void;

  // Orders & Bookings
  orders: Order[];
  bookings: Booking[];
  placeOrder: (payload: Omit<Order, 'id' | 'buyerUid' | 'createdAt' | 'updatedAt' | 'status' | 'paymentStatus'>) => Promise<Order>;
  recordDirectSale: (input: {
    productId: string;
    quantity: number;
    amountNaira: number;
    buyerName?: string;
    buyerPhone?: string;
    markSoldOut?: boolean;
  }) => Promise<boolean>;
  verifyPaymentSimulation: (orderId: string, reference: string, expectedAmountKobo: number) => Promise<boolean>;
  updateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<boolean>;
  createBooking: (payload: Omit<Booking, 'id' | 'buyerUid' | 'createdAt' | 'updatedAt' | 'status' | 'paymentStatus'>) => Promise<Booking>;
  updateBookingStatus: (bookingId: string, status: BookingStatus) => Promise<void>;

  // Vendor onboarding & management
  vendorApplications: VendorApplication[];
  myApplication: VendorApplication | null;
  myStore: Store | null;
  submitVendorApplication: (input: {
    applicationId?: string;
    fullName: string;
    businessName: string;
    vendorType: VendorType;
    description: string;
    category: string;
    contactPhone: string;
    contactEmail: string;
    location: string;
    address?: string;
    offerings?: string;
    cacNumber?: string;
    evidenceFiles?: VendorEvidenceFile[];
    kycNote?: string;
    asDraft?: boolean;
  }) => Promise<VendorApplication | null>;
  addVendorProduct: (input: Omit<Product, 'id' | 'storeId' | 'ownerUid' | 'vendorName' | 'rating' | 'reviewCount' | 'createdAt' | 'updatedAt'>) => Promise<boolean>;
  updateVendorProduct: (productId: string, patch: Partial<Product>) => Promise<boolean>;
  removeVendorProduct: (productId: string) => Promise<boolean>;
  addVendorService: (input: Omit<Service, 'id' | 'storeId' | 'ownerUid' | 'providerName' | 'rating' | 'reviewCount' | 'createdAt' | 'updatedAt'>) => Promise<boolean>;
  updateVendorService: (serviceId: string, patch: Partial<Service>) => Promise<boolean>;
  removeVendorService: (serviceId: string) => Promise<boolean>;
  updateStoreSettings: (patch: Partial<Store>) => Promise<boolean>;
  verificationRequests: VerificationRequest[];
  submitBlueTickPayment: (input: {
    paymentMethod: VerificationPaymentMethod;
    paymentReference: string;
    payerName?: string;
    fullName?: string;
    idType?: VerificationRequest['idType'];
    idNumber?: string;
    idDocumentUrl?: string;
    selfieUrl?: string;
    businessProofUrl?: string;
    cacNumber?: string;
    proofImageUrl?: string;
  }) => Promise<boolean>;
  reviewBlueTickPayment: (
    requestId: string,
    decision: 'approved' | 'rejected',
    rejectionReason?: string,
    adminNote?: string
  ) => Promise<void>;

  // Admin
  reports: Report[];
  auditLogs: AdminAuditLog[];
  startReviewVendorApplication: (appId: string) => Promise<void>;
  requestMoreInfoVendorApplication: (appId: string, note: string) => Promise<void>;
  approveVendorApplication: (appId: string, note?: string) => Promise<void>;
  rejectVendorApplication: (appId: string, reason?: string) => Promise<void>;
  suspendVendor: (appId: string, reason: string) => Promise<void>;
  restoreVendor: (appId: string, note?: string) => Promise<void>;
  addVendorInternalNote: (appId: string, text: string) => Promise<void>;
  moderateListing: (type: 'product' | 'service', id: string, status: 'active' | 'paused' | 'removed') => Promise<void>;
  submitReport: (targetId: string, targetType: Report['targetType'], reason: string) => Promise<void>;
  resolveReport: (reportId: string, status: Report['status']) => Promise<void>;

  // Toasts
  toasts: ToastMessage[];
  pushToast: (title: string, description?: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

export const MarketplaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [isAdminFlag, setIsAdminFlag] = useState(false);

  const [location, setLocationState] = useState<string>(() => {
    try {
      return localStorage.getItem(LOC_KEY) || 'Oye-Ekiti';
    } catch {
      return 'Oye-Ekiti';
    }
  });

  const [categories] = useState<Category[]>(INITIAL_CATEGORIES);
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [storesLoaded, setStoresLoaded] = useState(!firebaseConfigured);
  const [productsLoaded, setProductsLoaded] = useState(!firebaseConfigured);
  const [servicesLoaded, setServicesLoaded] = useState(!firebaseConfigured);

  const publicStoresRef = useRef<Store[]>([]);
  const ownedStoresRef = useRef<Store[]>([]);
  const publicProductsRef = useRef<Product[]>([]);
  const ownedProductsRef = useRef<Product[]>([]);
  const publicServicesRef = useRef<Service[]>([]);
  const ownedServicesRef = useRef<Service[]>([]);

  const syncStoresFromRefs = useCallback(() => {
    const map = new Map<string, Store>();
    publicStoresRef.current.forEach((s) => map.set(s.id, s));
    ownedStoresRef.current.forEach((s) => map.set(s.id, s));
    setStores(Array.from(map.values()));
  }, []);

  const syncProductsFromRefs = useCallback(() => {
    const map = new Map<string, Product>();
    publicProductsRef.current.forEach((p) => map.set(p.id, p));
    ownedProductsRef.current.forEach((p) => map.set(p.id, p));
    setProducts(Array.from(map.values()));
  }, []);

  const syncServicesFromRefs = useCallback(() => {
    const map = new Map<string, Service>();
    publicServicesRef.current.forEach((s) => map.set(s.id, s));
    ownedServicesRef.current.forEach((s) => map.set(s.id, s));
    setServices(Array.from(map.values()));
  }, []);

  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAV_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === 'string' && !LEGACY_DEMO_IDS.has(id))
        : [];
    } catch {
      return [];
    }
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter(
            (item): item is CartItem =>
              Boolean(item) &&
              typeof item.productId === 'string' &&
              !LEGACY_DEMO_IDS.has(item.productId) &&
              !LEGACY_DEMO_IDS.has(item.storeId)
          )
        : [];
    } catch {
      return [];
    }
  });
  const [pendingCartConflict, setPendingCartConflict] = useState<PendingCartConflict | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [vendorApplications, setVendorApplications] = useState<VendorApplication[]>([]);
  const dismissedNotifIdsRef = useRef<Set<string>>(new Set(readIdList(DISMISSED_NOTIF_KEY)));
  const readNotifIdsRef = useRef<Set<string>>(new Set(readIdList(READ_NOTIF_KEY)));
  const firestoreNotifIdsRef = useRef<Set<string>>(new Set());
  const deletingNotifIdsRef = useRef<Set<string>>(new Set());

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [notificationsLimit, setNotificationsLimit] = useState(25);
  const [hasMoreNotifications, setHasMoreNotifications] = useState(false);

  const [notificationPrefs, setNotificationPrefs] = useState<NotificationPreferences>(() => {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      return raw ? (JSON.parse(raw) as NotificationPreferences) : createDefaultNotificationPreferences('guest');
    } catch {
      return createDefaultNotificationPreferences('guest');
    }
  });
  const notifPrefsRef = useRef<NotificationPreferences>(notificationPrefs);
  useEffect(() => {
    notifPrefsRef.current = notificationPrefs;
  }, [notificationPrefs]);
  const notifiedLiveIdsRef = useRef<Set<string>>(new Set());
  const notifiedUidRef = useRef<string | null>(null);
  const notifiedLimitRef = useRef<number>(25);
  const hasInitialNotifSnapRef = useRef<boolean>(false);
  const lastSyncedTokenKeyRef = useRef<string>('');
  const pushToastRef = useRef<
    (title: string, description?: string, tone?: ToastMessage['tone']) => void
  >(() => {});
  const [pushCapability, setPushCapability] = useState<PushCapability | null>(null);
  const [deviceTokens, setDeviceTokens] = useState<DeviceToken[]>([]);
  const [userInterests, setUserInterests] = useState<UserInterests>(() => {
    try {
      const raw = localStorage.getItem(INTEREST_KEY);
      return raw ? (JSON.parse(raw) as UserInterests) : createDefaultUserInterests('guest');
    } catch {
      return createDefaultUserInterests('guest');
    }
  });
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [myPresence, setMyPresence] = useState<UserPresence | null>(null);
  const lastPresenceWriteRef = useRef<{ isOnline: boolean; ts: number }>({ isOnline: false, ts: 0 });
  const conversationsRef = useRef<Conversation[]>([]);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);
  const [supportThreads, setSupportThreads] = useState<SupportThread[]>([]);
  const [mySupportThread, setMySupportThread] = useState<SupportThread | null>(null);
  const [supportThreadsLoading, setSupportThreadsLoading] = useState(false);
  const supportThreadsRef = useRef<SupportThread[]>([]);
  useEffect(() => {
    supportThreadsRef.current = supportThreads;
  }, [supportThreads]);
  const mySupportThreadRef = useRef<SupportThread | null>(null);
  useEffect(() => {
    mySupportThreadRef.current = mySupportThread;
  }, [mySupportThread]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [verificationRequests, setVerificationRequests] = useState<VerificationRequest[]>([]);
  const [listingPackages, setListingPackages] = useState<ListingPackage[]>([]);
  const [listingPackagePurchases, setListingPackagePurchases] = useState<ListingPackagePurchase[]>([]);
  const [checkoutWaitlist, setCheckoutWaitlist] = useState<CheckoutWaitlistEntry[]>([]);
  const [campaigns, setCampaigns] = useState<NotificationCampaign[]>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<NotificationDeliveryLog[]>([]);
  const [notificationJobs, setNotificationJobs] = useState<NotificationJob[]>([]);

  const [reports, setReports] = useState<Report[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (title: string, description?: string, tone: ToastMessage['tone'] = 'info') => {
      const id = createSafeId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );
  useEffect(() => {
    pushToastRef.current = pushToast;
  }, [pushToast]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist cart, location, and favorites locally
  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(favorites));
    } catch {
      // ignore
    }
  }, [favorites]);

  useEffect(() => {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(notificationPrefs));
    } catch {
      // ignore
    }
  }, [notificationPrefs]);

  useEffect(() => {
    try {
      localStorage.setItem(INTEREST_KEY, JSON.stringify(userInterests));
    } catch {
      // ignore
    }
  }, [userInterests]);

  const refreshPushCapability = useCallback(async () => {
    const cap = await checkPushCapability();
    setPushCapability(cap);
  }, []);

  useEffect(() => {
    void refreshPushCapability();
  }, [refreshPushCapability]);

  // Listen for foreground FCM messages (only if supported)
  useEffect(() => {
    let cleanup: (() => void) | null = null;
    void subscribeForegroundMessages((payload) => {
      const title = payload.notification?.title || payload.data?.title || 'YardPlug update';
      const body = payload.notification?.body || payload.data?.body || '';
      const actionUrl = payload.data?.actionUrl;
      const notifId = payload.data?.notificationId;
      const sourceEventId = payload.data?.sourceEventId;
      const dedupeKey = notifId || sourceEventId;
      if (dedupeKey) {
        if (notifiedLiveIdsRef.current.has(dedupeKey)) return;
        notifiedLiveIdsRef.current.add(dedupeKey);
      }

      const prefs = notifPrefsRef.current;
      const isVisibleAndFocused =
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus());

      if (!isVisibleAndFocused && prefs.channels.push) {
        void showDeviceNotification({
          title,
          body,
          actionUrl,
          tag: dedupeKey || 'yardplug-alert',
        });
      } else if (isVisibleAndFocused && prefs.channels.inApp) {
        pushToast(title, body, 'info');
      }
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      if (cleanup) cleanup();
    };
  }, [pushToast]);

  // Sync active cart snapshot for abandoned cart reminders when authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser || isDemoMode || !firebaseConfigured) return;
    const subtotal = cart.reduce((acc, i) => acc + i.priceKobo * i.quantity, 0);
    const count = cart.reduce((acc, i) => acc + i.quantity, 0);
    const payload: Record<string, unknown> = {
      userId: firebaseUser.uid,
      itemsCount: count,
      subtotalKobo: subtotal,
      status: count > 0 ? 'active' : 'cleared',
      updatedAt: serverTimestamp(),
    };
    if (cart[0]?.storeId) payload.storeId = cart[0].storeId;
    void setDoc(doc(db, 'carts', firebaseUser.uid), payload).catch(() => {});
  }, [authReady, cart, firebaseUser, isDemoMode]);

  const setLocation = useCallback((loc: string) => {
    setLocationState(loc);
    try {
      localStorage.setItem(LOC_KEY, loc);
    } catch {
      // ignore
    }
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    if (!firebaseConfigured) {
      setNotifications(
        dismissedNotifIdsRef.current.has('notif_welcome')
          ? []
          : [buildWelcomeNotification(readNotifIdsRef.current)]
      );
      setNotificationsLoading(false);
      setAuthReady(true);
      return;
    }
    let lastAuthUid: string | null = null;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        lastAuthUid = null;
        setIsAdminFlag(false);
        if (!isDemoMode) {
          setProfile(null);
          conversationsRef.current = [];
          setConversations([]);
          setConversationsLoading(false);
          supportThreadsRef.current = [];
          setSupportThreads([]);
          mySupportThreadRef.current = null;
          setMySupportThread(null);
          setSupportThreadsLoading(false);
          setOrders([]);
          setBookings([]);
          setPromotions([]);
          setVerificationRequests([]);
          setDeviceTokens([]);
          setNotificationsLimit(25);
          notifiedUidRef.current = null;
          notifiedLimitRef.current = 25;
          hasInitialNotifSnapRef.current = false;
          lastSyncedTokenKeyRef.current = '';
          firestoreNotifIdsRef.current.clear();
          notifiedLiveIdsRef.current.clear();
          setNotifications(
            dismissedNotifIdsRef.current.has('notif_welcome')
              ? []
              : [buildWelcomeNotification(readNotifIdsRef.current)]
          );
          setNotificationsLoading(false);
        }
        setAuthReady(true);
        return;
      }

      setIsDemoMode(false);
      if (lastAuthUid !== user.uid) {
        lastAuthUid = user.uid;
        setNotificationsLoading(true);
        setNotifications((prev) => prev.filter((n) => !isLocalNotificationId(n.id)));
      }
      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        const nowIso = new Date().toISOString();
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          const loadedProfile: UserProfile = {
            uid: user.uid,
            displayName: String(data.displayName || user.displayName || 'YardPlug User'),
            email: String(data.email || user.email || ''),
            phone: data.phone ? String(data.phone) : user.phoneNumber || undefined,
            location: data.location ? String(data.location) : 'Oye-Ekiti',
            avatarUrl: data.avatarUrl ? String(data.avatarUrl) : user.photoURL || undefined,
            vendorStatus: (data.vendorStatus as UserProfile['vendorStatus']) || 'none',
            storeId: data.storeId ? String(data.storeId) : undefined,
            favoriteIds: Array.isArray(data.favoriteIds) ? (data.favoriteIds as string[]) : [],
            createdAt: data.createdAt ? String(data.createdAt) : nowIso,
            updatedAt: data.updatedAt ? String(data.updatedAt) : nowIso,
          };
          setProfile(loadedProfile);
          if (loadedProfile.favoriteIds?.length) {
            setFavorites(loadedProfile.favoriteIds);
          }
        } else {
          const defaultPhone = user.phoneNumber || '';
          const defaultDisplayName =
            user.displayName || user.email?.split('@')[0] || defaultPhone || 'YardPlug Buyer';
          const newProfile: Record<string, unknown> = {
            uid: user.uid,
            displayName: defaultDisplayName,
            email: user.email || '',
            location: 'Oye-Ekiti',
            vendorStatus: 'none' as const,
            favoriteIds: [],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (defaultPhone) {
            newProfile.phone = defaultPhone.slice(0, 32);
          }
          await setDoc(userRef, newProfile);
          setProfile({
            uid: user.uid,
            displayName: defaultDisplayName,
            email: user.email || '',
            phone: defaultPhone || undefined,
            location: 'Oye-Ekiti',
            vendorStatus: 'none',
            favoriteIds: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          });
        }

        // Check admin marker cleanly
        const bootstrappedAdmin =
          user.emailVerified && user.email === 'iconicfootball36@gmail.com';
        if (bootstrappedAdmin) {
          setIsAdminFlag(true);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', user.uid));
            setIsAdminFlag(adminSnap.exists());
          } catch {
            setIsAdminFlag(false);
          }
        }
      } catch (err) {
        console.warn('Could not sync user profile from Firestore:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [isDemoMode]);

  // Load scoped user/vendor/admin records & real-time listeners when authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    setNotificationsLoading(true);
    setNotificationsError(null);

    const loadStaticScoped = async () => {
      try {
        const [prefSnap, interestSnap] = await Promise.all([
          getDoc(doc(db, 'notificationPreferences', uid)),
          getDoc(doc(db, 'userInterests', uid)),
        ]);

        if (prefSnap.exists()) {
          const data = prefSnap.data() as Record<string, unknown>;
          const defaults = createDefaultNotificationPreferences(uid);
          setNotificationPrefs({
            ...defaults,
            ...(data as Partial<NotificationPreferences>),
            userId: uid,
            updatedAt: toIsoString(data.updatedAt),
          });
        }
        if (interestSnap.exists()) {
          const data = interestSnap.data() as Record<string, unknown>;
          const defaults = createDefaultUserInterests(uid);
          setUserInterests({
            ...defaults,
            ...(data as Partial<UserInterests>),
            userId: uid,
            updatedAt: toIsoString(data.updatedAt),
          });
        }
      } catch (error) {
        console.warn('Scoped Firestore read skipped or denied:', error);
      }
    };
    void loadStaticScoped();

    // Real-time Orders listeners (buyer side + vendor side merged)
    let buyerOrders: Order[] = [];
    let vendorOrders: Order[] = [];
    const mergeOrders = () => {
      const map = new Map<string, Order>();
      [...buyerOrders, ...vendorOrders].forEach((o) => map.set(o.id, o));
      const merged = Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setOrders(merged);
    };

    const mapOrder = (d: { id: string; data: () => Record<string, unknown> }): Order => {
      const data = d.data();
      return {
        id: d.id,
        buyerUid: String(data.buyerUid || ''),
        vendorUid: String(data.vendorUid || ''),
        storeId: String(data.storeId || ''),
        storeName: String(data.storeName || 'Store'),
        fulfillment: (data.fulfillment as FulfillmentType) || 'delivery',
        deliveryAddress: data.deliveryAddress ? String(data.deliveryAddress) : undefined,
        customerName: String(data.customerName || ''),
        customerPhone: String(data.customerPhone || ''),
        subtotalKobo: Number(data.subtotalKobo || 0),
        deliveryFeeKobo: Number(data.deliveryFeeKobo || 0),
        totalKobo: Number(data.totalKobo || 0),
        paymentMethod: (data.paymentMethod as PaymentMethod) || 'flutterwave_pending',
        paymentStatus: (data.paymentStatus as PaymentStatus) || 'unpaid',
        status: (data.status as OrderStatus) || 'pending',
        itemsCount: Number(data.itemsCount || 1),
        itemsSummary: String(data.itemsSummary || ''),
        pickupCode: data.pickupCode ? String(data.pickupCode) : undefined,
        deliveryInformation: data.deliveryInformation ? String(data.deliveryInformation) : undefined,
        source: data.source === 'direct_sale' ? 'direct_sale' : 'online_checkout',
        buyerNote: data.buyerNote ? String(data.buyerNote) : undefined,
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    };

    const unsubBuyerOrders = onSnapshot(
      query(collection(db, 'orders'), where('buyerUid', '==', uid), limit(60)),
      (snap) => {
        buyerOrders = snap.docs.map((d) => mapOrder(d as { id: string; data: () => Record<string, unknown> }));
        mergeOrders();
      },
      (err) => {
        console.warn('Buyer orders listener error:', err);
      }
    );

    const unsubVendorOrders = onSnapshot(
      query(collection(db, 'orders'), where('vendorUid', '==', uid), limit(60)),
      (snap) => {
        vendorOrders = snap.docs.map((d) => mapOrder(d as { id: string; data: () => Record<string, unknown> }));
        mergeOrders();
      },
      (err) => {
        console.warn('Vendor orders listener error:', err);
      }
    );

    // Real-time Bookings listeners (buyer side + vendor side merged)
    let buyerBookings: Booking[] = [];
    let vendorBookings: Booking[] = [];
    const mergeBookings = () => {
      const map = new Map<string, Booking>();
      [...buyerBookings, ...vendorBookings].forEach((b) => map.set(b.id, b));
      const merged = Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      setBookings(merged);
    };

    const mapBooking = (d: { id: string; data: () => Record<string, unknown> }): Booking => {
      const data = d.data();
      return {
        id: d.id,
        buyerUid: String(data.buyerUid || ''),
        vendorUid: String(data.vendorUid || ''),
        storeId: String(data.storeId || ''),
        serviceId: String(data.serviceId || ''),
        serviceTitle: String(data.serviceTitle || ''),
        providerName: String(data.providerName || ''),
        customerName: String(data.customerName || ''),
        customerPhone: String(data.customerPhone || ''),
        appointmentSlot: String(data.appointmentSlot || ''),
        note: data.note ? String(data.note) : undefined,
        priceKobo: Number(data.priceKobo || 0),
        paymentStatus: (data.paymentStatus as PaymentStatus) || 'unpaid',
        status: (data.status as BookingStatus) || 'requested',
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    };

    const unsubBuyerBookings = onSnapshot(
      query(collection(db, 'bookings'), where('buyerUid', '==', uid), limit(60)),
      (snap) => {
        buyerBookings = snap.docs.map((d) => mapBooking(d as { id: string; data: () => Record<string, unknown> }));
        mergeBookings();
      },
      (err) => {
        console.warn('Buyer bookings listener error:', err);
      }
    );

    const unsubVendorBookings = onSnapshot(
      query(collection(db, 'bookings'), where('vendorUid', '==', uid), limit(60)),
      (snap) => {
        vendorBookings = snap.docs.map((d) => mapBooking(d as { id: string; data: () => Record<string, unknown> }));
        mergeBookings();
      },
      (err) => {
        console.warn('Vendor bookings listener error:', err);
      }
    );

    // Real-time Profile listener (keeps vendorStatus & storeId instantly synced after admin decisions)
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        const nowIso = new Date().toISOString();
        setProfile((prev) => ({
          uid,
          displayName: String(data.displayName || prev?.displayName || firebaseUser.displayName || 'YardPlug User'),
          email: String(data.email || prev?.email || firebaseUser.email || ''),
          phone: data.phone ? String(data.phone) : prev?.phone,
          location: data.location ? String(data.location) : prev?.location || 'Oye-Ekiti',
          avatarUrl: data.avatarUrl ? String(data.avatarUrl) : prev?.avatarUrl || firebaseUser.photoURL || undefined,
          vendorStatus: (data.vendorStatus as UserProfile['vendorStatus']) || 'none',
          storeId: data.storeId ? String(data.storeId) : undefined,
          favoriteIds: Array.isArray(data.favoriteIds) ? (data.favoriteIds as string[]) : prev?.favoriteIds || [],
          createdAt: data.createdAt ? toIsoString(data.createdAt) : prev?.createdAt || nowIso,
          updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : nowIso,
        }));
      },
      () => {}
    );

    // Real-time Owned Stores listener (ensures approved vendor always has their store even beyond public catalog limit)
    const unsubMyStores = onSnapshot(
      query(collection(db, 'stores'), where('ownerUid', '==', uid), limit(5)),
      (snap) => {
        ownedStoresRef.current = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const safeReviewCount = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          return {
            ...(data as unknown as Store),
            id: d.id,
            rating: safeReviewCount > 0 ? Number(data.rating || 0) : 0,
            reviewCount: safeReviewCount,
            followersCount: Math.max(0, Math.trunc(Number(data.followersCount || 0))),
            verifiedPaidAt: data.verifiedPaidAt ? toIsoString(data.verifiedPaidAt) : undefined,
            activePackageName: data.activePackageName ? String(data.activePackageName) : undefined,
            activePackagePurchaseId: data.activePackagePurchaseId ? String(data.activePackagePurchaseId) : undefined,
            packageExpiresAt: data.packageExpiresAt ? toIsoString(data.packageExpiresAt) : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        syncStoresFromRefs();
      },
      () => {}
    );

    // Real-time Owned Products & Services listeners (keeps vendor's active + paused listings synced)
    const unsubMyProducts = onSnapshot(
      query(collection(db, 'products'), where('ownerUid', '==', uid), limit(60)),
      (snap) => {
        ownedProductsRef.current = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const safeReviewCount = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          return {
            ...(data as unknown as Product),
            id: d.id,
            rating: safeReviewCount > 0 ? Number(data.rating || 0) : 0,
            reviewCount: safeReviewCount,
            promotedUntil: data.promotedUntil ? toIsoString(data.promotedUntil) : undefined,
            activePromotionId: data.activePromotionId ? String(data.activePromotionId) : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        syncProductsFromRefs();
      },
      () => {}
    );

    const unsubMyServices = onSnapshot(
      query(collection(db, 'services'), where('ownerUid', '==', uid), limit(60)),
      (snap) => {
        ownedServicesRef.current = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const safeReviewCount = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          return {
            ...(data as unknown as Service),
            id: d.id,
            rating: safeReviewCount > 0 ? Number(data.rating || 0) : 0,
            reviewCount: safeReviewCount,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        syncServicesFromRefs();
      },
      () => {}
    );

    // Real-time Device Tokens listener
    const unsubTokens = onSnapshot(
      query(collection(db, 'deviceTokens'), where('userId', '==', uid), limit(15)),
      (snap) => {
        setDeviceTokens(
          snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              userId: String(data.userId || uid),
              token: String(data.token || ''),
              platform: String(data.platform || 'Web'),
              browser: String(data.browser || 'Browser'),
              isActive: Boolean(data.isActive),
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
              lastUsedAt: data.lastUsedAt ? toIsoString(data.lastUsedAt) : undefined,
            };
          })
        );
      },
      () => {}
    );

    // Real-time Conversations listeners (buyer side + vendor side merged)
    setConversationsLoading(true);
    let buyerConvs: Conversation[] = [];
    let vendorConvs: Conversation[] = [];
    let buyerReady = false;
    let vendorReady = false;
    const mergeConvs = () => {
      const map = new Map<string, Conversation>();
      [...buyerConvs, ...vendorConvs].forEach((c) => map.set(c.id, c));
      const merged = Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      conversationsRef.current = merged;
      setConversations(merged);
      if (buyerReady || vendorReady) {
        setConversationsLoading(false);
      }
    };
    const mapConv = (d: { id: string; data: () => Record<string, unknown> }): Conversation => {
      const data = d.data();
      return {
        id: d.id,
        buyerUid: String(data.buyerUid || ''),
        buyerName: String(data.buyerName || 'Buyer'),
        vendorUid: String(data.vendorUid || ''),
        storeId: String(data.storeId || ''),
        storeName: String(data.storeName || 'Store'),
        listingTitle: data.listingTitle ? String(data.listingTitle) : undefined,
        listingUrl: data.listingUrl ? String(data.listingUrl) : undefined,
        lastMessageText: data.lastMessageText ? String(data.lastMessageText) : undefined,
        lastSenderUid: data.lastSenderUid ? String(data.lastSenderUid) : undefined,
        buyerUnreadCount: Math.max(0, Math.trunc(Number(data.buyerUnreadCount || 0))),
        vendorUnreadCount: Math.max(0, Math.trunc(Number(data.vendorUnreadCount || 0))),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    };

    const unsubBuyerConvs = onSnapshot(
      query(collection(db, 'conversations'), where('buyerUid', '==', uid), limit(60)),
      (snap) => {
        buyerReady = true;
        buyerConvs = snap.docs.map((d) => mapConv(d));
        mergeConvs();
      },
      (err) => {
        buyerReady = true;
        console.warn('Buyer conversations listener error:', err);
        setConversationsLoading(false);
      }
    );
    const unsubVendorConvs = onSnapshot(
      query(collection(db, 'conversations'), where('vendorUid', '==', uid), limit(60)),
      (snap) => {
        vendorReady = true;
        vendorConvs = snap.docs.map((d) => mapConv(d));
        mergeConvs();
      },
      (err) => {
        vendorReady = true;
        console.warn('Vendor conversations listener error:', err);
        setConversationsLoading(false);
      }
    );

    // Real-time Promotions listener (vendor owns, admin sees all)
    const promosQuery = isAdminFlag
      ? query(collection(db, 'promotions'), orderBy('createdAt', 'desc'), limit(50))
      : query(collection(db, 'promotions'), where('vendorUid', '==', uid), limit(30));
    const unsubPromos = onSnapshot(
      promosQuery,
      (snap) => {
        setPromotions(
          snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              storeId: String(data.storeId || ''),
              vendorUid: String(data.vendorUid || ''),
              storeName: String(data.storeName || ''),
              productId: data.productId ? String(data.productId) : undefined,
              listingType: (data.listingType as 'product' | 'service') || 'product',
              listingTitle: String(data.listingTitle || ''),
              planId: data.planId ? (String(data.planId) as PromotionPlanId) : undefined,
              budgetKobo: Number(data.budgetKobo || 0),
              durationDays: Number(data.durationDays || MIN_PROMOTION_DAYS),
              paymentMethod: data.paymentMethod ? ('flutterwave' as PromotionPaymentMethod) : undefined,
              paymentStatus: data.paymentStatus
                ? (String(data.paymentStatus) as PromotionPaymentStatus)
                : undefined,
              paymentReference: data.paymentReference ? String(data.paymentReference) : undefined,
              flwTransactionId: data.flwTransactionId ? String(data.flwTransactionId) : undefined,
              payerName: data.payerName ? String(data.payerName) : undefined,
              proofImageUrl: data.proofImageUrl ? String(data.proofImageUrl) : undefined,
              status: (data.status as PromotionStatus) || 'pending',
              startsAt: data.startsAt ? toIsoString(data.startsAt) : undefined,
              expiresAt: data.expiresAt ? toIsoString(data.expiresAt) : undefined,
              endedAt: data.endedAt ? toIsoString(data.endedAt) : undefined,
              approvedAt: data.approvedAt ? toIsoString(data.approvedAt) : undefined,
              approvedBy: data.approvedBy ? String(data.approvedBy) : undefined,
              rejectionReason: data.rejectionReason ? String(data.rejectionReason) : undefined,
              impressionsCount: Number(data.impressionsCount || 0),
              productViewsCount: Number(data.productViewsCount || 0),
              salesCount: Number(data.salesCount || 0),
              salesRevenueKobo: Number(data.salesRevenueKobo || 0),
              renewalCount: Number(data.renewalCount || 0),
              lastRenewedAt: data.lastRenewedAt ? toIsoString(data.lastRenewedAt) : undefined,
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
            };
          })
        );
      },
      () => {}
    );

    const verifQuery = isAdminFlag
      ? query(collection(db, 'verificationRequests'), limit(80))
      : query(collection(db, 'verificationRequests'), where('vendorUid', '==', uid), limit(15));
    const unsubVerificationReqs = onSnapshot(
      verifQuery,
      (snap) => {
        const list: VerificationRequest[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            storeId: String(data.storeId || ''),
            vendorUid: String(data.vendorUid || ''),
            storeName: String(data.storeName || ''),
            amountKobo: Number(data.amountKobo || BLUE_TICK_FEE_KOBO),
            paymentMethod:
              data.paymentMethod === 'flutterwave' ? 'flutterwave' : 'flutterwave_pending',
            paymentReference: String(data.paymentReference || ''),
            payerName: data.payerName ? String(data.payerName) : undefined,
            fullName: data.fullName ? String(data.fullName) : undefined,
            idType: data.idType ? (data.idType as VerificationRequest['idType']) : undefined,
            idNumber: data.idNumber ? String(data.idNumber) : undefined,
            idDocumentUrl: data.idDocumentUrl ? String(data.idDocumentUrl) : undefined,
            selfieUrl: data.selfieUrl ? String(data.selfieUrl) : undefined,
            businessProofUrl: data.businessProofUrl ? String(data.businessProofUrl) : undefined,
            cacNumber: data.cacNumber ? String(data.cacNumber) : undefined,
            proofImageUrl: data.proofImageUrl ? String(data.proofImageUrl) : undefined,
            status: (data.status as VerificationRequestStatus) || 'pending',
            rejectionReason: data.rejectionReason ? String(data.rejectionReason) : undefined,
            adminNote: data.adminNote ? String(data.adminNote) : undefined,
            reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
            reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setVerificationRequests(list);
      },
      (err) => {
        console.warn('Verification requests listener error:', err);
      }
    );

    const pkgPurchaseQuery = isAdminFlag
      ? query(collection(db, 'listingPackagePurchases'), limit(80))
      : query(collection(db, 'listingPackagePurchases'), where('vendorUid', '==', uid), limit(25));
    const unsubPkgPurchases = onSnapshot(
      pkgPurchaseQuery,
      (snap) => {
        const list: ListingPackagePurchase[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            storeId: String(data.storeId || ''),
            vendorUid: String(data.vendorUid || ''),
            storeName: String(data.storeName || ''),
            packageId: String(data.packageId || ''),
            packageName: String(data.packageName || ''),
            amountKobo: Number(data.amountKobo || 0),
            listingLimit: Number(data.listingLimit || 0),
            durationDays: Number(data.durationDays || 30),
            paymentMethod: 'flutterwave',
            paymentStatus: (data.paymentStatus as 'verified') || 'verified',
            paymentReference: String(data.paymentReference || ''),
            flwTransactionId: data.flwTransactionId ? String(data.flwTransactionId) : undefined,
            payerName: data.payerName ? String(data.payerName) : undefined,
            activatedAt: data.activatedAt ? toIsoString(data.activatedAt) : toIsoString(data.createdAt),
            expiresAt: toIsoString(data.expiresAt),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setListingPackagePurchases(list);
      },
      (err) => {
        console.warn('Listing package purchases listener error:', err);
      }
    );

    // Real-time Vendor Applications listener (admin sees every application, users see their own)
    const vendorAppsQuery = isAdminFlag
      ? query(collection(db, 'vendorApplications'), limit(100))
      : query(collection(db, 'vendorApplications'), where('applicantUid', '==', uid), limit(20));
    const unsubVendorApps = onSnapshot(
      vendorAppsQuery,
      (snap) => {
        const list: VendorApplication[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            applicantUid: String(data.applicantUid || data.userId || ''),
            userId: data.userId ? String(data.userId) : undefined,
            fullName: data.fullName ? String(data.fullName) : undefined,
            businessName: String(data.businessName || ''),
            vendorType: (data.vendorType as VendorType | undefined) || undefined,
            description: String(data.description || ''),
            category: String(data.category || ''),
            contactPhone: String(data.contactPhone || data.phoneNumber || ''),
            phoneNumber: data.phoneNumber ? String(data.phoneNumber) : undefined,
            contactEmail: String(data.contactEmail || data.email || ''),
            email: data.email ? String(data.email) : undefined,
            location: String(data.location || ''),
            address: data.address ? String(data.address) : undefined,
            offerings: data.offerings ? String(data.offerings) : undefined,
            cacNumber: data.cacNumber ? String(data.cacNumber) : undefined,
            evidenceFiles: Array.isArray(data.evidenceFiles)
              ? (data.evidenceFiles as VendorEvidenceFile[])
              : undefined,
            logoUrl: data.logoUrl ? String(data.logoUrl) : undefined,
            kycNote: data.kycNote ? String(data.kycNote) : undefined,
            status: (data.status as VendorApplicationStatus) || 'pending',
            reviewNote: data.reviewNote ? String(data.reviewNote) : undefined,
            rejectionReason: data.rejectionReason ? String(data.rejectionReason) : undefined,
            infoRequestNote: data.infoRequestNote ? String(data.infoRequestNote) : undefined,
            submittedAt: data.submittedAt ? toIsoString(data.submittedAt) : undefined,
            reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
            reviewedBy: data.reviewedBy ? String(data.reviewedBy) : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setVendorApplications(list);
      },
      (err) => {
        console.warn('Vendor applications listener error:', err);
      }
    );

    const mapSupportThread = (d: { id: string; data: () => Record<string, unknown> }): SupportThread => {
      const data = d.data();
      return {
        id: d.id,
        userUid: String(data.userUid || ''),
        userName: String(data.userName || 'YardPlug User'),
        userEmail: data.userEmail ? String(data.userEmail) : undefined,
        vendorStatus: data.vendorStatus ? (String(data.vendorStatus) as VendorApplicationStatus | 'none') : undefined,
        storeName: data.storeName ? String(data.storeName) : undefined,
        subject: data.subject ? String(data.subject) : undefined,
        status: data.status === 'resolved' ? 'resolved' : 'open',
        lastMessageText: data.lastMessageText ? String(data.lastMessageText) : undefined,
        lastSenderUid: data.lastSenderUid ? String(data.lastSenderUid) : undefined,
        lastSenderRole: data.lastSenderRole === 'admin' ? 'admin' : data.lastSenderRole === 'user' ? 'user' : undefined,
        userUnreadCount: Math.max(0, Math.trunc(Number(data.userUnreadCount || 0))),
        adminUnreadCount: Math.max(0, Math.trunc(Number(data.adminUnreadCount || 0))),
        createdAt: toIsoString(data.createdAt),
        updatedAt: toIsoString(data.updatedAt),
      };
    };

    const mySupportThreadId = `sup_${uid}`;
    const unsubMySupportThread = onSnapshot(
      doc(db, 'supportThreads', mySupportThreadId),
      (snap) => {
        if (!snap.exists()) {
          mySupportThreadRef.current = null;
          setMySupportThread(null);
          return;
        }
        const mapped = mapSupportThread({ id: snap.id, data: () => snap.data() as Record<string, unknown> });
        mySupportThreadRef.current = mapped;
        setMySupportThread(mapped);
      },
      (err) => {
        console.warn('My support thread listener error:', err);
      }
    );

    // Admin-only listeners for Campaigns, Delivery Logs, Failed Jobs, Waitlist & Support Inbox
    let unsubCampaigns: (() => void) | undefined;
    let unsubLogs: (() => void) | undefined;
    let unsubJobs: (() => void) | undefined;
    let unsubAuditLogs: (() => void) | undefined;
    let unsubWaitlist: (() => void) | undefined;
    let unsubSupportThreads: (() => void) | undefined;
    if (isAdminFlag) {
      setSupportThreadsLoading(true);
      unsubSupportThreads = onSnapshot(
        query(collection(db, 'supportThreads'), orderBy('updatedAt', 'desc'), limit(60)),
        (snap) => {
          const list = snap.docs.map((d) =>
            mapSupportThread({ id: d.id, data: () => d.data() as Record<string, unknown> })
          );
          supportThreadsRef.current = list;
          setSupportThreads(list);
          setSupportThreadsLoading(false);
        },
        (err) => {
          console.warn('Admin support threads listener error:', err);
          setSupportThreadsLoading(false);
        }
      );
      unsubAuditLogs = onSnapshot(
        query(collection(db, 'adminAuditLogs'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          setAuditLogs(
            snap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              return {
                id: d.id,
                adminUid: String(data.adminUid || ''),
                action: String(data.action || ''),
                targetPath: String(data.targetPath || ''),
                note: data.note ? String(data.note) : undefined,
                createdAt: toIsoString(data.createdAt),
              };
            })
          );
        },
        (err) => console.warn('Audit logs listener error:', err)
      );
      unsubCampaigns = onSnapshot(
        query(collection(db, 'notificationCampaigns'), orderBy('createdAt', 'desc'), limit(40)),
        (snap) => {
          setCampaigns(
            snap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              return {
                id: d.id,
                title: String(data.title || ''),
                message: String(data.message || ''),
                audience: (data.audience as CampaignAudience) || 'all_users',
                targetValue: data.targetValue ? String(data.targetValue) : undefined,
                actionUrl: data.actionUrl ? String(data.actionUrl) : undefined,
                status: (data.status as NotificationCampaign['status']) || 'draft',
                scheduledAt: data.scheduledAt ? toIsoString(data.scheduledAt) : undefined,
                sentAt: data.sentAt ? toIsoString(data.sentAt) : undefined,
                createdBy: String(data.createdBy || ''),
                createdAt: toIsoString(data.createdAt),
              };
            })
          );
        },
        () => {}
      );
      unsubLogs = onSnapshot(
        query(collection(db, 'notificationDeliveryLogs'), orderBy('createdAt', 'desc'), limit(50)),
        (snap) => {
          setDeliveryLogs(
            snap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              return {
                id: d.id,
                notificationId: String(data.notificationId || ''),
                userId: String(data.userId || ''),
                channel: (data.channel as NotificationDeliveryLog['channel']) || 'in_app',
                status: (data.status as NotificationDeliveryLog['status']) || 'queued',
                providerResponse: data.providerResponse ? String(data.providerResponse) : undefined,
                createdAt: toIsoString(data.createdAt),
              };
            })
          );
        },
        () => {}
      );
      unsubJobs = onSnapshot(
        query(collection(db, 'notificationJobs'), orderBy('scheduledAt', 'desc'), limit(50)),
        (snap) => {
          setNotificationJobs(
            snap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              return {
                id: d.id,
                userId: String(data.userId || ''),
                type: String(data.type || ''),
                referenceId: String(data.referenceId || ''),
                scheduledAt: toIsoString(data.scheduledAt),
                status: (data.status as NotificationJob['status']) || 'pending',
                attempts: Number(data.attempts || 0),
                lastError: data.lastError ? String(data.lastError) : undefined,
                createdAt: toIsoString(data.createdAt),
                processedAt: data.processedAt ? toIsoString(data.processedAt) : undefined,
              };
            })
          );
        },
        () => {}
      );
      unsubWaitlist = onSnapshot(
        query(collection(db, 'checkoutWaitlist'), orderBy('createdAt', 'desc'), limit(100)),
        (snap) => {
          setCheckoutWaitlist(
            snap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              return {
                id: d.id,
                userId: data.userId ? String(data.userId) : undefined,
                email: String(data.email || ''),
                phone: data.phone ? String(data.phone) : undefined,
                notifyPreferences: (data.notifyPreferences as CheckoutWaitlistEntry['notifyPreferences']) || 'both',
                source: (data.source as CheckoutWaitlistEntry['source']) || 'checkout_page',
                createdAt: toIsoString(data.createdAt),
              };
            })
          );
        },
        () => {}
      );
    }

    return () => {
      unsubProfile();
      unsubMyStores();
      unsubMyProducts();
      unsubMyServices();
      unsubTokens();
      unsubBuyerConvs();
      unsubVendorConvs();
      unsubMySupportThread();
      unsubBuyerOrders();
      unsubVendorOrders();
      unsubBuyerBookings();
      unsubVendorBookings();
      unsubPromos();
      unsubVerificationReqs();
      unsubPkgPurchases();
      unsubVendorApps();
      if (unsubSupportThreads) unsubSupportThreads();
      if (unsubCampaigns) unsubCampaigns();
      if (unsubLogs) unsubLogs();
      if (unsubJobs) unsubJobs();
      if (unsubAuditLogs) unsubAuditLogs();
      if (unsubWaitlist) unsubWaitlist();
      setListingPackagePurchases([]);
      setCheckoutWaitlist([]);
      ownedStoresRef.current = [];
      ownedProductsRef.current = [];
      ownedServicesRef.current = [];
      conversationsRef.current = [];
      setConversations([]);
      setConversationsLoading(false);
      supportThreadsRef.current = [];
      setSupportThreads([]);
      mySupportThreadRef.current = null;
      setMySupportThread(null);
      setSupportThreadsLoading(false);
      syncStoresFromRefs();
      syncProductsFromRefs();
      syncServicesFromRefs();
    };
  }, [authReady, firebaseUser, isAdminFlag, syncProductsFromRefs, syncServicesFromRefs, syncStoresFromRefs]);

  // Isolated real-time Notifications listener so pagination never tears down orders/bookings/messages listeners
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;
    const isNewUser = notifiedUidRef.current !== uid;
    const isPaginationExpansion = !isNewUser && notificationsLimit > notifiedLimitRef.current;

    if (isNewUser) {
      notifiedUidRef.current = uid;
      hasInitialNotifSnapRef.current = false;
      notifiedLiveIdsRef.current.clear();
      firestoreNotifIdsRef.current.clear();
      setNotificationsLoading(true);
    }
    notifiedLimitRef.current = notificationsLimit;
    setNotificationsError(null);

    let cancelled = false;
    let fallbackAttached = false;
    let skipPopupOnFirstSnap = !hasInitialNotifSnapRef.current || isPaginationExpansion;
    let activeUnsubNotifs: () => void = () => {};

    const applyNotificationSnap = (
      snap: { docs: Array<{ id: string; data: () => unknown }> },
      sortClientSide: boolean
    ) => {
      const list: AppNotification[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          userId: String(data.userId || uid),
          type: data.type ? String(data.type) : undefined,
          category: data.category as NotificationCategory | undefined,
          title: String(data.title || 'Update'),
          body: String(data.body || ''),
          actionUrl: data.actionUrl ? String(data.actionUrl) : undefined,
          sourceEventId: data.sourceEventId ? String(data.sourceEventId) : undefined,
          read: Boolean(data.read),
          createdAt: toIsoString(data.createdAt),
          expiresAt: data.expiresAt ? toIsoString(data.expiresAt) : undefined,
        };
      });
      if (sortClientSide) {
        list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      }
      const prevIds = firestoreNotifIdsRef.current;
      const visibleList = list.filter((n) => !deletingNotifIdsRef.current.has(n.id));

      if (!skipPopupOnFirstSnap) {
        const prefs = notifPrefsRef.current;
        const freshUnread = visibleList.filter(
          (n) => !n.read && !prevIds.has(n.id) && !notifiedLiveIdsRef.current.has(n.id)
        );
        if (freshUnread.length > 0) {
          freshUnread.forEach((n) => notifiedLiveIdsRef.current.add(n.id));
          const allowed = freshUnread.filter((n) => {
            const cat = n.category || 'updates';
            if (cat === 'promotions') return prefs.marketingEnabled && (prefs.categories.promotions ?? true);
            return prefs.categories[cat] ?? true;
          });
          const isVisibleAndFocused =
            typeof document !== 'undefined' &&
            document.visibilityState === 'visible' &&
            (typeof document.hasFocus !== 'function' || document.hasFocus());

          if (isVisibleAndFocused) {
            if (prefs.channels.inApp) {
              allowed.slice(0, 2).forEach((n) => {
                pushToastRef.current(n.title, n.body, 'info');
              });
            }
          } else if (typeof document !== 'undefined' && prefs.channels.push) {
            const quiet = isQuietHoursActive(prefs);
            allowed
              .filter(
                (n) =>
                  !quiet ||
                  n.category === 'orders' ||
                  n.category === 'bookings' ||
                  n.category === 'messages'
              )
              .slice(0, 3)
              .forEach((n) => {
                void showDeviceNotification({
                  title: n.title,
                  body: n.body,
                  actionUrl: n.actionUrl,
                  tag: n.id,
                });
              });
          }
        }
      } else {
        visibleList.forEach((n) => notifiedLiveIdsRef.current.add(n.id));
        skipPopupOnFirstSnap = false;
      }

      hasInitialNotifSnapRef.current = true;
      firestoreNotifIdsRef.current = new Set(list.map((n) => n.id));
      setNotifications(visibleList);
      setHasMoreNotifications(snap.docs.length >= notificationsLimit);
      setNotificationsError(null);
      setNotificationsLoading(false);
    };

    const attachFallbackNotifListener = () => {
      if (cancelled || fallbackAttached) return;
      fallbackAttached = true;
      activeUnsubNotifs = onSnapshot(
        query(collection(db, 'notifications'), where('userId', '==', uid), limit(notificationsLimit)),
        (snap) => applyNotificationSnap(snap, true),
        (err) => {
          console.warn('Notifications fallback listener error:', err);
          setNotificationsError('Could not sync live notifications right now. Showing local view.');
          setNotificationsLoading(false);
        }
      );
    };

    activeUnsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(notificationsLimit)
      ),
      (snap) => applyNotificationSnap(snap, false),
      (err) => {
        const code = (err as { code?: string })?.code;
        if (code === 'failed-precondition') {
          console.warn('Notifications composite index missing, falling back to client-side sort:', err);
          attachFallbackNotifListener();
          return;
        }
        console.warn('Notifications listener error:', err);
        setNotificationsError('Could not sync live notifications right now. Showing local view.');
        setNotificationsLoading(false);
      }
    );

    return () => {
      cancelled = true;
      activeUnsubNotifs();
    };
  }, [authReady, firebaseUser, notificationsLimit]);

  // Public live catalog listeners from Firestore (stores, active products, active services, reviews)
  useEffect(() => {
    if (!firebaseConfigured) return;

    const unsubStores = onSnapshot(
      query(collection(db, 'stores'), where('status', '==', 'active'), limit(40)),
      (snap) => {
        publicStoresRef.current = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const safeReviewCount = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          return {
            ...(data as unknown as Store),
            id: d.id,
            rating: safeReviewCount > 0 ? Number(data.rating || 0) : 0,
            reviewCount: safeReviewCount,
            followersCount: Math.max(0, Math.trunc(Number(data.followersCount || 0))),
            verifiedPaidAt: data.verifiedPaidAt ? toIsoString(data.verifiedPaidAt) : undefined,
            activePackageName: data.activePackageName ? String(data.activePackageName) : undefined,
            activePackagePurchaseId: data.activePackagePurchaseId ? String(data.activePackagePurchaseId) : undefined,
            packageExpiresAt: data.packageExpiresAt ? toIsoString(data.packageExpiresAt) : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        syncStoresFromRefs();
        setStoresLoaded(true);
      },
      () => {
        setStoresLoaded(true);
      }
    );

    const unsubProducts = onSnapshot(
      query(collection(db, 'products'), where('status', '==', 'active'), limit(60)),
      (snap) => {
        publicProductsRef.current = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const safeReviewCount = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          return {
            ...(data as unknown as Product),
            id: d.id,
            rating: safeReviewCount > 0 ? Number(data.rating || 0) : 0,
            reviewCount: safeReviewCount,
            promotedUntil: data.promotedUntil ? toIsoString(data.promotedUntil) : undefined,
            activePromotionId: data.activePromotionId ? String(data.activePromotionId) : undefined,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        syncProductsFromRefs();
        setProductsLoaded(true);
      },
      () => {
        setProductsLoaded(true);
      }
    );

    const unsubServices = onSnapshot(
      query(collection(db, 'services'), where('status', '==', 'active'), limit(60)),
      (snap) => {
        publicServicesRef.current = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const safeReviewCount = Math.max(0, Math.trunc(Number(data.reviewCount || 0)));
          return {
            ...(data as unknown as Service),
            id: d.id,
            rating: safeReviewCount > 0 ? Number(data.rating || 0) : 0,
            reviewCount: safeReviewCount,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        });
        syncServicesFromRefs();
        setServicesLoaded(true);
      },
      () => {
        setServicesLoaded(true);
      }
    );

    const unsubReviews = onSnapshot(
      query(collection(db, 'reviews'), limit(200)),
      (snap) => {
        setReviews(
          snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              ...(data as unknown as Review),
              id: d.id,
              createdAt: toIsoString(data.createdAt),
            };
          })
        );
      },
      () => {}
    );

    const unsubListingPackages = onSnapshot(
      query(collection(db, 'listingPackages'), orderBy('sortOrder', 'asc'), limit(30)),
      (snap) => {
        setListingPackages(
          snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              name: String(data.name || ''),
              description: data.description ? String(data.description) : '',
              priceKobo: Number(data.priceKobo || 0),
              listingLimit: Number(data.listingLimit || 10),
              durationDays: Number(data.durationDays || 30),
              isAvailable: data.isAvailable !== false,
              sortOrder: Number(data.sortOrder || 0),
            };
          })
        );
      },
      () => {}
    );

    return () => {
      unsubStores();
      unsubProducts();
      unsubServices();
      unsubReviews();
      unsubListingPackages();
    };
  }, [syncProductsFromRefs, syncServicesFromRefs, syncStoresFromRefs]);

  // Auth actions

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast('Signed in with Google', 'Your YardPlug account is connected.', 'success');
    } catch (err) {
      pushToast(
        'Google sign-in failed',
        getFriendlyAuthError(err, err instanceof Error ? err.message : 'Try again.'),
        'error'
      );
      throw err;
    }
  }, [pushToast]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        await signInWithEmailAndPassword(auth, email, password);
        pushToast('Welcome back', 'Signed in to YardPlug.', 'success');
      } catch (err) {
        pushToast(
          'Sign-in failed',
          getFriendlyAuthError(err, 'Check your email and password and try again.'),
          'error'
        );
        throw err;
      }
    },
    [pushToast]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        await sendEmailVerification(cred.user);
        pushToast(
          'Account created',
          'Verification email sent. Please verify your email before placing orders or applying as a vendor.',
          'success'
        );
      } catch (err) {
        pushToast(
          'Registration failed',
          getFriendlyAuthError(err, 'Could not create your account. Please try again.'),
          'error'
        );
        throw err;
      }
    },
    [pushToast]
  );

  const resetPassword = useCallback(
    async (email: string) => {
      try {
        await sendPasswordResetEmail(auth, email);
        pushToast('Reset link sent', `Check ${email} for instructions.`, 'success');
      } catch (err) {
        pushToast(
          'Could not send reset email',
          getFriendlyAuthError(err, 'Please check the email address and try again.'),
          'error'
        );
        throw err;
      }
    },
    [pushToast]
  );

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      pushToast('Verification sent', 'Check your inbox to verify your email.', 'success');
    } catch (err) {
      pushToast(
        'Could not resend',
        getFriendlyAuthError(err, 'Please wait a moment and try again.'),
        'error'
      );
    }
  }, [pushToast]);

  const reportPresence = useCallback(
    async (isOnline: boolean, force: boolean = false) => {
      const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';
      if (!activeUid) return;
      const now = Date.now();
      const prev = lastPresenceWriteRef.current;
      const minGap = isOnline ? 180_000 : 30_000;
      if (!force && prev.isOnline === isOnline && now - prev.ts < minGap) return;

      lastPresenceWriteRef.current = { isOnline, ts: now };
      const nowIso = new Date(now).toISOString();
      setMyPresence({ uid: activeUid, isOnline, lastActiveAt: nowIso });

      if (firebaseUser && !isDemoMode && firebaseConfigured) {
        try {
          await setDoc(doc(db, 'userPresence', firebaseUser.uid), {
            uid: firebaseUser.uid,
            isOnline,
            lastActiveAt: serverTimestamp(),
          });
        } catch {
          // ignore transient offline errors for presence heartbeat
        }
      }
    },
    [firebaseUser, isDemoMode, profile?.uid]
  );

  useEffect(() => {
    const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';
    if (!authReady || !activeUid) {
      setMyPresence(null);
      return;
    }

    void reportPresence(true, true);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void reportPresence(true);
      } else {
        void reportPresence(false);
      }
    };

    const handlePageHide = () => {
      void reportPresence(false, true);
    };

    // Gentle visibility-aware heartbeat (3 min) — never writes on background tabs
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void reportPresence(true);
      }
    }, 180_000);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authReady, firebaseUser, isDemoMode, profile?.uid, reportPresence]);

  const logout = useCallback(async () => {
    if (auth.currentUser && !isDemoMode && firebaseConfigured) {
      try {
        await setDoc(doc(db, 'userPresence', auth.currentUser.uid), {
          uid: auth.currentUser.uid,
          isOnline: false,
          lastActiveAt: serverTimestamp(),
        });
      } catch {
        // best-effort offline mark before signOut
      }
    }
    setMyPresence(null);
    lastPresenceWriteRef.current = { isOnline: false, ts: 0 };
    setIsDemoMode(false);
    setIsAdminFlag(false);
    setProfile(null);
    conversationsRef.current = [];
    setConversations([]);
    setConversationsLoading(false);
    setOrders([]);
    setBookings([]);
    setPromotions([]);
    setVendorApplications([]);
    setVerificationRequests([]);
    setAuditLogs([]);
    setReports([]);
    setCampaigns([]);
    setDeliveryLogs([]);
    setNotificationJobs([]);
    setDeviceTokens([]);
    setNotificationsLimit(25);
    notifiedUidRef.current = null;
    notifiedLimitRef.current = 25;
    hasInitialNotifSnapRef.current = false;
    lastSyncedTokenKeyRef.current = '';
    firestoreNotifIdsRef.current.clear();
    notifiedLiveIdsRef.current.clear();
    setNotifications(
      dismissedNotifIdsRef.current.has('notif_welcome')
        ? []
        : [buildWelcomeNotification(readNotifIdsRef.current)]
    );
    setNotificationsError(null);
    setNotificationsLoading(false);
    try {
      if (auth.currentUser) {
        await signOut(auth);
      }
    } catch {
      // ignore
    }
    pushToast('Signed out', 'You can continue browsing YardPlug anytime.', 'info');
  }, [pushToast]);

  const enableDemoMode = useCallback(
    (role: 'buyer' | 'vendor' | 'admin') => {
      const now = new Date().toISOString();
      setIsDemoMode(true);
      setIsAdminFlag(role === 'admin');
      const demoUid = role === 'vendor' ? 'vendor_demo_1' : role === 'admin' ? 'admin_demo' : 'buyer_demo';
      setProfile({
        uid: demoUid,
        displayName:
          role === 'vendor'
            ? 'Seyi Adeyemi (Preview Vendor)'
            : role === 'admin'
              ? 'YardPlug Admin (Preview)'
              : 'Tolu Okafor (Preview Buyer)',
        email: `${role}-preview@yardplug.local`,
        phone: '0803 000 1122',
        location: 'Oye-Ekiti',
        vendorStatus: role === 'vendor' ? 'approved' : 'none',
        storeId: undefined,
        favoriteIds: favorites,
        createdAt: now,
        updatedAt: now,
      });

      // Seed local interactive preview notifications (skipping any the user already dismissed)
      const rawDemoNotifs: AppNotification[] = [
        {
          id: 'notif_demo_order',
          userId: demoUid,
          type: 'order_accepted',
          category: 'orders',
          title: 'Sample preview: Order update',
          body: 'Your preview order status was updated.',
          actionUrl: '/orders',
          read: readNotifIdsRef.current.has('notif_demo_order'),
          createdAt: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
        },
        {
          id: 'notif_demo_booking',
          userId: demoUid,
          type: 'booking_reminder_24h',
          category: 'bookings',
          title: 'Sample preview: Upcoming booking',
          body: 'Remember to confirm your upcoming appointment.',
          actionUrl: '/bookings',
          read: readNotifIdsRef.current.has('notif_demo_booking'),
          createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
        },
      ];
      const demoNotifCandidates = rawDemoNotifs.filter(
        (n) => !dismissedNotifIdsRef.current.has(n.id)
      );

      if (demoNotifCandidates.length > 0) {
        setNotifications((prev) => {
          const existingIds = new Set(prev.map((n) => n.id));
          const toAdd = demoNotifCandidates.filter((n) => !existingIds.has(n.id));
          return toAdd.length > 0 ? [...toAdd, ...prev] : prev;
        });
      }

      pushToast(
        'Demo preview mode active',
        'This is an interactive local preview — not real authentication or backend payments.',
        'warning'
      );
    },
    [favorites, pushToast]
  );

  const updateUserProfile = useCallback(
    async (patch: { displayName: string; phone?: string; location?: string }) => {
      if (!profile) return;
      const now = new Date().toISOString();
      if (firebaseUser && !isDemoMode) {
        try {
          const nextPhone = (patch.phone || (!profile.email ? firebaseUser.phoneNumber || '' : '')).slice(0, 32);
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            displayName: patch.displayName.slice(0, 100),
            phone: nextPhone,
            location: (patch.location || 'Oye-Ekiti').slice(0, 120),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
        }
      }
      setProfile({ ...profile, ...patch, updatedAt: now });
      pushToast('Profile updated', 'Your changes have been saved.', 'success');
    },
    [firebaseUser, isDemoMode, profile, pushToast]
  );

  // Favorites (also synced to userInterests wishlistProductIds for price-drop/stock alerts)
  const toggleFavorite = useCallback(
    (id: string) => {
      setFavorites((prev) => {
        const exists = prev.includes(id);
        const next = exists ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 100);
        if (firebaseUser && !isDemoMode) {
          void updateDoc(doc(db, 'users', firebaseUser.uid), {
            favoriteIds: next,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return next;
      });
      setUserInterests((prev) => {
        const isProduct = products.some((p) => p.id === id);
        if (!isProduct) return prev;
        const exists = prev.wishlistProductIds.includes(id);
        const nextIds = exists
          ? prev.wishlistProductIds.filter((x) => x !== id)
          : [...prev.wishlistProductIds, id].slice(0, 100);
        const updated: UserInterests = {
          ...prev,
          userId: profile?.uid || prev.userId,
          wishlistProductIds: nextIds,
          updatedAt: new Date().toISOString(),
        };
        if (firebaseUser && !isDemoMode) {
          void setDoc(doc(db, 'userInterests', firebaseUser.uid), {
            ...updated,
            userId: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return updated;
      });
    },
    [firebaseUser, isDemoMode, products, profile?.uid]
  );

  const addReview = useCallback(
    async (targetId: string, targetType: 'product' | 'service' | 'store', rating: number, comment: string) => {
      if (!profile) {
        pushToast('Sign in required', 'Sign in to leave a review.', 'warning');
        return;
      }
      const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile.uid;
      const targetOwnerUid =
        targetType === 'product'
          ? products.find((p) => p.id === targetId)?.ownerUid
          : targetType === 'service'
            ? services.find((s) => s.id === targetId)?.ownerUid
            : stores.find((s) => s.id === targetId)?.ownerUid;
      if (targetOwnerUid && targetOwnerUid === activeUid) {
        pushToast('Own listing', 'Sellers cannot review their own store or listings.', 'warning');
        return;
      }

      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email address before posting a review.', 'warning');
        return;
      }

      const id = createSafeId('rev');
      const now = new Date().toISOString();
      const safeRating = Math.min(5, Math.max(1, Math.round(rating)));
      const review: Review = {
        id,
        targetId,
        targetType,
        authorUid: activeUid,
        authorName: profile.displayName.slice(0, 80),
        rating: safeRating,
        comment: comment.trim().slice(0, 600),
        createdAt: now,
      };

      const targetCollection =
        targetType === 'product' ? 'products' : targetType === 'service' ? 'services' : 'stores';
      const existingRatings = reviews
        .filter((r) => r.targetId === targetId)
        .map((r) => Number(r.rating || 0))
        .filter((n) => n >= 1 && n <= 5);
      let nextCount = existingRatings.length + 1;
      let nextAvg = Number(
        (([...existingRatings, safeRating].reduce((a, b) => a + b, 0)) / nextCount).toFixed(2)
      );

      if (firebaseUser && firebaseUser.emailVerified && !isDemoMode) {
        try {
          const [existingRevSnap, targetSnap] = await Promise.all([
            getDocs(query(collection(db, 'reviews'), where('targetId', '==', targetId), limit(100))),
            getDoc(doc(db, targetCollection, targetId)),
          ]);
          const fetchedRatings = existingRevSnap.docs
            .map((d) => Number(d.data()?.rating || 0))
            .filter((n) => n >= 1 && n <= 5);
          const allRatings = [...fetchedRatings, safeRating];
          const prevTargetCount =
            targetSnap.exists() && typeof targetSnap.data()?.reviewCount === 'number'
              ? Math.max(0, Math.trunc(Number(targetSnap.data()?.reviewCount || 0)))
              : fetchedRatings.length;
          nextCount = prevTargetCount + 1;
          nextAvg = Number((allRatings.reduce((a, b) => a + b, 0) / Math.max(1, allRatings.length)).toFixed(2));

          const batch = writeBatch(db);
          batch.set(doc(db, 'reviews', id), {
            ...review,
            createdAt: serverTimestamp(),
          });
          if (targetSnap.exists() && targetSnap.data()?.ownerUid !== firebaseUser.uid) {
            batch.update(doc(db, targetCollection, targetId), {
              rating: nextAvg,
              reviewCount: nextCount,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `reviews/${id}`);
          return;
        }
      }

      if (targetType === 'product') {
        publicProductsRef.current = publicProductsRef.current.map((p) =>
          p.id === targetId ? { ...p, rating: nextAvg, reviewCount: nextCount, updatedAt: now } : p
        );
        ownedProductsRef.current = ownedProductsRef.current.map((p) =>
          p.id === targetId ? { ...p, rating: nextAvg, reviewCount: nextCount, updatedAt: now } : p
        );
        syncProductsFromRefs();
      } else if (targetType === 'service') {
        publicServicesRef.current = publicServicesRef.current.map((s) =>
          s.id === targetId ? { ...s, rating: nextAvg, reviewCount: nextCount, updatedAt: now } : s
        );
        ownedServicesRef.current = ownedServicesRef.current.map((s) =>
          s.id === targetId ? { ...s, rating: nextAvg, reviewCount: nextCount, updatedAt: now } : s
        );
        syncServicesFromRefs();
      } else {
        publicStoresRef.current = publicStoresRef.current.map((s) =>
          s.id === targetId ? { ...s, rating: nextAvg, reviewCount: nextCount, updatedAt: now } : s
        );
        ownedStoresRef.current = ownedStoresRef.current.map((s) =>
          s.id === targetId ? { ...s, rating: nextAvg, reviewCount: nextCount, updatedAt: now } : s
        );
        syncStoresFromRefs();
      }

      setReviews((prev) => [review, ...prev]);
      pushToast('Review posted', 'Thank you for sharing feedback.', 'success');
    },
    [
      firebaseUser,
      isDemoMode,
      products,
      profile,
      pushToast,
      reviews,
      services,
      stores,
      syncProductsFromRefs,
      syncServicesFromRefs,
      syncStoresFromRefs,
    ]
  );

  // Cart (Single vendor MVP)
  const addToCart = useCallback(
    (product: Product, quantity = 1) => {
      setCart((prev) => {
        if (prev.length > 0 && prev[0].storeId !== product.storeId) {
          setPendingCartConflict({
            product,
            quantity,
            currentStoreName: prev[0].storeName,
          });
          return prev;
        }
        const existing = prev.find((i) => i.productId === product.id);
        if (existing) {
          return prev.map((i) =>
            i.productId === product.id
              ? { ...i, quantity: Math.min(product.stock, i.quantity + quantity) }
              : i
          );
        }
        return [
          ...prev,
          {
            productId: product.id,
            storeId: product.storeId,
            vendorUid: product.ownerUid,
            storeName: product.vendorName,
            title: product.title,
            priceKobo: product.priceKobo,
            quantity: Math.min(product.stock, Math.max(1, quantity)),
            stock: product.stock,
            imageUrl: product.imageUrl,
            visualVariant: product.visualVariant,
            location: product.location,
          },
        ];
      });
      pushToast('Added to cart', product.title, 'success');
    },
    [pushToast]
  );

  const confirmReplaceCart = useCallback(() => {
    if (!pendingCartConflict) return;
    const { product, quantity } = pendingCartConflict;
    setCart([
      {
        productId: product.id,
        storeId: product.storeId,
        vendorUid: product.ownerUid,
        storeName: product.vendorName,
        title: product.title,
        priceKobo: product.priceKobo,
        quantity: Math.min(product.stock, Math.max(1, quantity)),
        stock: product.stock,
        imageUrl: product.imageUrl,
        visualVariant: product.visualVariant,
        location: product.location,
      },
    ]);
    setPendingCartConflict(null);
    pushToast('Cart updated', `Switched cart to ${product.vendorName}.`, 'info');
  }, [pendingCartConflict, pushToast]);

  const cancelReplaceCart = useCallback(() => setPendingCartConflict(null), []);

  const updateCartQty = useCallback((productId: string, quantity: number) => {
    setCart((prev) =>
      quantity <= 0
        ? prev.filter((i) => i.productId !== productId)
        : prev.map((i) =>
            i.productId === productId ? { ...i, quantity: Math.min(i.stock, quantity) } : i
          )
    );
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  // Orders & Bookings
  const placeOrder = useCallback(
    async (
      payload: Omit<Order, 'id' | 'buyerUid' | 'createdAt' | 'updatedAt' | 'status' | 'paymentStatus'>
    ): Promise<Order> => {
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {}
      }

      const id = createSafeId('ord');
      const now = new Date().toISOString();
      const buyerUid = firebaseUser?.uid || profile?.uid || 'guest_buyer';
      const pickupCode =
        payload.fulfillment === 'pickup'
          ? Math.floor(100000 + Math.random() * 900000).toString()
          : undefined;

      const order: Order = {
        ...payload,
        id,
        buyerUid,
        pickupCode,
        deliveryInformation:
          payload.fulfillment === 'delivery'
            ? payload.deliveryAddress
            : 'Vendor store pickup counter',
        status: 'pending',
        paymentStatus: payload.paymentMethod === 'pay_on_pickup' ? 'unpaid' : 'pending_verification',
        createdAt: now,
        updatedAt: now,
      };

      if (firebaseUser && firebaseUser.emailVerified && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          const orderDocData: Record<string, unknown> = {
            id,
            buyerUid: firebaseUser.uid,
            vendorUid: payload.vendorUid,
            storeId: payload.storeId,
            storeName: payload.storeName.slice(0, 100),
            fulfillment: payload.fulfillment,
            customerName: payload.customerName.slice(0, 100),
            customerPhone: payload.customerPhone.slice(0, 32),
            subtotalKobo: payload.subtotalKobo,
            deliveryFeeKobo: payload.deliveryFeeKobo,
            totalKobo: payload.totalKobo,
            paymentMethod: payload.paymentMethod,
            paymentStatus: payload.paymentMethod === 'pay_on_pickup' ? 'unpaid' : 'pending_verification',
            status: 'pending',
            itemsCount: Math.max(1, payload.itemsCount),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (pickupCode) {
            orderDocData.pickupCode = pickupCode;
          }
          if (payload.deliveryAddress) {
            orderDocData.deliveryAddress = payload.deliveryAddress.slice(0, 240);
            orderDocData.deliveryInformation = payload.deliveryAddress.slice(0, 240);
          }
          if (payload.itemsSummary) {
            orderDocData.itemsSummary = payload.itemsSummary.slice(0, 390);
          }
          batch.set(doc(db, 'orders', id), orderDocData);

          // Real-time notification for the vendor/seller in Firestore (deterministic ID matches Cloud Function)
          if (payload.vendorUid) {
            const vendorSourceEventId = `order_created_${id}`;
            const vendorNotifId = await makeDeterministicNotifId(payload.vendorUid, vendorSourceEventId);
            batch.set(doc(db, 'notifications', vendorNotifId), {
              id: vendorNotifId,
              userId: payload.vendorUid,
              type: 'order_new',
              category: 'orders',
              title: `New Order #${id.slice(-6).toUpperCase()} Received!`.slice(0, 120),
              body: `${payload.customerName} ordered from ${payload.storeName}. Total: ${formatNaira(payload.totalKobo)}. Payment: ${order.paymentStatus.replace('_', ' ')}.`.slice(0, 300),
              actionUrl: '/sell?tab=orders',
              sourceEventId: vendorSourceEventId.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            });
          }

          // Real-time notification for the buyer in Firestore
          const buyerSourceEventId = `order_buyer_created_${id}`;
          const buyerNotifId = await makeDeterministicNotifId(firebaseUser.uid, buyerSourceEventId);
          batch.set(doc(db, 'notifications', buyerNotifId), {
            id: buyerNotifId,
            userId: firebaseUser.uid,
            type: 'order_received',
            category: 'orders',
            title: `Order #${id.slice(-6).toUpperCase()} placed`.slice(0, 120),
            body: `Waiting for ${payload.storeName} to confirm. Payment: ${order.paymentStatus.replace('_', ' ')}.`.slice(0, 300),
            actionUrl: '/orders',
            sourceEventId: buyerSourceEventId.slice(0, 160),
            read: false,
            createdAt: serverTimestamp(),
          });

          await batch.commit();
        } catch (err) {
          console.warn('Order saved locally for preview because store/owner is seed-only:', err);
        }
      }

      const cartSnapshot = [...cart];
      setOrders((prev) => [order, ...prev.filter((o) => o.id !== id)]);
      setCart([]);

      // Attribute order sales to actively promoted products in cart
      if (cartSnapshot.length > 0) {
        const promoSalesMap = new Map<string, { qty: number; revenueKobo: number }>();
        for (const item of cartSnapshot) {
          const prod = products.find((p) => p.id === item.productId);
          if (prod && prod.activePromotionId && isProductActivelyPromoted(prod)) {
            const existing = promoSalesMap.get(prod.activePromotionId) || { qty: 0, revenueKobo: 0 };
            promoSalesMap.set(prod.activePromotionId, {
              qty: existing.qty + Math.max(1, item.quantity),
              revenueKobo: existing.revenueKobo + Math.max(0, item.priceKobo * item.quantity),
            });
          }
        }
        if (promoSalesMap.size > 0) {
          if (firebaseUser && firebaseUser.emailVerified && !isDemoMode) {
            promoSalesMap.forEach((delta, promoId) => {
              void updateDoc(doc(db, 'promotions', promoId), {
                salesCount: increment(delta.qty),
                salesRevenueKobo: increment(delta.revenueKobo),
              }).catch(() => {});
            });
          } else {
            setPromotions((prev) =>
              prev.map((p) => {
                const delta = promoSalesMap.get(p.id);
                if (!delta) return p;
                return {
                  ...p,
                  salesCount: (p.salesCount || 0) + delta.qty,
                  salesRevenueKobo: (p.salesRevenueKobo || 0) + delta.revenueKobo,
                };
              })
            );
          }
        }
      }

      // Guarantee vendor receives notification in local state as well
      const vendorNotif: AppNotification = {
        id: createSafeId('notif'),
        userId: payload.vendorUid,
        type: 'order_new',
        category: 'orders',
        title: `🚨 New Order #${id.slice(-6).toUpperCase()}`,
        body: `New order from ${payload.customerName} for ${payload.storeName}! Total: ${formatNaira(payload.totalKobo)}. Review order in Seller Hub.`,
        actionUrl: '/sell?tab=orders',
        read: false,
        createdAt: now,
      };

      const buyerNotif: AppNotification = {
        id: createSafeId('notif'),
        userId: buyerUid,
        type: 'order_received',
        category: 'orders',
        title: `Order #${id.slice(-6).toUpperCase()} placed`,
        body: `Order submitted to ${order.storeName}. Total: ${formatNaira(payload.totalKobo)}. Payment: ${order.paymentStatus.replace('_', ' ')}.`,
        actionUrl: '/orders',
        read: false,
        createdAt: now,
      };

      if (isDemoMode || payload.vendorUid === buyerUid) {
        setNotifications((prev) => [
          vendorNotif,
          buyerNotif,
          ...prev.filter((n) => n.id !== vendorNotif.id && n.id !== buyerNotif.id),
        ]);
      } else if (!firebaseUser) {
        setNotifications((prev) => [
          buyerNotif,
          ...prev.filter((n) => n.id !== buyerNotif.id),
        ]);
      }

      pushToast(
        'Order Placed!',
        `Order #${id.slice(-6).toUpperCase()} recorded (${formatNaira(payload.totalKobo)}). Seller has been notified.`,
        'success'
      );

      return order;
    },
    [cart, firebaseUser, isDemoMode, products, profile, pushToast]
  );

  const verifyPaymentSimulation = useCallback(
    async (orderId: string, reference: string, expectedAmountKobo: number): Promise<boolean> => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return false;
      if (expectedAmountKobo !== order.totalKobo) {
        pushToast('Verification failed', 'Amount mismatch against backend order total.', 'error');
        return false;
      }

      if (firebaseUser && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'orders', orderId), {
            paymentStatus: 'verified',
            status: 'accepted',
            updatedAt: serverTimestamp(),
          });

          const payId = createSafeId('pay');
          batch.set(doc(db, 'payments', payId), {
            id: payId,
            orderId,
            buyerUid: firebaseUser.uid,
            vendorUid: order.vendorUid,
            reference,
            provider: 'flutterwave',
            amountKobo: order.totalKobo,
            status: 'verified',
            createdAt: serverTimestamp(),
          });

          const txId = createSafeId('tx');
          batch.set(doc(db, 'transactions', txId), {
            id: txId,
            orderId,
            vendorUid: order.vendorUid,
            buyerUid: firebaseUser.uid,
            amountKobo: order.totalKobo,
            type: 'order',
            status: 'settled',
            createdAt: serverTimestamp(),
          });

          const buyerPaidEventId = `order_paid_${orderId}`;
          const buyerNotifId = await makeDeterministicNotifId(firebaseUser.uid, buyerPaidEventId);
          batch.set(doc(db, 'notifications', buyerNotifId), {
            id: buyerNotifId,
            userId: firebaseUser.uid,
            type: 'payment_verified',
            category: 'orders',
            title: `Payment verified for #${orderId.slice(-6).toUpperCase()}`.slice(0, 120),
            body: `Flutterwave payment of ${formatNaira(order.totalKobo)} verified successfully.`.slice(0, 300),
            actionUrl: '/orders',
            sourceEventId: buyerPaidEventId.slice(0, 160),
            read: false,
            createdAt: serverTimestamp(),
          });

          const vendorPaidEventId = `order_paid_seller_${orderId}`;
          const vendorNotifId = await makeDeterministicNotifId(order.vendorUid, vendorPaidEventId);
          batch.set(doc(db, 'notifications', vendorNotifId), {
            id: vendorNotifId,
            userId: order.vendorUid,
            type: 'order_paid',
            category: 'orders',
            title: `Payment Received: Order #${orderId.slice(-6).toUpperCase()}`.slice(0, 120),
            body: `${formatNaira(order.totalKobo)} confirmed via Flutterwave! Order has been auto-accepted.`.slice(0, 300),
            actionUrl: '/sell?tab=orders',
            sourceEventId: vendorPaidEventId.slice(0, 160),
            read: false,
            createdAt: serverTimestamp(),
          });

          await batch.commit();
        } catch (err) {
          console.warn('Backend payment verification write notice:', err);
        }
      }

      const now = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, paymentStatus: 'verified', status: 'accepted', updatedAt: now } : o))
      );

      const vendorPaidNotif: AppNotification = {
        id: createSafeId('notif'),
        userId: order.vendorUid,
        type: 'order_paid',
        category: 'orders',
        title: `💰 Payment Received: #${orderId.slice(-6).toUpperCase()}`,
        body: `Customer paid ${formatNaira(order.totalKobo)} via Flutterwave. Start processing order!`,
        actionUrl: '/sell?tab=orders',
        read: false,
        createdAt: now,
      };

      const buyerPaidNotif: AppNotification = {
        id: createSafeId('notif'),
        userId: order.buyerUid,
        type: 'payment_verified',
        category: 'orders',
        title: `Payment Verified: #${orderId.slice(-6).toUpperCase()}`,
        body: `Your payment of ${formatNaira(order.totalKobo)} was verified. Order is now accepted.`,
        actionUrl: '/orders',
        read: false,
        createdAt: now,
      };

      setNotifications((prev) => [vendorPaidNotif, buyerPaidNotif, ...prev]);
      pushToast('Payment Verified! 🎉', `${formatNaira(order.totalKobo)} verified via Flutterwave. Seller notified.`, 'success');
      return true;
    },
    [firebaseUser, isDemoMode, orders, pushToast]
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus) => {
      const order = orders.find((o) => o.id === orderId);
      if (firebaseUser && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'orders', orderId), { status, updatedAt: serverTimestamp() });

          if (order && order.buyerUid && order.buyerUid !== firebaseUser.uid) {
            const statusEventId = `order_status_${orderId}_${status}`;
            const notifId = await makeDeterministicNotifId(order.buyerUid, statusEventId);
            batch.set(doc(db, 'notifications', notifId), {
              id: notifId,
              userId: order.buyerUid,
              type: `order_${status}`.slice(0, 64),
              category: 'orders',
              title: `Order #${orderId.slice(-6).toUpperCase()} ${status}`.slice(0, 120),
              body: `Your order from ${order.storeName} is now marked as "${status}".`.slice(0, 300),
              actionUrl: '/orders',
              sourceEventId: statusEventId.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (err) {
          console.warn('Order status updated in local state only:', err);
        }
      }
      const now = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status, updatedAt: now } : o))
      );
      if (isDemoMode) {
        setNotifications((prev) => [
          {
            id: createSafeId('notif'),
            userId: profile?.uid || 'buyer_demo',
            type: `order_${status}`,
            category: 'orders',
            title: `Order #${orderId.slice(-6).toUpperCase()} ${status}`,
            body: `Demo update: order status changed to ${status}.`,
            actionUrl: '/orders',
            read: false,
            createdAt: now,
          },
          ...prev,
        ]);
      }
      pushToast('Order updated', `Status set to ${status}.`, 'success');
    },
    [firebaseUser, isDemoMode, orders, profile?.uid, pushToast]
  );

  const deleteOrder = useCallback(
    async (orderId: string): Promise<boolean> => {
      const targetIndex = orders.findIndex((o) => o.id === orderId);
      const target = targetIndex >= 0 ? orders[targetIndex] : null;
      if (!target) return false;

      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      if (firebaseUser && !isDemoMode) {
        try {
          await deleteDoc(doc(db, 'orders', orderId));
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code !== 'not-found') {
            console.warn('Could not delete order:', err);
            setOrders((prev) => {
              if (prev.some((o) => o.id === orderId)) return prev;
              const next = [...prev];
              next.splice(Math.min(targetIndex, next.length), 0, target);
              return next;
            });
            pushToast(
              'Could not delete order',
              err instanceof Error ? err.message : 'Please check your connection and try again.',
              'error'
            );
            return false;
          }
        }
      }
      pushToast('Order deleted', `Order #${orderId.slice(-6).toUpperCase()} has been removed.`, 'info');
      return true;
    },
    [firebaseUser, isDemoMode, orders, pushToast]
  );

  const createBooking = useCallback(
    async (
      payload: Omit<Booking, 'id' | 'buyerUid' | 'createdAt' | 'updatedAt' | 'status' | 'paymentStatus'>
    ): Promise<Booking> => {
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {}
      }

      const id = createSafeId('bkg');
      const now = new Date().toISOString();
      const buyerUid = firebaseUser?.uid || profile?.uid || 'guest_buyer';
      const booking: Booking = {
        ...payload,
        id,
        buyerUid,
        status: 'requested',
        paymentStatus: 'unpaid',
        createdAt: now,
        updatedAt: now,
      };

      if (firebaseUser && firebaseUser.emailVerified && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          const bookingDocData: Record<string, unknown> = {
            id,
            buyerUid: firebaseUser.uid,
            vendorUid: payload.vendorUid,
            storeId: payload.storeId,
            serviceId: payload.serviceId,
            serviceTitle: payload.serviceTitle.slice(0, 120),
            providerName: payload.providerName.slice(0, 100),
            customerName: payload.customerName.slice(0, 100),
            customerPhone: payload.customerPhone.slice(0, 32),
            appointmentSlot: payload.appointmentSlot.slice(0, 80),
            priceKobo: payload.priceKobo,
            paymentStatus: 'unpaid',
            status: 'requested',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (payload.note) {
            bookingDocData.note = payload.note.slice(0, 280);
          }
          batch.set(doc(db, 'bookings', id), bookingDocData);

          // Real-time notification for the vendor in Firestore
          if (payload.vendorUid) {
            const vendorBookingEventId = `booking_created_${id}`;
            const vendorNotifId = await makeDeterministicNotifId(payload.vendorUid, vendorBookingEventId);
            batch.set(doc(db, 'notifications', vendorNotifId), {
              id: vendorNotifId,
              userId: payload.vendorUid,
              type: 'booking_requested',
              category: 'bookings',
              title: `New booking: ${payload.serviceTitle}`.slice(0, 120),
              body: `${payload.customerName} requested a booking for ${payload.appointmentSlot}.`.slice(0, 300),
              actionUrl: '/sell',
              sourceEventId: vendorBookingEventId.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            });
          }

          // Real-time notification for the buyer in Firestore
          const buyerBookingEventId = `booking_buyer_created_${id}`;
          const buyerNotifId = await makeDeterministicNotifId(firebaseUser.uid, buyerBookingEventId);
          batch.set(doc(db, 'notifications', buyerNotifId), {
            id: buyerNotifId,
            userId: firebaseUser.uid,
            type: 'booking_requested',
            category: 'bookings',
            title: `Booking requested: ${payload.serviceTitle}`.slice(0, 120),
            body: `Sent to ${payload.providerName} for ${payload.appointmentSlot}.`.slice(0, 300),
            actionUrl: '/bookings',
            sourceEventId: buyerBookingEventId.slice(0, 160),
            read: false,
            createdAt: serverTimestamp(),
          });

          await batch.commit();
        } catch (err) {
          console.warn('Booking stored locally because seed provider is preview-only:', err);
        }
      }
      setBookings((prev) => [booking, ...prev.filter((b) => b.id !== id)]);
      setNotifications((prev) => [
        {
          id: createSafeId('notif'),
          userId: buyerUid,
          type: 'booking_requested',
          category: 'bookings',
          title: `Booking requested: ${booking.serviceTitle}`,
          body: `Sent to ${booking.providerName} for ${booking.appointmentSlot}.`,
          actionUrl: '/bookings',
          read: false,
          createdAt: now,
        },
        ...prev,
      ]);
      pushToast('Booking requested', `Sent to ${booking.providerName}.`, 'success');
      return booking;
    },
    [firebaseUser, isDemoMode, profile, pushToast]
  );

  const updateBookingStatus = useCallback(
    async (bookingId: string, status: BookingStatus) => {
      const booking = bookings.find((b) => b.id === bookingId);
      if (firebaseUser && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'bookings', bookingId), { status, updatedAt: serverTimestamp() });
          if (booking && booking.buyerUid && booking.buyerUid !== firebaseUser.uid) {
            const bookingStatusEventId = `booking_status_${bookingId}_${status}`;
            const notifId = await makeDeterministicNotifId(booking.buyerUid, bookingStatusEventId);
            batch.set(doc(db, 'notifications', notifId), {
              id: notifId,
              userId: booking.buyerUid,
              type: `booking_${status}`.slice(0, 64),
              category: 'bookings',
              title: `Booking ${status}: ${booking.serviceTitle}`.slice(0, 120),
              body: `Your booking with ${booking.providerName} is now "${status}".`.slice(0, 300),
              actionUrl: '/bookings',
              sourceEventId: bookingStatusEventId.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (err) {
          console.warn('Booking status updated locally:', err);
        }
      }
      const now = new Date().toISOString();
      setBookings((prev) =>
        prev.map((b) => (b.id === bookingId ? { ...b, status, updatedAt: now } : b))
      );
      if (isDemoMode) {
        setNotifications((prev) => [
          {
            id: createSafeId('notif'),
            userId: profile?.uid || 'buyer_demo',
            type: `booking_${status}`,
            category: 'bookings',
            title: `Booking ${status}`,
            body: `Demo update: booking status changed to ${status}.`,
            actionUrl: '/bookings',
            read: false,
            createdAt: now,
          },
          ...prev,
        ]);
      }
      pushToast('Booking updated', `Status set to ${status}.`, 'success');
    },
    [bookings, firebaseUser, isDemoMode, profile?.uid, pushToast]
  );

  // Vendor Onboarding & Management
  const myApplication = useMemo(
    () =>
      profile
        ? vendorApplications.find((a) => a.applicantUid === profile.uid) ?? null
        : null,
    [profile, vendorApplications]
  );

  const myStore = useMemo(() => {
    if (!profile) return null;
    if (profile.storeId) {
      const byId = stores.find((s) => s.id === profile.storeId);
      if (byId) return byId;
    }
    return stores.find((s) => s.ownerUid === profile.uid) ?? null;
  }, [profile, stores]);

  const submitVendorApplication = useCallback(
    async (input: {
      applicationId?: string;
      fullName: string;
      businessName: string;
      vendorType: VendorType;
      description: string;
      category: string;
      contactPhone: string;
      contactEmail: string;
      location: string;
      address?: string;
      offerings?: string;
      cacNumber?: string;
      evidenceFiles?: VendorEvidenceFile[];
      kycNote?: string;
      asDraft?: boolean;
    }): Promise<VendorApplication | null> => {
      if (!profile || !firebaseUser) {
        pushToast('Sign in required', 'Create or sign in to an account before applying.', 'warning');
        return null;
      }
      const asDraft = Boolean(input.asDraft);
      if (!asDraft && !firebaseUser.emailVerified) {
        pushToast(
          'Email verification required',
          'Please verify your email address before submitting your vendor application.',
          'warning'
        );
        return null;
      }

      const existing = input.applicationId
        ? vendorApplications.find((a) => a.id === input.applicationId && a.applicantUid === profile.uid)
        : null;
      const canUpdateExisting =
        existing && ['draft', 'more_info_required', 'rejected'].includes(existing.status);

      const id = canUpdateExisting ? existing.id : input.applicationId || createSafeId('app');
      const now = new Date().toISOString();
      const targetStatus: VendorApplicationStatus = asDraft ? 'draft' : 'pending';

      const payload: Record<string, unknown> = {
        userId: profile.uid,
        fullName: input.fullName.trim().slice(0, 100),
        businessName: input.businessName.trim().slice(0, 100),
        vendorType: input.vendorType,
        description: input.description.trim().slice(0, 600),
        category: input.category.trim().slice(0, 60),
        contactPhone: input.contactPhone.trim().slice(0, 32),
        phoneNumber: input.contactPhone.trim().slice(0, 32),
        contactEmail: (firebaseUser.email || input.contactEmail).trim().slice(0, 160),
        email: (firebaseUser.email || input.contactEmail).trim().slice(0, 160),
        location: input.location.trim().slice(0, 120),
        address: (input.address || '').trim().slice(0, 240),
        offerings: (input.offerings || '').trim().slice(0, 500),
        cacNumber:
          input.vendorType === 'registered_business'
            ? (input.cacNumber || '').trim().slice(0, 40)
            : '',
        evidenceFiles: (input.evidenceFiles || []).slice(0, 5),
        kycNote: (input.kycNote || '').trim().slice(0, 240),
        status: targetStatus,
        updatedAt: serverTimestamp(),
      };
      if (!asDraft) {
        payload.submittedAt = serverTimestamp();
      }

      if (!isDemoMode) {
        try {
          if (canUpdateExisting) {
            await updateDoc(doc(db, 'vendorApplications', id), payload);
          } else {
            await setDoc(doc(db, 'vendorApplications', id), {
              id,
              applicantUid: profile.uid,
              ...payload,
              createdAt: serverTimestamp(),
            });
          }
        } catch (err) {
          pushToast(
            asDraft ? 'Could not save draft' : 'Could not submit application',
            err instanceof Error ? err.message : 'Please review your details and try again.',
            'error'
          );
          handleFirestoreError(
            err,
            canUpdateExisting ? OperationType.UPDATE : OperationType.CREATE,
            `vendorApplications/${id}`
          );
        }
      }

      const localApp: VendorApplication = {
        id,
        applicantUid: profile.uid,
        userId: profile.uid,
        fullName: String(payload.fullName),
        businessName: String(payload.businessName),
        vendorType: input.vendorType,
        description: String(payload.description),
        category: String(payload.category),
        contactPhone: String(payload.contactPhone),
        phoneNumber: String(payload.phoneNumber),
        contactEmail: String(payload.contactEmail),
        email: String(payload.email),
        location: String(payload.location),
        address: String(payload.address || '') || undefined,
        offerings: String(payload.offerings || '') || undefined,
        cacNumber: String(payload.cacNumber || '') || undefined,
        evidenceFiles: (input.evidenceFiles || []).slice(0, 5),
        kycNote: String(payload.kycNote || '') || undefined,
        status: targetStatus,
        rejectionReason: existing?.rejectionReason,
        infoRequestNote: existing?.infoRequestNote,
        reviewNote: existing?.reviewNote,
        submittedAt: asDraft ? existing?.submittedAt : now,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      setVendorApplications((prev) => {
        const exists = prev.some((a) => a.id === id);
        return exists ? prev.map((a) => (a.id === id ? localApp : a)) : [localApp, ...prev];
      });
      setProfile({ ...profile, vendorStatus: targetStatus, updatedAt: now });
      pushToast(
        asDraft ? 'Draft saved' : canUpdateExisting ? 'Application resubmitted' : 'Application submitted',
        asDraft
          ? 'You can continue editing anytime before submitting.'
          : 'Awaiting admin review. Public listings stay locked until approved.',
        'success'
      );
      return localApp;
    },
    [firebaseUser, isDemoMode, profile, pushToast, vendorApplications]
  );

  const recordDirectSale = useCallback(
    async (input: {
      productId: string;
      quantity: number;
      amountNaira: number;
      buyerName?: string;
      buyerPhone?: string;
      markSoldOut?: boolean;
    }): Promise<boolean> => {
      if (!profile || !myStore || profile.vendorStatus !== 'approved' || myStore.status !== 'active') {
        pushToast('Active store required', 'Only approved, active stores can record sales.', 'error');
        return false;
      }
      const product = products.find((p) => p.id === input.productId && p.storeId === myStore.id);
      if (!product) {
        pushToast('Product not found', 'Select one of your active store products.', 'error');
        return false;
      }
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email address before recording sales.', 'error');
        return false;
      }

      const qty = Math.max(1, Math.min(500, Math.round(Number(input.quantity) || 1)));
      const amountKobo = Math.max(0, Math.round(Number(input.amountNaira || 0) * 100));
      if (!Number.isFinite(amountKobo) || amountKobo <= 0) {
        pushToast('Invalid sale amount', 'Enter the amount sold in Naira (greater than ₦0).', 'warning');
        return false;
      }

      const now = new Date().toISOString();
      const orderId = createSafeId('ord');
      const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile.uid;
      const cleanBuyerName = (input.buyerName || '').trim().slice(0, 100) || 'Direct Buyer';
      const rawPhone = (input.buyerPhone || myStore.whatsappPhone || myStore.contactPhone || '0000000000').trim();
      const cleanPhone = (rawPhone.length >= 7 ? rawPhone : '0000000000').slice(0, 32);
      const summary = `${qty}× ${product.title}${cleanBuyerName !== 'Direct Buyer' ? ` (${cleanBuyerName})` : ''}`.slice(0, 390);
      const nextStock = input.markSoldOut ? 0 : Math.max(0, product.stock - qty);

      const newOrder: Order = {
        id: orderId,
        buyerUid: 'direct_buyer',
        vendorUid: activeUid,
        storeId: myStore.id,
        storeName: myStore.name,
        fulfillment: 'pickup',
        customerName: cleanBuyerName,
        customerPhone: cleanPhone,
        subtotalKobo: amountKobo,
        deliveryFeeKobo: 0,
        totalKobo: amountKobo,
        paymentMethod: 'pay_on_pickup',
        paymentStatus: 'verified',
        status: 'completed',
        itemsCount: qty,
        itemsSummary: summary,
        source: 'direct_sale',
        createdAt: now,
        updatedAt: now,
      };

      const matchingPromo = promotions.find(
        (p) =>
          p.vendorUid === activeUid &&
          (p.id === product.activePromotionId || p.productId === product.id) &&
          p.status === 'active'
      );

      if (firebaseUser && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'orders', orderId), {
            id: orderId,
            buyerUid: 'direct_buyer',
            vendorUid: firebaseUser.uid,
            storeId: myStore.id,
            storeName: myStore.name.slice(0, 100),
            fulfillment: 'pickup',
            customerName: cleanBuyerName,
            customerPhone: cleanPhone,
            subtotalKobo: amountKobo,
            deliveryFeeKobo: 0,
            totalKobo: amountKobo,
            paymentMethod: 'pay_on_pickup',
            paymentStatus: 'verified',
            status: 'completed',
            itemsCount: qty,
            itemsSummary: summary,
            source: 'direct_sale',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'products', product.id), {
            stock: nextStock,
            updatedAt: serverTimestamp(),
          });
          if (matchingPromo) {
            const safePromoQty = Math.min(50, qty);
            batch.update(doc(db, 'promotions', matchingPromo.id), {
              salesCount: increment(safePromoQty),
              salesRevenueKobo: increment(amountKobo),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } catch (err) {
          console.warn('Could not record direct sale:', err);
          pushToast(
            'Could not record sale',
            err instanceof Error ? err.message : 'Please check your details and try again.',
            'error'
          );
          return false;
        }
      }

      setOrders((prev) => [newOrder, ...prev]);
      publicProductsRef.current = publicProductsRef.current.map((p) =>
        p.id === product.id ? { ...p, stock: nextStock, updatedAt: now } : p
      );
      ownedProductsRef.current = ownedProductsRef.current.map((p) =>
        p.id === product.id ? { ...p, stock: nextStock, updatedAt: now } : p
      );
      syncProductsFromRefs();
      if (matchingPromo) {
        const safePromoQty = Math.min(50, qty);
        setPromotions((prev) =>
          prev.map((p) =>
            p.id === matchingPromo.id
              ? {
                  ...p,
                  salesCount: (p.salesCount || 0) + safePromoQty,
                  salesRevenueKobo: (p.salesRevenueKobo || 0) + amountKobo,
                  updatedAt: now,
                }
              : p
          )
        );
      }

      pushToast(
        'Sale recorded',
        `${qty}× ${product.title} (${formatNaira(amountKobo)}) added to your order volume.`,
        'success'
      );
      return true;
    },
    [firebaseUser, isDemoMode, myStore, products, profile, promotions, pushToast, syncProductsFromRefs]
  );

  const addVendorProduct = useCallback(
    async (
      input: Omit<Product, 'id' | 'storeId' | 'ownerUid' | 'vendorName' | 'rating' | 'reviewCount' | 'createdAt' | 'updatedAt'>
    ): Promise<boolean> => {
      if (!profile || !myStore || profile.vendorStatus !== 'approved' || myStore.status !== 'active') {
        pushToast('Active verified store required', 'Only approved, active stores can publish listings.', 'error');
        return false;
      }
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore reload errors
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email address before publishing products.', 'error');
        return false;
      }

      const cleanTitle = input.title.trim().slice(0, 120);
      const cleanDesc = input.description.trim().slice(0, 1200);
      const cleanVendorName = myStore.name.trim().slice(0, 100);
      const cleanLocation = (input.location || myStore.location || 'Oye-Ekiti').trim().slice(0, 120);
      const cleanCategory = (input.category && input.category !== 'all' ? input.category : 'fashion').slice(0, 60);
      const priceKobo = Math.max(0, Math.round(Number(input.priceKobo) || 0));
      const stock = Math.min(100000, Math.max(0, Math.round(Number(input.stock) || 0)));

      if (cleanTitle.length < 2) {
        pushToast('Product title too short', 'Enter at least 2 characters for the product title.', 'error');
        return false;
      }
      if (cleanDesc.length < 5) {
        pushToast('Description too short', 'Enter at least 5 characters describing your product.', 'error');
        return false;
      }
      if (priceKobo <= 0) {
        pushToast('Invalid price', 'Enter a valid product price greater than ₦0.', 'error');
        return false;
      }

      const targetStatus = input.status || 'active';
      if (targetStatus === 'active') {
        const activeCount = products.filter(
          (p) => p.storeId === myStore.id && p.status === 'active'
        ).length;
        const effectiveAllowance = getEffectiveListingAllowance(myStore);
        if (activeCount >= effectiveAllowance) {
          pushToast(
            'Listing limit reached',
            `Your store allows up to ${effectiveAllowance} active products. Upgrade your listing package or pause an existing product.`,
            'warning'
          );
          return false;
        }
      }

      const id = createSafeId('prod');
      const now = new Date().toISOString();
      const { visualVariant, compareAtPriceKobo, imageUrl, gallery, ...rest } = input;
      const product: Product = {
        ...rest,
        id,
        storeId: myStore.id,
        ownerUid: profile.uid,
        vendorName: cleanVendorName,
        title: cleanTitle,
        description: cleanDesc,
        category: cleanCategory as Product['category'],
        priceKobo,
        stock,
        location: cleanLocation,
        rating: 0,
        reviewCount: 0,
        status: input.status || 'active',
        ...(visualVariant ? { visualVariant } : {}),
        createdAt: now,
        updatedAt: now,
      };

      if (firebaseUser && !isDemoMode) {
        const firestoreDoc: Record<string, unknown> = {
          id,
          storeId: myStore.id,
          ownerUid: firebaseUser.uid,
          vendorName: cleanVendorName,
          title: cleanTitle,
          description: cleanDesc,
          category: cleanCategory,
          priceKobo,
          stock,
          location: cleanLocation,
          rating: 0,
          reviewCount: 0,
          status: input.status || 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (typeof compareAtPriceKobo === 'number' && Number.isFinite(compareAtPriceKobo) && compareAtPriceKobo >= 0) {
          firestoreDoc.compareAtPriceKobo = Math.round(compareAtPriceKobo);
        }
        if (imageUrl && imageUrl.trim()) {
          firestoreDoc.imageUrl = imageUrl.trim().slice(0, 250000);
        }
        if (Array.isArray(gallery) && gallery.length > 0) {
          firestoreDoc.gallery = gallery.filter((g) => typeof g === 'string' && g.trim()).slice(0, 8);
        }

        try {
          await setDoc(doc(db, 'products', id), firestoreDoc);
        } catch (err) {
          console.warn('Failed to publish product:', err);
          pushToast(
            'Could not publish product',
            err instanceof Error ? err.message : 'Please check your details and try again.',
            'error'
          );
          return false;
        }
      }

      setProducts((prev) => [product, ...prev]);
      pushToast('Product listed', product.title, 'success');
      return true;
    },
    [firebaseUser, isDemoMode, myStore, products, profile, pushToast]
  );

  const updateVendorProduct = useCallback(
    async (productId: string, patch: Partial<Product>): Promise<boolean> => {
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email before updating products.', 'error');
        return false;
      }

      if (patch.status === 'active') {
        const existingProduct = products.find((p) => p.id === productId);
        if (existingProduct && existingProduct.status !== 'active' && myStore) {
          const activeCount = products.filter(
            (p) => p.storeId === myStore.id && p.status === 'active'
          ).length;
          const effectiveAllowance = getEffectiveListingAllowance(myStore);
          if (activeCount >= effectiveAllowance) {
            pushToast(
              'Listing limit reached',
              `Your store allows up to ${effectiveAllowance} active products. Upgrade your listing package or pause another product first.`,
              'warning'
            );
            return false;
          }
        }
      }

      const firestorePatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      const localPatch: Partial<Product> = {
        updatedAt: new Date().toISOString(),
      };

      if (patch.title !== undefined) {
        const t = patch.title.trim().slice(0, 120);
        if (t.length < 2) {
          pushToast('Product title too short', 'Enter at least 2 characters.', 'error');
          return false;
        }
        firestorePatch.title = t;
        localPatch.title = t;
      }
      if (patch.description !== undefined) {
        const d = patch.description.trim().slice(0, 1200);
        if (d.length < 5) {
          pushToast('Description too short', 'Enter at least 5 characters.', 'error');
          return false;
        }
        firestorePatch.description = d;
        localPatch.description = d;
      }
      if (patch.category !== undefined) {
        const c = (patch.category !== 'all' ? patch.category : 'fashion').slice(0, 60);
        firestorePatch.category = c;
        localPatch.category = c as Product['category'];
      }
      if (patch.priceKobo !== undefined) {
        const priceKobo = Math.max(0, Math.round(Number(patch.priceKobo) || 0));
        if (priceKobo <= 0) {
          pushToast('Invalid price', 'Price must be greater than ₦0.', 'error');
          return false;
        }
        firestorePatch.priceKobo = priceKobo;
        localPatch.priceKobo = priceKobo;
      }
      if (patch.stock !== undefined) {
        const stock = Math.min(100000, Math.max(0, Math.round(Number(patch.stock) || 0)));
        firestorePatch.stock = stock;
        localPatch.stock = stock;
      }
      if (patch.location !== undefined) {
        const loc = patch.location.trim().slice(0, 120);
        if (loc.length >= 2) {
          firestorePatch.location = loc;
          localPatch.location = loc;
        }
      }
      if (patch.status !== undefined) {
        firestorePatch.status = patch.status;
        localPatch.status = patch.status;
      }
      if (patch.imageUrl !== undefined) {
        const img = patch.imageUrl.trim().slice(0, 250000);
        firestorePatch.imageUrl = img;
        localPatch.imageUrl = img || undefined;
      }

      if (firebaseUser && !isDemoMode) {
        try {
          await updateDoc(doc(db, 'products', productId), firestorePatch);
        } catch (err) {
          console.warn('Failed to update product:', err);
          pushToast(
            'Could not update product',
            err instanceof Error ? err.message : 'Please check your store status and try again.',
            'error'
          );
          return false;
        }
      }

      setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, ...localPatch } : p)));
      pushToast('Product updated', localPatch.title, 'success');
      return true;
    },
    [firebaseUser, isDemoMode, myStore, products, pushToast]
  );

  const removeVendorProduct = useCallback(
    async (productId: string): Promise<boolean> => {
      if (firebaseUser && !isDemoMode) {
        try {
          await deleteDoc(doc(db, 'products', productId));
        } catch (err) {
          console.warn('Failed to delete product from Firestore:', err);
          pushToast('Could not delete product', 'Please try again shortly.', 'error');
          return false;
        }
      }
      publicProductsRef.current = publicProductsRef.current.filter((p) => p.id !== productId);
      ownedProductsRef.current = ownedProductsRef.current.filter((p) => p.id !== productId);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      pushToast('Product deleted', undefined, 'info');
      return true;
    },
    [firebaseUser, isDemoMode, pushToast]
  );

  const addVendorService = useCallback(
    async (
      input: Omit<Service, 'id' | 'storeId' | 'ownerUid' | 'providerName' | 'rating' | 'reviewCount' | 'createdAt' | 'updatedAt'>
    ): Promise<boolean> => {
      if (!profile || !myStore || profile.vendorStatus !== 'approved' || myStore.status !== 'active') {
        pushToast('Active verified store required', 'Only approved, active stores can publish services.', 'error');
        return false;
      }
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore reload errors
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email address before publishing services.', 'error');
        return false;
      }

      const cleanTitle = input.title.trim().slice(0, 120);
      const cleanDesc = input.description.trim().slice(0, 1200);
      const cleanProviderName = myStore.name.trim().slice(0, 100);
      const cleanLocation = (input.location || myStore.location || 'Oye-Ekiti').trim().slice(0, 120);
      const cleanCategory = (input.category && input.category !== 'all' ? input.category : 'beauty').slice(0, 60);
      const startingPriceKobo = Math.max(0, Math.round(Number(input.startingPriceKobo) || 0));
      const durationMinutes = Math.min(1440, Math.max(15, Math.round(Number(input.durationMinutes) || 60)));
      const cleanSlots = (input.availableSlots || [])
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);

      if (cleanTitle.length < 2) {
        pushToast('Service name too short', 'Enter at least 2 characters for the service name.', 'error');
        return false;
      }
      if (cleanDesc.length < 5) {
        pushToast('Description too short', 'Enter at least 5 characters describing your service.', 'error');
        return false;
      }
      if (startingPriceKobo <= 0) {
        pushToast('Invalid price', 'Enter a valid starting price greater than ₦0.', 'error');
        return false;
      }

      const id = createSafeId('srv');
      const now = new Date().toISOString();
      const { visualVariant, imageUrl, ...rest } = input;
      const service: Service = {
        ...rest,
        id,
        storeId: myStore.id,
        ownerUid: profile.uid,
        providerName: cleanProviderName,
        title: cleanTitle,
        description: cleanDesc,
        category: cleanCategory as Service['category'],
        startingPriceKobo,
        durationMinutes,
        location: cleanLocation,
        availableSlots: cleanSlots,
        rating: 0,
        reviewCount: 0,
        status: input.status || 'active',
        ...(visualVariant ? { visualVariant } : {}),
        createdAt: now,
        updatedAt: now,
      };

      if (firebaseUser && !isDemoMode) {
        const firestoreDoc: Record<string, unknown> = {
          id,
          storeId: myStore.id,
          ownerUid: firebaseUser.uid,
          providerName: cleanProviderName,
          title: cleanTitle,
          description: cleanDesc,
          category: cleanCategory,
          startingPriceKobo,
          durationMinutes,
          location: cleanLocation,
          availableSlots: cleanSlots,
          rating: 0,
          reviewCount: 0,
          status: input.status || 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (imageUrl && imageUrl.trim()) {
          firestoreDoc.imageUrl = imageUrl.trim().slice(0, 250000);
        }

        try {
          await setDoc(doc(db, 'services', id), firestoreDoc);
        } catch (err) {
          console.warn('Failed to publish service:', err);
          pushToast(
            'Could not publish service',
            err instanceof Error ? err.message : 'Please check your details and try again.',
            'error'
          );
          return false;
        }
      }

      setServices((prev) => [service, ...prev]);
      pushToast('Service listed', service.title, 'success');
      return true;
    },
    [firebaseUser, isDemoMode, myStore, profile, pushToast]
  );

  const updateVendorService = useCallback(
    async (serviceId: string, patch: Partial<Service>): Promise<boolean> => {
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email before updating services.', 'error');
        return false;
      }

      const firestorePatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      const localPatch: Partial<Service> = {
        updatedAt: new Date().toISOString(),
      };

      if (patch.title !== undefined) {
        const t = patch.title.trim().slice(0, 120);
        if (t.length < 2) {
          pushToast('Service name too short', 'Enter at least 2 characters.', 'error');
          return false;
        }
        firestorePatch.title = t;
        localPatch.title = t;
      }
      if (patch.description !== undefined) {
        const d = patch.description.trim().slice(0, 1200);
        if (d.length < 5) {
          pushToast('Description too short', 'Enter at least 5 characters.', 'error');
          return false;
        }
        firestorePatch.description = d;
        localPatch.description = d;
      }
      if (patch.category !== undefined) {
        const c = (patch.category !== 'all' ? patch.category : 'beauty').slice(0, 60);
        firestorePatch.category = c;
        localPatch.category = c as Service['category'];
      }
      if (patch.startingPriceKobo !== undefined) {
        const priceKobo = Math.max(0, Math.round(Number(patch.startingPriceKobo) || 0));
        if (priceKobo <= 0) {
          pushToast('Invalid price', 'Starting price must be greater than ₦0.', 'error');
          return false;
        }
        firestorePatch.startingPriceKobo = priceKobo;
        localPatch.startingPriceKobo = priceKobo;
      }
      if (patch.durationMinutes !== undefined) {
        const dur = Math.min(1440, Math.max(15, Math.round(Number(patch.durationMinutes) || 60)));
        firestorePatch.durationMinutes = dur;
        localPatch.durationMinutes = dur;
      }
      if (patch.availableSlots !== undefined) {
        const slots = patch.availableSlots.map((s) => s.trim()).filter(Boolean).slice(0, 20);
        firestorePatch.availableSlots = slots;
        localPatch.availableSlots = slots;
      }
      if (patch.location !== undefined) {
        const loc = patch.location.trim().slice(0, 120);
        if (loc.length >= 2) {
          firestorePatch.location = loc;
          localPatch.location = loc;
        }
      }
      if (patch.status !== undefined) {
        firestorePatch.status = patch.status;
        localPatch.status = patch.status;
      }
      if (patch.imageUrl !== undefined) {
        const img = patch.imageUrl.trim().slice(0, 250000);
        firestorePatch.imageUrl = img;
        localPatch.imageUrl = img || undefined;
      }

      if (firebaseUser && !isDemoMode) {
        try {
          await updateDoc(doc(db, 'services', serviceId), firestorePatch);
        } catch (err) {
          console.warn('Failed to update service:', err);
          pushToast(
            'Could not update service',
            err instanceof Error ? err.message : 'Please check your store status and try again.',
            'error'
          );
          return false;
        }
      }

      setServices((prev) => prev.map((s) => (s.id === serviceId ? { ...s, ...localPatch } : s)));
      pushToast('Service updated', localPatch.title, 'success');
      return true;
    },
    [firebaseUser, isDemoMode, pushToast]
  );

  const removeVendorService = useCallback(
    async (serviceId: string): Promise<boolean> => {
      if (firebaseUser && !isDemoMode) {
        try {
          await deleteDoc(doc(db, 'services', serviceId));
        } catch (err) {
          console.warn('Failed to delete service from Firestore:', err);
          pushToast('Could not delete service', 'Please try again shortly.', 'error');
          return false;
        }
      }
      publicServicesRef.current = publicServicesRef.current.filter((s) => s.id !== serviceId);
      ownedServicesRef.current = ownedServicesRef.current.filter((s) => s.id !== serviceId);
      setServices((prev) => prev.filter((s) => s.id !== serviceId));
      pushToast('Service deleted', undefined, 'info');
      return true;
    },
    [firebaseUser, isDemoMode, pushToast]
  );

  const updateStoreSettings = useCallback(
    async (patch: Partial<Store>): Promise<boolean> => {
      if (!myStore) return false;
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email before updating store settings.', 'error');
        return false;
      }

      const imagePattern = /^(https?:\/\/.+|data:image\/(jpeg|png|webp);base64,.+)$/;
      const cleanPatch: Partial<Store> = {};
      const firestorePatch: Record<string, unknown> = {};

      if (patch.name !== undefined) {
        const cleanName = patch.name.trim().slice(0, 100);
        if (cleanName.length < 2) {
          pushToast('Invalid store name', 'Store name must be at least 2 characters.', 'error');
          return false;
        }
        cleanPatch.name = cleanName;
        firestorePatch.name = cleanName;
      }
      if (patch.category !== undefined) {
        const cleanCat = patch.category.trim().slice(0, 60);
        if (cleanCat.length < 2) {
          pushToast('Invalid category', 'Please choose a store category.', 'error');
          return false;
        }
        cleanPatch.category = cleanCat;
        firestorePatch.category = cleanCat;
      }
      if (patch.location !== undefined) {
        const cleanLoc = patch.location.trim().slice(0, 120);
        if (cleanLoc.length < 2) {
          pushToast('Invalid location', 'Please select an operating location.', 'error');
          return false;
        }
        cleanPatch.location = cleanLoc;
        firestorePatch.location = cleanLoc;
      }
      if (patch.tagline !== undefined) {
        const cleanTagline = patch.tagline.trim().slice(0, 120);
        cleanPatch.tagline = cleanTagline;
        firestorePatch.tagline = cleanTagline;
      }
      if (patch.description !== undefined) {
        const cleanDesc = patch.description.trim().slice(0, 600);
        cleanPatch.description = cleanDesc;
        firestorePatch.description = cleanDesc;
      }
      if (patch.address !== undefined) {
        const cleanAddress = patch.address.trim().slice(0, 240);
        cleanPatch.address = cleanAddress;
        firestorePatch.address = cleanAddress;
      }
      if (patch.businessHours !== undefined) {
        const cleanHours = patch.businessHours.trim().slice(0, 120);
        cleanPatch.businessHours = cleanHours;
        firestorePatch.businessHours = cleanHours;
      }
      if (patch.contactPhone !== undefined) {
        const cleanPhone = patch.contactPhone.trim().slice(0, 32);
        cleanPatch.contactPhone = cleanPhone;
        firestorePatch.contactPhone = cleanPhone;
      }
      if (patch.contactEmail !== undefined) {
        const cleanEmail = patch.contactEmail.trim().slice(0, 160);
        cleanPatch.contactEmail = cleanEmail;
        firestorePatch.contactEmail = cleanEmail;
      }
      if (patch.socialHandle !== undefined) {
        const cleanSocial = patch.socialHandle.trim().slice(0, 120);
        cleanPatch.socialHandle = cleanSocial;
        firestorePatch.socialHandle = cleanSocial;
      }
      if (patch.enableWhatsAppContact !== undefined) {
        const wantsEnabled = Boolean(patch.enableWhatsAppContact);
        const candidateWa = (
          patch.whatsappPhone !== undefined ? patch.whatsappPhone : myStore.whatsappPhone || ''
        ).trim();
        if (wantsEnabled && !isValidWhatsAppNumber(candidateWa)) {
          pushToast(
            'WhatsApp number required',
            'Add a valid WhatsApp number before enabling direct WhatsApp contact.',
            'error'
          );
          return false;
        }
        cleanPatch.enableWhatsAppContact = wantsEnabled;
        firestorePatch.enableWhatsAppContact = wantsEnabled;
      }
      if (patch.whatsappPhone !== undefined) {
        const rawWa = patch.whatsappPhone.trim();
        if (rawWa && !isValidWhatsAppNumber(rawWa)) {
          pushToast(
            'Invalid WhatsApp number',
            'Enter a valid Nigerian or international phone number (e.g., 0803 123 4567).',
            'error'
          );
          return false;
        }
        const normalizedWa = rawWa ? cleanWhatsAppNumber(rawWa) : '';
        cleanPatch.whatsappPhone = normalizedWa;
        firestorePatch.whatsappPhone = normalizedWa;
      }
      if (patch.logoUrl !== undefined) {
        const cleanLogo = patch.logoUrl.trim();
        if (cleanLogo && (cleanLogo.length > 250000 || !imagePattern.test(cleanLogo))) {
          pushToast('Invalid store picture', 'Use a JPG/PNG/WebP upload or valid http(s) image URL.', 'error');
          return false;
        }
        cleanPatch.logoUrl = cleanLogo;
        firestorePatch.logoUrl = cleanLogo;
      }
      if (patch.bannerUrl !== undefined) {
        const cleanBanner = patch.bannerUrl.trim();
        if (cleanBanner && (cleanBanner.length > 250000 || !imagePattern.test(cleanBanner))) {
          pushToast('Invalid store cover banner', 'Use a JPG/PNG/WebP upload or valid http(s) image URL.', 'error');
          return false;
        }
        cleanPatch.bannerUrl = cleanBanner;
        firestorePatch.bannerUrl = cleanBanner;
      }

      const now = new Date().toISOString();
      if (firebaseUser && !isDemoMode) {
        try {
          await updateDoc(doc(db, 'stores', myStore.id), {
            ...firestorePatch,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('Could not update store settings:', err);
          pushToast(
            'Could not save store settings',
            err instanceof Error ? err.message : 'Please try again.',
            'error'
          );
          return false;
        }
      }

      const applyStorePatch = (list: Store[]) =>
        list.map((s) => (s.id === myStore.id ? { ...s, ...cleanPatch, updatedAt: now } : s));
      ownedStoresRef.current = applyStorePatch(ownedStoresRef.current);
      publicStoresRef.current = applyStorePatch(publicStoresRef.current);
      syncStoresFromRefs();
      pushToast('Store settings saved', 'Your store profile and info are now live.', 'success');
      return true;
    },
    [firebaseUser, isDemoMode, myStore, pushToast, syncStoresFromRefs]
  );

  // Admin vendor verification actions (all persisted atomically with audit logs + in-app vendor notifications)
  const queueAdminAuditAndNotif = useCallback(
    (
      batch: ReturnType<typeof writeBatch>,
      params: {
        appId: string;
        applicantUid: string;
        action: string;
        auditNote: string;
        notifType: string;
        notifTitle: string;
        notifBody: string;
        eventKey: string;
      }
    ) => {
      const logId = createSafeId('log');
      batch.set(doc(db, 'adminAuditLogs', logId), {
        id: logId,
        adminUid: firebaseUser?.uid || profile?.uid || 'admin',
        action: params.action.slice(0, 120),
        targetPath: `vendorApplications/${params.appId}`,
        note: params.auditNote.slice(0, 400),
        createdAt: serverTimestamp(),
      });
      if (params.applicantUid) {
        const notifId = `notif_vapp_${params.appId}_${params.eventKey}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          userId: params.applicantUid,
          type: params.notifType.slice(0, 64),
          category: 'updates',
          title: params.notifTitle.slice(0, 120),
          body: params.notifBody.slice(0, 300),
          actionUrl: '/sell',
          sourceEventId: `vendor_app_${params.appId}_${params.eventKey}`.slice(0, 160),
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    },
    [firebaseUser?.uid, profile?.uid]
  );

  const startReviewVendorApplication = useCallback(
    async (appId: string) => {
      const app = vendorApplications.find((a) => a.id === appId);
      if (!app || !isAdminFlag || !firebaseUser) return;
      const now = new Date().toISOString();
      if (!isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'vendorApplications', appId), {
            status: 'under_review',
            reviewedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', app.applicantUid), {
            vendorStatus: 'under_review',
            updatedAt: serverTimestamp(),
          });
          queueAdminAuditAndNotif(batch, {
            appId,
            applicantUid: app.applicantUid,
            action: 'Started review on vendor application',
            auditNote: `Moved ${app.businessName} to under review`,
            notifType: 'vendor_application_under_review',
            notifTitle: 'Application under review',
            notifBody: `An admin is currently reviewing your application for ${app.businessName}.`,
            eventKey: 'under_review',
          });
          await batch.commit();
        } catch (err) {
          console.warn('Failed to start review:', err);
          pushToast('Could not update status', err instanceof Error ? err.message : 'Please try again.', 'error');
          return;
        }
      }
      setVendorApplications((prev) =>
        prev.map((a) =>
          a.id === appId ? { ...a, status: 'under_review', reviewedBy: firebaseUser.uid, updatedAt: now } : a
        )
      );
      pushToast('Marked under review', app.businessName, 'info');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, queueAdminAuditAndNotif, vendorApplications]
  );

  const requestMoreInfoVendorApplication = useCallback(
    async (appId: string, note: string) => {
      const app = vendorApplications.find((a) => a.id === appId);
      if (!app || !isAdminFlag || !firebaseUser) return;
      const cleanNote = note.trim().slice(0, 500);
      if (!cleanNote) {
        pushToast('Message required', 'Explain what extra information the applicant should provide.', 'warning');
        return;
      }
      const now = new Date().toISOString();
      if (!isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'vendorApplications', appId), {
            status: 'more_info_required',
            infoRequestNote: cleanNote,
            reviewNote: cleanNote,
            reviewedBy: firebaseUser.uid,
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', app.applicantUid), {
            vendorStatus: 'more_info_required',
            updatedAt: serverTimestamp(),
          });
          queueAdminAuditAndNotif(batch, {
            appId,
            applicantUid: app.applicantUid,
            action: 'Requested more info on vendor application',
            auditNote: cleanNote,
            notifType: 'vendor_application_more_info',
            notifTitle: 'Action needed: more info requested',
            notifBody: `${app.businessName}: ${cleanNote}`,
            eventKey: `more_info_${Date.now().toString(36)}`,
          });
          await batch.commit();
        } catch (err) {
          console.warn('Failed to request more info:', err);
          pushToast('Could not send request', err instanceof Error ? err.message : 'Please try again.', 'error');
          return;
        }
      }
      setVendorApplications((prev) =>
        prev.map((a) =>
          a.id === appId
            ? {
                ...a,
                status: 'more_info_required',
                infoRequestNote: cleanNote,
                reviewNote: cleanNote,
                reviewedBy: firebaseUser.uid,
                reviewedAt: now,
                updatedAt: now,
              }
            : a
        )
      );
      pushToast('More info requested', app.businessName, 'success');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, queueAdminAuditAndNotif, vendorApplications]
  );

  const approveVendorApplication = useCallback(
    async (appId: string, note?: string) => {
      const app = vendorApplications.find((a) => a.id === appId);
      if (!app || !isAdminFlag || !firebaseUser) return;
      const now = new Date().toISOString();
      const cleanNote = (note || '').trim().slice(0, 500);

      // Reuse an existing store for this owner if one already exists in Firestore
      let existingStoreId: string | null = null;
      let existingStoreVerified = false;
      if (!isDemoMode) {
        try {
          const existingSnap = await getDocs(
            query(collection(db, 'stores'), where('ownerUid', '==', app.applicantUid), limit(1))
          );
          if (!existingSnap.empty) {
            existingStoreId = existingSnap.docs[0].id;
            existingStoreVerified = Boolean(existingSnap.docs[0].data()?.verified);
          }
        } catch {
          existingStoreId = null;
        }
      }
      const storeId = existingStoreId || createSafeId('store');
      const newStore: Store = {
        id: storeId,
        ownerUid: app.applicantUid,
        name: app.businessName,
        description: app.description,
        category: app.category,
        location: app.location,
        verified: existingStoreVerified,
        rating: 0,
        reviewCount: 0,
        followersCount: 0,
        listingAllowance: FREE_LISTING_ALLOWANCE,
        status: 'active',
        accentTone: 'blue',
        createdAt: now,
        updatedAt: now,
      };
      if (!isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'vendorApplications', appId), {
            status: 'approved',
            reviewNote: cleanNote,
            rejectionReason: '',
            infoRequestNote: '',
            reviewedBy: firebaseUser.uid,
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (existingStoreId) {
            batch.update(doc(db, 'stores', existingStoreId), {
              name: app.businessName.slice(0, 100),
              description: (app.description || '').slice(0, 600),
              category: app.category.slice(0, 60),
              location: app.location.slice(0, 120),
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          } else {
            batch.set(doc(db, 'stores', storeId), {
              id: storeId,
              ownerUid: app.applicantUid,
              name: app.businessName.slice(0, 100),
              description: (app.description || '').slice(0, 600),
              category: app.category.slice(0, 60),
              location: app.location.slice(0, 120),
              verified: false,
              rating: 0,
              reviewCount: 0,
              followersCount: 0,
              listingAllowance: FREE_LISTING_ALLOWANCE,
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          batch.update(doc(db, 'users', app.applicantUid), {
            vendorStatus: 'approved',
            storeId,
            updatedAt: serverTimestamp(),
          });
          queueAdminAuditAndNotif(batch, {
            appId,
            applicantUid: app.applicantUid,
            action: 'Approved vendor application',
            auditNote: cleanNote || `${existingStoreId ? 'Activated' : 'Created'} store ${app.businessName}`,
            notifType: 'vendor_application_approved',
            notifTitle: 'Store approved — ready to sell',
            notifBody: `${app.businessName} is now active! Start publishing products or services, and unlock your Verified Seller Blue Tick for ₦1,000 in Seller Dashboard.`,
            eventKey: 'approved',
          });
          await batch.commit();
        } catch (err) {
          console.warn('Failed to approve vendor application:', err);
          pushToast(
            'Could not approve vendor',
            err instanceof Error ? err.message : 'Please try again.',
            'error'
          );
          return;
        }
      }
      setVendorApplications((prev) =>
        prev.map((a) =>
          a.id === appId
            ? {
                ...a,
                status: 'approved',
                reviewNote: cleanNote,
                rejectionReason: '',
                infoRequestNote: '',
                reviewedBy: firebaseUser.uid,
                reviewedAt: now,
                updatedAt: now,
              }
            : a
        )
      );
      const mergeApprovedStore = (list: Store[]) =>
        list.some((s) => s.id === storeId)
          ? list.map((s) => (s.id === storeId ? { ...s, status: 'active' as const, updatedAt: now } : s))
          : [newStore, ...list];
      publicStoresRef.current = mergeApprovedStore(publicStoresRef.current);
      if (app.applicantUid === firebaseUser.uid) {
        ownedStoresRef.current = mergeApprovedStore(ownedStoresRef.current);
      }
      setStores(mergeApprovedStore);
      if (app.applicantUid === firebaseUser.uid) {
        setProfile((prev) =>
          prev ? { ...prev, vendorStatus: 'approved', storeId, updatedAt: now } : prev
        );
      }
      pushToast('Vendor approved', `${app.businessName} is now active.`, 'success');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, queueAdminAuditAndNotif, vendorApplications]
  );

  const rejectVendorApplication = useCallback(
    async (appId: string, reason?: string) => {
      const app = vendorApplications.find((a) => a.id === appId);
      if (!app || !isAdminFlag || !firebaseUser) return;
      const now = new Date().toISOString();
      const cleanReason = (reason || 'Insufficient business details provided.').trim().slice(0, 500);
      if (!isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'vendorApplications', appId), {
            status: 'rejected',
            rejectionReason: cleanReason,
            reviewNote: cleanReason,
            reviewedBy: firebaseUser.uid,
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', app.applicantUid), {
            vendorStatus: 'rejected',
            updatedAt: serverTimestamp(),
          });
          queueAdminAuditAndNotif(batch, {
            appId,
            applicantUid: app.applicantUid,
            action: 'Rejected vendor application',
            auditNote: cleanReason,
            notifType: 'vendor_application_rejected',
            notifTitle: 'Vendor application not approved',
            notifBody: `${app.businessName} was declined: ${cleanReason}`,
            eventKey: `rejected_${Date.now().toString(36)}`,
          });
          await batch.commit();
        } catch (err) {
          console.warn('Failed to reject vendor application:', err);
          pushToast(
            'Could not reject application',
            err instanceof Error ? err.message : 'Please try again.',
            'error'
          );
          return;
        }
      }
      setVendorApplications((prev) =>
        prev.map((a) =>
          a.id === appId
            ? {
                ...a,
                status: 'rejected',
                rejectionReason: cleanReason,
                reviewNote: cleanReason,
                reviewedBy: firebaseUser.uid,
                reviewedAt: now,
                updatedAt: now,
              }
            : a
        )
      );
      pushToast('Application rejected', app.businessName, 'info');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, queueAdminAuditAndNotif, vendorApplications]
  );

  const suspendVendor = useCallback(
    async (appId: string, reason: string) => {
      const app = vendorApplications.find((a) => a.id === appId);
      if (!app || !isAdminFlag || !firebaseUser) return;
      const cleanReason = reason.trim().slice(0, 500);
      if (!cleanReason) {
        pushToast('Reason required', 'Please enter a reason for suspending this vendor.', 'warning');
        return;
      }
      const now = new Date().toISOString();
      if (!isDemoMode) {
        try {
          const storeSnap = await getDocs(
            query(collection(db, 'stores'), where('ownerUid', '==', app.applicantUid), limit(5))
          );
          const batch = writeBatch(db);
          batch.update(doc(db, 'vendorApplications', appId), {
            status: 'suspended',
            rejectionReason: cleanReason,
            reviewNote: cleanReason,
            reviewedBy: firebaseUser.uid,
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', app.applicantUid), {
            vendorStatus: 'suspended',
            updatedAt: serverTimestamp(),
          });
          storeSnap.docs.forEach((sDoc) => {
            batch.update(sDoc.ref, {
              status: 'suspended',
              updatedAt: serverTimestamp(),
            });
          });
          queueAdminAuditAndNotif(batch, {
            appId,
            applicantUid: app.applicantUid,
            action: 'Suspended vendor account',
            auditNote: cleanReason,
            notifType: 'vendor_account_suspended',
            notifTitle: 'Vendor account suspended',
            notifBody: `${app.businessName} is suspended: ${cleanReason}. Existing orders remain intact.`,
            eventKey: `suspended_${Date.now().toString(36)}`,
          });
          await batch.commit();
        } catch (err) {
          console.warn('Failed to suspend vendor:', err);
          pushToast('Could not suspend vendor', err instanceof Error ? err.message : 'Please try again.', 'error');
          return;
        }
      }
      setVendorApplications((prev) =>
        prev.map((a) =>
          a.id === appId
            ? {
                ...a,
                status: 'suspended',
                rejectionReason: cleanReason,
                reviewNote: cleanReason,
                reviewedBy: firebaseUser.uid,
                reviewedAt: now,
                updatedAt: now,
              }
            : a
        )
      );
      setStores((prev) =>
        prev.map((s) => (s.ownerUid === app.applicantUid ? { ...s, status: 'suspended', updatedAt: now } : s))
      );
      pushToast('Vendor suspended', `${app.businessName} restricted. Existing orders remain intact.`, 'warning');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, queueAdminAuditAndNotif, vendorApplications]
  );

  const restoreVendor = useCallback(
    async (appId: string, note?: string) => {
      const app = vendorApplications.find((a) => a.id === appId);
      if (!app || !isAdminFlag || !firebaseUser) return;
      const now = new Date().toISOString();
      const cleanNote = (note || 'Account restored by administrator.').trim().slice(0, 500);
      if (!isDemoMode) {
        try {
          const storeSnap = await getDocs(
            query(collection(db, 'stores'), where('ownerUid', '==', app.applicantUid), limit(5))
          );
          const batch = writeBatch(db);
          batch.update(doc(db, 'vendorApplications', appId), {
            status: 'approved',
            reviewNote: cleanNote,
            rejectionReason: '',
            reviewedBy: firebaseUser.uid,
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.update(doc(db, 'users', app.applicantUid), {
            vendorStatus: 'approved',
            updatedAt: serverTimestamp(),
          });
          storeSnap.docs.forEach((sDoc) => {
            batch.update(sDoc.ref, {
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          });
          queueAdminAuditAndNotif(batch, {
            appId,
            applicantUid: app.applicantUid,
            action: 'Restored suspended vendor',
            auditNote: cleanNote,
            notifType: 'vendor_account_restored',
            notifTitle: 'Vendor account restored',
            notifBody: `${app.businessName} has been restored on YardPlug.`,
            eventKey: `restored_${Date.now().toString(36)}`,
          });
          await batch.commit();
        } catch (err) {
          console.warn('Failed to restore vendor:', err);
          pushToast('Could not restore vendor', err instanceof Error ? err.message : 'Please try again.', 'error');
          return;
        }
      }
      setVendorApplications((prev) =>
        prev.map((a) =>
          a.id === appId
            ? {
                ...a,
                status: 'approved',
                reviewNote: cleanNote,
                rejectionReason: '',
                reviewedBy: firebaseUser.uid,
                reviewedAt: now,
                updatedAt: now,
              }
            : a
        )
      );
      setStores((prev) =>
        prev.map((s) => (s.ownerUid === app.applicantUid ? { ...s, status: 'active', updatedAt: now } : s))
      );
      pushToast('Vendor restored', `${app.businessName} is active again.`, 'success');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, queueAdminAuditAndNotif, vendorApplications]
  );

  const addVendorInternalNote = useCallback(
    async (appId: string, text: string) => {
      if (!isAdminFlag || !firebaseUser) return;
      const clean = text.trim().slice(0, 1000);
      if (!clean) return;
      const noteId = createSafeId('note');
      const logId = createSafeId('log');
      if (!isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.set(doc(db, 'vendorApplications', appId, 'adminNotes', noteId), {
            id: noteId,
            authorUid: firebaseUser.uid,
            authorEmail: (firebaseUser.email || '').slice(0, 160),
            text: clean,
            createdAt: serverTimestamp(),
          });
          batch.set(doc(db, 'adminAuditLogs', logId), {
            id: logId,
            adminUid: firebaseUser.uid,
            action: 'Added private review note',
            targetPath: `vendorApplications/${appId}`,
            note: 'Internal note recorded (private)',
            createdAt: serverTimestamp(),
          });
          await batch.commit();
        } catch (err) {
          console.warn('Failed to add internal note:', err);
          pushToast('Could not save note', err instanceof Error ? err.message : 'Please try again.', 'error');
          return;
        }
      }
      pushToast('Private note saved', 'Visible only to authorized admins.', 'success');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast]
  );

  const moderateListing = useCallback(
    async (type: 'product' | 'service', id: string, status: 'active' | 'paused' | 'removed') => {
      if (!isAdminFlag) return;
      const now = new Date().toISOString();
      if (firebaseUser && !isDemoMode) {
        try {
          await updateDoc(doc(db, type === 'product' ? 'products' : 'services', id), {
            status,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('Failed to moderate listing:', err);
          pushToast(
            'Could not update listing',
            err instanceof Error ? err.message : 'Please try again.',
            'error'
          );
          return;
        }
      }
      if (type === 'product') {
        setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, status, updatedAt: now } : p)));
      } else {
        setServices((prev) => prev.map((s) => (s.id === id ? { ...s, status, updatedAt: now } : s)));
      }
      setAuditLogs((prev) => [
        {
          id: createSafeId('log'),
          adminUid: profile?.uid || 'admin',
          action: `Set ${type} status to ${status}`,
          targetPath: `${type}s/${id}`,
          createdAt: now,
        },
        ...prev,
      ]);
      pushToast('Listing moderated', `Updated status to ${status}.`, 'info');
    },
    [firebaseUser, isAdminFlag, isDemoMode, profile, pushToast]
  );

  const submitReport = useCallback(
    async (targetId: string, targetType: Report['targetType'], reason: string) => {
      const id = createSafeId('rep');
      const now = new Date().toISOString();
      const report: Report = {
        id,
        reporterUid: profile?.uid || 'guest',
        targetId,
        targetType,
        reason: reason.trim().slice(0, 400),
        status: 'open',
        createdAt: now,
      };
      setReports((prev) => [report, ...prev]);
      pushToast('Report submitted', 'Our moderation team will review it.', 'success');
    },
    [profile, pushToast]
  );

  const resolveReport = useCallback(
    async (reportId: string, status: Report['status']) => {
      if (!isAdminFlag) return;
      setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status } : r)));
      pushToast('Report updated', `Marked as ${status}.`, 'info');
    },
    [isAdminFlag, pushToast]
  );

  const markNotificationRead = useCallback(
    (id: string) => {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      if (isLocalNotificationId(id)) {
        readNotifIdsRef.current.add(id);
        writeIdList(READ_NOTIF_KEY, readNotifIdsRef.current);
        return;
      }
      if (firebaseUser && !isDemoMode && firestoreNotifIdsRef.current.has(id)) {
        void updateDoc(doc(db, 'notifications', id), { read: true }).catch((err) => {
          console.warn('Failed to mark notification read:', err);
          setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: false } : n)));
          pushToast('Could not update notification', 'Please check your connection and try again.', 'error');
        });
      }
    },
    [firebaseUser, isDemoMode, pushToast]
  );

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;

    const previousSnapshot = unread.map((n) => n.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));

    let updatedLocal = false;
    const remoteUnread: AppNotification[] = [];
    unread.forEach((n) => {
      if (isLocalNotificationId(n.id)) {
        readNotifIdsRef.current.add(n.id);
        updatedLocal = true;
      } else if (firestoreNotifIdsRef.current.has(n.id)) {
        remoteUnread.push(n);
      }
    });
    if (updatedLocal) {
      writeIdList(READ_NOTIF_KEY, readNotifIdsRef.current);
    }

    if (firebaseUser && !isDemoMode && remoteUnread.length > 0) {
      try {
        const batch = writeBatch(db);
        remoteUnread.forEach((n) => {
          batch.update(doc(db, 'notifications', n.id), { read: true });
        });
        await batch.commit();
      } catch (err) {
        console.warn('Failed to mark all notifications read:', err);
        const rollbackIds = new Set(previousSnapshot.filter((id) => !isLocalNotificationId(id)));
        setNotifications((prev) =>
          prev.map((n) => (rollbackIds.has(n.id) ? { ...n, read: false } : n))
        );
        pushToast('Could not mark all read', 'Please check your connection and try again.', 'error');
        return;
      }
    }
    pushToast('All caught up', 'All notifications marked as read.', 'success');
  }, [firebaseUser, isDemoMode, notifications, pushToast]);

  const deleteNotification = useCallback(
    async (id: string) => {
      const removedIndex = notifications.findIndex((n) => n.id === id);
      const removedItem = removedIndex >= 0 ? notifications[removedIndex] : null;
      setNotifications((prev) => prev.filter((n) => n.id !== id));

      if (isLocalNotificationId(id)) {
        dismissedNotifIdsRef.current.add(id);
        writeIdList(DISMISSED_NOTIF_KEY, dismissedNotifIdsRef.current);
        return;
      }

      if (firebaseUser && !isDemoMode && firestoreNotifIdsRef.current.has(id)) {
        deletingNotifIdsRef.current.add(id);
        try {
          await deleteDoc(doc(db, 'notifications', id));
          firestoreNotifIdsRef.current.delete(id);
        } catch (err) {
          const code = (err as { code?: string })?.code;
          if (code === 'not-found') {
            firestoreNotifIdsRef.current.delete(id);
            return;
          }
          console.warn('Failed to delete notification:', err);
          if (removedItem) {
            setNotifications((prev) => {
              if (prev.some((n) => n.id === id)) return prev;
              const next = [...prev];
              next.splice(Math.min(removedIndex, next.length), 0, removedItem);
              return next;
            });
          }
          pushToast(
            'Could not delete notification',
            'Please check your connection and try again.',
            'error'
          );
        } finally {
          deletingNotifIdsRef.current.delete(id);
        }
      }
    },
    [firebaseUser, isDemoMode, notifications, pushToast]
  );

  const clearAllNotifications = useCallback(async () => {
    const previous = notifications;
    if (previous.length === 0) return;

    const localIds = previous.filter((n) => isLocalNotificationId(n.id)).map((n) => n.id);
    const remoteIds =
      firebaseUser && !isDemoMode
        ? previous.filter((n) => firestoreNotifIdsRef.current.has(n.id)).map((n) => n.id)
        : [];

    setNotifications([]);
    if (localIds.length > 0) {
      localIds.forEach((id) => dismissedNotifIdsRef.current.add(id));
      writeIdList(DISMISSED_NOTIF_KEY, dismissedNotifIdsRef.current);
    }

    if (remoteIds.length > 0) {
      remoteIds.forEach((id) => deletingNotifIdsRef.current.add(id));
      try {
        for (let i = 0; i < remoteIds.length; i += 450) {
          const chunk = remoteIds.slice(i, i + 450);
          const batch = writeBatch(db);
          chunk.forEach((id) => batch.delete(doc(db, 'notifications', id)));
          await batch.commit();
        }
        remoteIds.forEach((id) => firestoreNotifIdsRef.current.delete(id));
      } catch (err) {
        console.warn('Failed to clear notifications:', err);
        setNotifications(previous);
        pushToast(
          'Could not clear notifications',
          'Please check your connection and try again.',
          'error'
        );
        return;
      } finally {
        remoteIds.forEach((id) => deletingNotifIdsRef.current.delete(id));
      }
    }

    pushToast('Notifications cleared', 'Your Notification Centre has been reset.', 'success');
  }, [firebaseUser, isDemoMode, notifications, pushToast]);

  const loadMoreNotifications = useCallback(() => {
    setNotificationsLimit((prev) => prev + 25);
  }, []);

  const sendTestNotification = useCallback(async () => {
    const notifId = createSafeId('notif_test');
    const title = 'Test notification working';
    const body = 'Your YardPlug alerts are connected and syncing in real time.';
    const nowIso = new Date().toISOString();

    if (firebaseUser && !isDemoMode && firebaseConfigured) {
      try {
        notifiedLiveIdsRef.current.add(notifId);
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          userId: firebaseUser.uid,
          type: 'system_test',
          category: 'updates',
          title,
          body,
          actionUrl: '/notifications',
          sourceEventId: `test_${notifId}`.slice(0, 160),
          read: false,
          createdAt: serverTimestamp(),
        });

        const permission =
          typeof window !== 'undefined' && 'Notification' in window
            ? Notification.permission
            : 'unsupported';

        if (permission === 'granted' && notifPrefsRef.current.channels.push) {
          const shown = await showDeviceNotification({
            title,
            body,
            actionUrl: '/notifications',
            tag: notifId,
          });
          pushToast(
            'Test alert sent',
            shown
              ? pushCapability?.vapidConfigured
                ? 'Device pop-up triggered and saved to Notification Centre.'
                : 'Device pop-up triggered. Add VITE_FIREBASE_VAPID_KEY + deploy Cloud Functions for push while YardPlug is closed.'
              : 'Saved to Notification Centre.',
            'success'
          );
        } else if (permission === 'denied') {
          pushToast(
            'Test saved in-app only',
            'Browser notifications are blocked in site settings, so pop-ups cannot show outside the app.',
            'warning'
          );
        } else {
          pushToast(
            'Test saved in-app',
            'Tap "Enable alerts" above to receive device pop-up notifications.',
            'info'
          );
        }
        return;
      } catch (err) {
        notifiedLiveIdsRef.current.delete(notifId);
        console.warn('Could not send test notification:', err);
        pushToast(
          'Test alert failed',
          err instanceof Error ? err.message : 'Check your connection or Firestore rules.',
          'error'
        );
        return;
      }
    }

    const demoId = `notif_demo_${Date.now()}`;
    setNotifications((prev) => [
      {
        id: demoId,
        userId: profile?.uid || 'guest',
        type: 'system_test',
        category: 'updates',
        title,
        body,
        actionUrl: '/notifications',
        read: false,
        createdAt: nowIso,
      },
      ...prev,
    ]);
    pushToast(title, body, 'info');
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted' &&
      notifPrefsRef.current.channels.push
    ) {
      void showDeviceNotification({ title, body, actionUrl: '/notifications', tag: demoId });
    }
  }, [firebaseUser, isDemoMode, profile?.uid, pushCapability?.vapidConfigured, pushToast]);

  const updateNotificationPreferences = useCallback(
    async (patch: Partial<NotificationPreferences>) => {
      const next: NotificationPreferences = {
        ...notificationPrefs,
        ...patch,
        channels: { ...notificationPrefs.channels, ...(patch.channels || {}) },
        categories: { ...notificationPrefs.categories, ...(patch.categories || {}) },
        quietHours: { ...notificationPrefs.quietHours, ...(patch.quietHours || {}) },
        userId: profile?.uid || notificationPrefs.userId,
        updatedAt: new Date().toISOString(),
      };
      setNotificationPrefs(next);
      if (firebaseUser && !isDemoMode) {
        try {
          await setDoc(doc(db, 'notificationPreferences', firebaseUser.uid), {
            userId: firebaseUser.uid,
            channels: next.channels,
            categories: next.categories,
            quietHours: next.quietHours,
            marketingEnabled: next.marketingEnabled,
            abandonedCartEnabled: next.abandonedCartEnabled,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `notificationPreferences/${firebaseUser.uid}`);
        }
      }
      pushToast('Preferences saved', 'Your notification controls are updated.', 'success');
    },
    [firebaseUser, isDemoMode, notificationPrefs, profile?.uid, pushToast]
  );

  const resetNotificationPreferences = useCallback(async () => {
    const uid = firebaseUser?.uid || profile?.uid || 'guest';
    const defaults = createDefaultNotificationPreferences(uid);
    setNotificationPrefs(defaults);
    if (firebaseUser && !isDemoMode) {
      try {
        await setDoc(doc(db, 'notificationPreferences', firebaseUser.uid), {
          userId: firebaseUser.uid,
          channels: defaults.channels,
          categories: defaults.categories,
          quietHours: defaults.quietHours,
          marketingEnabled: defaults.marketingEnabled,
          abandonedCartEnabled: defaults.abandonedCartEnabled,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `notificationPreferences/${firebaseUser.uid}`);
      }
    }
    await refreshPushCapability();
    pushToast('Settings reset', 'Notification preferences restored to defaults.', 'success');
  }, [firebaseUser, isDemoMode, profile?.uid, pushToast, refreshPushCapability]);

  const saveDeviceTokenForUser = useCallback(
    async (uid: string, token: string, persistToFirestore: boolean): Promise<DeviceToken> => {
      const { platform, browser } = detectDevicePlatform();
      const tokenId = makePerUserTokenId(uid, token);
      const now = new Date().toISOString();
      const tokenDoc: DeviceToken = {
        id: tokenId,
        userId: uid,
        token: token.slice(0, 512),
        platform: platform.slice(0, 48),
        browser: browser.slice(0, 64),
        isActive: true,
        createdAt: now,
        updatedAt: now,
        lastUsedAt: now,
      };
      if (persistToFirestore) {
        const tokenRef = doc(db, 'deviceTokens', tokenId);
        const existingSnap = await getDoc(tokenRef).catch(() => null);
        if (existingSnap?.exists()) {
          await updateDoc(tokenRef, {
            token: tokenDoc.token,
            platform: tokenDoc.platform,
            browser: tokenDoc.browser,
            isActive: true,
            updatedAt: serverTimestamp(),
            lastUsedAt: serverTimestamp(),
          });
        } else {
          await setDoc(tokenRef, {
            ...tokenDoc,
            userId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            lastUsedAt: serverTimestamp(),
          });
        }
      }
      setDeviceTokens((prev) => [tokenDoc, ...prev.filter((t) => t.id !== tokenId)]);
      return tokenDoc;
    },
    []
  );

  // Silently keep Service Worker registered and FCM device token synced when permission is already granted
  useEffect(() => {
    if (!authReady || !firebaseUser || isDemoMode || !firebaseConfigured) return;
    if (!notificationPrefs.channels.push) return;
    let cancelled = false;
    void syncExistingPushRegistration().then(async (res) => {
      if (cancelled || !res.ok || !res.token) return;
      const syncKey = `${firebaseUser.uid}:${res.token}`;
      if (lastSyncedTokenKeyRef.current === syncKey) return;
      try {
        await saveDeviceTokenForUser(firebaseUser.uid, res.token, true);
        lastSyncedTokenKeyRef.current = syncKey;
      } catch (err) {
        console.warn('Silent device token sync skipped:', err);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, isDemoMode, notificationPrefs.channels.push, saveDeviceTokenForUser]);

  const enablePushOnThisDevice = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const res = await requestPushPermissionAndGetToken();
    await refreshPushCapability();
    if (!res.ok || !res.token) {
      pushToast('Push setup status', res.message, res.permission === 'granted' ? 'warning' : 'info');
      return { ok: false, message: res.message };
    }
    const uid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || 'guest';
    const tokenDoc = await saveDeviceTokenForUser(
      uid,
      res.token,
      Boolean(firebaseUser && !isDemoMode)
    );
    if (firebaseUser && !isDemoMode) {
      lastSyncedTokenKeyRef.current = `${firebaseUser.uid}:${res.token}`;
    }
    pushToast('Push enabled', `${tokenDoc.browser} on ${tokenDoc.platform} is registered.`, 'success');
    return { ok: true, message: res.message };
  }, [firebaseUser, isDemoMode, profile?.uid, pushToast, refreshPushCapability, saveDeviceTokenForUser]);

  const disableDeviceToken = useCallback(
    async (tokenId: string) => {
      setDeviceTokens((prev) => prev.map((t) => (t.id === tokenId ? { ...t, isActive: false } : t)));
      if (firebaseUser && !isDemoMode) {
        await updateDoc(doc(db, 'deviceTokens', tokenId), {
          isActive: false,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      pushToast('Device muted', 'Push alerts disabled for this device.', 'info');
    },
    [firebaseUser, isDemoMode, pushToast]
  );

  const removeDeviceToken = useCallback(
    async (tokenId: string) => {
      setDeviceTokens((prev) => prev.filter((t) => t.id !== tokenId));
      if (firebaseUser && !isDemoMode) {
        await deleteDoc(doc(db, 'deviceTokens', tokenId)).catch(() => {});
      }
      pushToast('Device removed', undefined, 'info');
    },
    [firebaseUser, isDemoMode, pushToast]
  );

  const persistInterests = useCallback(
    async (next: UserInterests) => {
      setUserInterests(next);
      if (firebaseUser && !isDemoMode) {
        await setDoc(doc(db, 'userInterests', firebaseUser.uid), {
          userId: firebaseUser.uid,
          favouriteProductCategories: next.favouriteProductCategories.slice(0, 40),
          favouriteServiceCategories: next.favouriteServiceCategories.slice(0, 40),
          favouriteStores: next.favouriteStores.slice(0, 100),
          wishlistProductIds: next.wishlistProductIds.slice(0, 100),
          locationPreferences: next.locationPreferences.slice(0, 25),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [firebaseUser, isDemoMode]
  );

  const toggleFollowStore = useCallback(
    async (storeId: string) => {
      const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile?.uid || '';
      const targetStore =
        stores.find((s) => s.id === storeId) || (myStore?.id === storeId ? myStore : undefined);
      if (targetStore && activeUid && targetStore.ownerUid === activeUid) {
        pushToast('Own store', 'You cannot follow your own store.', 'info');
        return;
      }
      if (!activeUid && !isDemoMode) {
        pushToast('Sign in required', 'Sign in to follow stores.', 'warning');
        return;
      }

      const exists = userInterests.favouriteStores.includes(storeId);
      const nextStores = exists
        ? userInterests.favouriteStores.filter((s) => s !== storeId)
        : [...userInterests.favouriteStores, storeId].slice(0, 100);
      await persistInterests({
        ...userInterests,
        userId: activeUid || userInterests.userId,
        favouriteStores: nextStores,
        updatedAt: new Date().toISOString(),
      });

      let delta = exists ? -1 : 1;
      if (firebaseUser && !isDemoMode) {
        try {
          const followerRef = doc(db, 'stores', storeId, 'followers', firebaseUser.uid);
          const storeRef = doc(db, 'stores', storeId);
          const [followerSnap, storeSnap] = await Promise.all([getDoc(followerRef), getDoc(storeRef)]);
          const currentCount =
            storeSnap.exists() && typeof storeSnap.data()?.followersCount === 'number'
              ? Math.max(0, Math.trunc(Number(storeSnap.data()?.followersCount || 0)))
              : 0;
          const batch = writeBatch(db);
          let hasBatchOps = false;
          if (!exists) {
            if (!followerSnap.exists() && storeSnap.exists() && storeSnap.data()?.ownerUid !== firebaseUser.uid) {
              batch.set(followerRef, {
                userId: firebaseUser.uid,
                storeId,
                createdAt: serverTimestamp(),
              });
              batch.update(storeRef, {
                followersCount: increment(1),
                updatedAt: serverTimestamp(),
              });
              hasBatchOps = true;
            } else {
              delta = 0;
            }
          } else {
            if (followerSnap.exists()) {
              batch.delete(followerRef);
              if (currentCount >= 1) {
                batch.update(storeRef, {
                  followersCount: increment(-1),
                  updatedAt: serverTimestamp(),
                });
              } else {
                delta = 0;
              }
              hasBatchOps = true;
            } else {
              delta = 0;
            }
          }
          if (hasBatchOps) {
            await batch.commit();
          }
        } catch (err) {
          console.warn('Could not sync store follower count:', err);
        }
      }

      if (delta !== 0) {
        publicStoresRef.current = publicStoresRef.current.map((s) =>
          s.id === storeId ? { ...s, followersCount: Math.max(0, (s.followersCount ?? 0) + delta) } : s
        );
        ownedStoresRef.current = ownedStoresRef.current.map((s) =>
          s.id === storeId ? { ...s, followersCount: Math.max(0, (s.followersCount ?? 0) + delta) } : s
        );
        syncStoresFromRefs();
      }

      pushToast(exists ? 'Store unfollowed' : 'Store followed', exists ? undefined : 'You will be alerted about new listings.', 'info');
    },
    [firebaseUser, isDemoMode, myStore, persistInterests, profile?.uid, pushToast, stores, syncStoresFromRefs, userInterests]
  );

  const toggleFavouriteCategory = useCallback(
    async (type: 'product' | 'service', slug: string) => {
      const key = type === 'product' ? 'favouriteProductCategories' : 'favouriteServiceCategories';
      const current = userInterests[key];
      const exists = current.includes(slug);
      const nextList = exists ? current.filter((c) => c !== slug) : [...current, slug].slice(0, 40);
      await persistInterests({
        ...userInterests,
        userId: profile?.uid || userInterests.userId,
        [key]: nextList,
        updatedAt: new Date().toISOString(),
      });
    },
    [persistInterests, profile?.uid, userInterests]
  );

  const toggleLocationInterest = useCallback(
    async (loc: string) => {
      const exists = userInterests.locationPreferences.includes(loc);
      const nextLocs = exists
        ? userInterests.locationPreferences.filter((l) => l !== loc)
        : [...userInterests.locationPreferences, loc].slice(0, 25);
      await persistInterests({
        ...userInterests,
        userId: profile?.uid || userInterests.userId,
        locationPreferences: nextLocs,
        updatedAt: new Date().toISOString(),
      });
    },
    [persistInterests, profile?.uid, userInterests]
  );

  // Messaging actions
  const startOrOpenConversation = useCallback(
    async (input: {
      storeId: string;
      vendorUid: string;
      storeName: string;
      listingTitle?: string;
      listingUrl?: string;
    }): Promise<string> => {
      if (!profile) {
        pushToast('Sign in required', 'Sign in to message sellers.', 'warning');
        return '';
      }
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore reload error
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast(
          'Email verification required',
          'Please verify your email address before messaging sellers.',
          'warning'
        );
        return '';
      }

      const buyerUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile.uid;
      if (input.vendorUid && input.vendorUid === buyerUid) {
        pushToast('Own store', 'You cannot message your own store.', 'info');
        return '';
      }
      const existing = conversationsRef.current.find(
        (c) => c.storeId === input.storeId && c.buyerUid === buyerUid
      );
      if (existing) return existing.id;

      const convId = createSafeId('conv');
      const now = new Date().toISOString();
      const cleanBuyerName = (profile.displayName || 'YardPlug Buyer').trim().slice(0, 100) || 'Buyer';
      const rawStoreName = (input.storeName || 'YardPlug Store').trim().slice(0, 100);
      const cleanStoreName = rawStoreName.length >= 2 ? rawStoreName : 'YardPlug Store';
      const cleanListingTitle = input.listingTitle?.trim().slice(0, 120) || undefined;
      const cleanListingUrl = input.listingUrl?.trim().slice(0, 240) || undefined;

      const conv: Conversation = {
        id: convId,
        buyerUid,
        buyerName: cleanBuyerName,
        vendorUid: input.vendorUid,
        storeId: input.storeId,
        storeName: cleanStoreName,
        listingTitle: cleanListingTitle,
        listingUrl: cleanListingUrl,
        buyerUnreadCount: 0,
        vendorUnreadCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      if (firebaseUser && !isDemoMode) {
        const fsPayload: Record<string, unknown> = {
          id: convId,
          buyerUid: firebaseUser.uid,
          buyerName: cleanBuyerName,
          vendorUid: input.vendorUid,
          storeId: input.storeId,
          storeName: cleanStoreName,
          buyerUnreadCount: 0,
          vendorUnreadCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanListingTitle) fsPayload.listingTitle = cleanListingTitle;
        if (cleanListingUrl) fsPayload.listingUrl = cleanListingUrl;

        try {
          await setDoc(doc(db, 'conversations', convId), fsPayload);
        } catch (err) {
          console.warn('Could not start conversation:', err);
          pushToast(
            'Could not start conversation',
            err instanceof Error ? err.message : 'Please try again.',
            'error'
          );
          return '';
        }
      }

      conversationsRef.current = [conv, ...conversationsRef.current];
      setConversations((prev) => (prev.some((c) => c.id === convId) ? prev : [conv, ...prev]));
      return convId;
    },
    [firebaseUser, isDemoMode, profile, pushToast]
  );

  const sendMessage = useCallback(
    async (
      conversationId: string,
      text: string,
      options?: {
        messageId?: string;
        replyTo?: {
          id: string;
          senderName: string;
          text: string;
        };
      }
    ): Promise<boolean> => {
      const clean = text.trim().slice(0, 1000);
      if (!clean || !profile) return false;

      let conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv && firebaseUser && !isDemoMode) {
        try {
          const convSnap = await getDoc(doc(db, 'conversations', conversationId));
          if (convSnap.exists()) {
            const data = convSnap.data() as Record<string, unknown>;
            conv = {
              id: convSnap.id,
              buyerUid: String(data.buyerUid || ''),
              buyerName: String(data.buyerName || 'Buyer'),
              vendorUid: String(data.vendorUid || ''),
              storeId: String(data.storeId || ''),
              storeName: String(data.storeName || 'Store'),
              listingTitle: data.listingTitle ? String(data.listingTitle) : undefined,
              listingUrl: data.listingUrl ? String(data.listingUrl) : undefined,
              lastMessageText: data.lastMessageText ? String(data.lastMessageText) : undefined,
              lastSenderUid: data.lastSenderUid ? String(data.lastSenderUid) : undefined,
              buyerUnreadCount: Math.max(0, Math.trunc(Number(data.buyerUnreadCount || 0))),
              vendorUnreadCount: Math.max(0, Math.trunc(Number(data.vendorUnreadCount || 0))),
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
            };
          }
        } catch {
          // ignore
        }
      }
      if (!conv) {
        pushToast('Conversation not found', 'Please open the store or listing again.', 'error');
        return false;
      }

      const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile.uid;
      void reportPresence(true);
      const isBuyer = activeUid === conv.buyerUid;
      const isSelfChat = conv.buyerUid === conv.vendorUid;
      const now = new Date().toISOString();
      const requestedId = options?.messageId?.trim();
      const msgId =
        requestedId && /^[a-zA-Z0-9_-]{4,128}$/.test(requestedId)
          ? requestedId
          : createSafeId('msg');
      const senderName = (profile.displayName || 'YardPlug User').trim().slice(0, 100) || 'User';
      const safeBuyerUnread = Math.max(0, Math.min(99999, Math.trunc(Number(conv.buyerUnreadCount) || 0)));
      const safeVendorUnread = Math.max(0, Math.min(99999, Math.trunc(Number(conv.vendorUnreadCount) || 0)));
      const nextBuyerUnread = isSelfChat || isBuyer ? 0 : safeBuyerUnread + 1;
      const nextVendorUnread = isSelfChat || !isBuyer ? 0 : safeVendorUnread + 1;

      const replyRaw = options?.replyTo;
      const cleanReplyId =
        replyRaw?.id && /^[a-zA-Z0-9_-]{1,128}$/.test(replyRaw.id.trim())
          ? replyRaw.id.trim()
          : '';
      const cleanReplySender = replyRaw?.senderName ? replyRaw.senderName.trim().slice(0, 100) : '';
      const cleanReplyText = replyRaw?.text ? replyRaw.text.trim().slice(0, 240) : '';

      if (firebaseUser && !isDemoMode) {
        try {
          const msgPayload: Record<string, unknown> = {
            id: msgId,
            senderUid: firebaseUser.uid,
            senderName,
            text: clean,
            createdAt: serverTimestamp(),
          };
          if (cleanReplyId && cleanReplyText) {
            msgPayload.replyToId = cleanReplyId;
            if (cleanReplySender) msgPayload.replyToSenderName = cleanReplySender;
            msgPayload.replyToText = cleanReplyText;
          }
          await setDoc(doc(db, 'conversations', conversationId, 'messages', msgId), msgPayload);
        } catch (err) {
          console.warn('Could not send message:', err);
          pushToast(
            'Could not send message',
            err instanceof Error ? err.message : 'Please check your connection and try again.',
            'error'
          );
          return false;
        }

        try {
          await updateDoc(doc(db, 'conversations', conversationId), {
            lastMessageText: clean.slice(0, 240),
            lastSenderUid: firebaseUser.uid,
            buyerUnreadCount: nextBuyerUnread,
            vendorUnreadCount: nextVendorUnread,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('Message saved, but could not update conversation summary:', err);
        }

        // Create a real-time notification for the recipient (deterministic ID matches Cloud Function onMessageCreated)
        const recipientUid = isBuyer ? conv.vendorUid : conv.buyerUid;
        if (!isSelfChat && recipientUid && /^[a-zA-Z0-9_-]{1,128}$/.test(recipientUid)) {
          const msgSourceEventId = `msg_${conversationId}_${msgId}`;
          const notifId = await makeDeterministicNotifId(recipientUid, msgSourceEventId);
          const notifTitle = (isBuyer
            ? `New message from ${senderName}`
            : `Reply from ${conv.storeName || senderName}`).slice(0, 120);
          try {
            await setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              userId: recipientUid,
              type: 'message_new',
              category: 'messages',
              title: notifTitle,
              body: clean.slice(0, 300),
              actionUrl: `/messages/${conversationId}`.slice(0, 240),
              sourceEventId: msgSourceEventId.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            });
          } catch (err) {
            console.warn('Message saved, but could not create recipient notification:', err);
          }
        }
      }

      const updatedConv: Conversation = {
        ...conv,
        lastMessageText: clean.slice(0, 240),
        lastSenderUid: activeUid,
        buyerUnreadCount: nextBuyerUnread,
        vendorUnreadCount: nextVendorUnread,
        updatedAt: now,
      };
      const hasConv = conversationsRef.current.some((c) => c.id === conversationId);
      const nextConversations = (
        hasConv
          ? conversationsRef.current.map((c) => (c.id === conversationId ? updatedConv : c))
          : [updatedConv, ...conversationsRef.current]
      ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      conversationsRef.current = nextConversations;
      setConversations(nextConversations);
      return true;
    },
    [firebaseUser, isDemoMode, profile, pushToast, reportPresence]
  );

  const editMessage = useCallback(
    async (
      conversationId: string,
      messageId: string,
      newText: string,
      isLatestMessage = false
    ): Promise<boolean> => {
      const clean = newText.trim().slice(0, 1000);
      if (!clean || !profile) return false;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(conversationId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(messageId)) {
        return false;
      }

      void reportPresence(true);
      if (firebaseUser && !isDemoMode) {
        try {
          await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
            text: clean,
            editedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn('Could not edit message:', err);
          pushToast(
            'Could not edit message',
            err instanceof Error ? err.message : 'You can only edit messages you sent.',
            'error'
          );
          return false;
        }

        if (isLatestMessage) {
          try {
            await updateDoc(doc(db, 'conversations', conversationId), {
              lastMessageText: clean.slice(0, 240),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            console.warn('Message edited, but could not update conversation summary:', err);
          }
        }
      }

      if (isLatestMessage) {
        const now = new Date().toISOString();
        const nextConversations = conversationsRef.current.map((c) =>
          c.id === conversationId
            ? { ...c, lastMessageText: clean.slice(0, 240), updatedAt: now }
            : c
        );
        conversationsRef.current = nextConversations;
        setConversations(nextConversations);
      }

      return true;
    },
    [firebaseUser, isDemoMode, profile, pushToast, reportPresence]
  );

  const deleteMessage = useCallback(
    async (
      conversationId: string,
      messageId: string,
      fallbackLatest: { text: string; senderUid: string } | null = null,
      wasLatestMessage = false
    ): Promise<boolean> => {
      if (!profile) return false;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(conversationId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(messageId)) {
        return false;
      }

      void reportPresence(true);
      if (firebaseUser && !isDemoMode) {
        try {
          await deleteDoc(doc(db, 'conversations', conversationId, 'messages', messageId));
        } catch (err) {
          console.warn('Could not delete message:', err);
          pushToast(
            'Could not delete message',
            err instanceof Error ? err.message : 'You can only delete messages you sent.',
            'error'
          );
          return false;
        }

        if (wasLatestMessage) {
          try {
            await updateDoc(doc(db, 'conversations', conversationId), {
              lastMessageText: fallbackLatest ? fallbackLatest.text.slice(0, 240) : '',
              lastSenderUid: fallbackLatest ? fallbackLatest.senderUid : '',
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            console.warn('Message deleted, but could not update conversation summary:', err);
          }
        }
      }

      if (wasLatestMessage) {
        const now = new Date().toISOString();
        const nextConversations = conversationsRef.current.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                lastMessageText: fallbackLatest ? fallbackLatest.text.slice(0, 240) : '',
                lastSenderUid: fallbackLatest ? fallbackLatest.senderUid : '',
                updatedAt: now,
              }
            : c
        );
        conversationsRef.current = nextConversations;
        setConversations(nextConversations);
      }

      return true;
    },
    [firebaseUser, isDemoMode, profile, pushToast, reportPresence]
  );

  const markConversationRead = useCallback(
    async (conversationId: string) => {
      if (!profile) return;
      const conv = conversationsRef.current.find((c) => c.id === conversationId);
      if (!conv) return;
      const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile.uid;
      const isBuyer = activeUid === conv.buyerUid;
      const unread = isBuyer ? conv.buyerUnreadCount : conv.vendorUnreadCount;
      if (unread === 0) return;

      const updatedConvs = conversationsRef.current.map((c) => {
        if (c.id !== conversationId) return c;
        const nextBuyerUnread = isBuyer ? 0 : c.buyerUnreadCount;
        const nextVendorUnread = isBuyer ? c.vendorUnreadCount : 0;
        if (
          nextBuyerUnread === c.buyerUnreadCount &&
          nextVendorUnread === c.vendorUnreadCount
        ) {
          return c;
        }
        return {
          ...c,
          buyerUnreadCount: nextBuyerUnread,
          vendorUnreadCount: nextVendorUnread,
        };
      });
      conversationsRef.current = updatedConvs;
      setConversations(updatedConvs);

      if (firebaseUser && !isDemoMode) {
        await updateDoc(doc(db, 'conversations', conversationId), {
          [isBuyer ? 'buyerUnreadCount' : 'vendorUnreadCount']: 0,
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          console.warn('Could not mark conversation read:', err);
        });
      }
    },
    [firebaseUser, isDemoMode, profile]
  );

  // Support Chat actions (User <-> Admin)
  const sendSupportMessage = useCallback(
    async (
      text: string,
      options?: {
        threadId?: string;
        messageId?: string;
        subject?: string;
        replyTo?: { id: string; senderName: string; text: string };
      }
    ): Promise<boolean> => {
      const clean = text.trim().slice(0, 1000);
      if (!clean || !profile) {
        if (!profile) {
          pushToast('Sign in required', 'Please sign in to chat with YardPlug Admin.', 'warning');
        }
        return false;
      }

      const activeUid = firebaseUser && !isDemoMode ? firebaseUser.uid : profile.uid;
      const isSendingAsAdmin = Boolean(isAdminFlag && options?.threadId);
      const targetThreadId = (options?.threadId?.trim() || `sup_${activeUid}`).slice(0, 128);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetThreadId)) return false;

      const requestedId = options?.messageId?.trim();
      const msgId =
        requestedId && /^[a-zA-Z0-9_-]{4,128}$/.test(requestedId)
          ? requestedId
          : createSafeId('supmsg');
      const senderRole: SupportSenderRole = isSendingAsAdmin ? 'admin' : 'user';
      const senderName = isSendingAsAdmin
        ? 'YardPlug Support'
        : (profile.displayName || 'YardPlug User').trim().slice(0, 100) || 'User';

      const replyRaw = options?.replyTo;
      const cleanReplyId =
        replyRaw?.id && /^[a-zA-Z0-9_-]{1,128}$/.test(replyRaw.id.trim())
          ? replyRaw.id.trim()
          : '';
      const cleanReplySender = replyRaw?.senderName ? replyRaw.senderName.trim().slice(0, 100) : '';
      const cleanReplyText = replyRaw?.text ? replyRaw.text.trim().slice(0, 240) : '';

      const existingThread =
        supportThreadsRef.current.find((t) => t.id === targetThreadId) ??
        (mySupportThreadRef.current?.id === targetThreadId ? mySupportThreadRef.current : null);
      const cleanSubject = options?.subject?.trim().slice(0, 120) || existingThread?.subject || undefined;
      const nowIso = new Date().toISOString();

      const myStoreMatch = stores.find((s) => s.ownerUid === activeUid);
      const cleanUserName = isSendingAsAdmin
        ? existingThread?.userName || 'YardPlug User'
        : (profile.displayName || 'YardPlug User').trim().slice(0, 100) || 'User';

      if (firebaseUser && !isDemoMode) {
        try {
          if (!existingThread) {
            if (isSendingAsAdmin) {
              pushToast('Support thread not found', 'Cannot message an unknown support thread.', 'error');
              return false;
            }
            const threadPayload: Record<string, unknown> = {
              id: targetThreadId,
              userUid: firebaseUser.uid,
              userName: cleanUserName,
              vendorStatus: profile.vendorStatus || 'none',
              status: 'open',
              lastMessageText: clean.slice(0, 240),
              lastSenderUid: firebaseUser.uid,
              lastSenderRole: 'user',
              userUnreadCount: 0,
              adminUnreadCount: 1,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (profile.email) threadPayload.userEmail = profile.email.trim().slice(0, 160);
            if (myStoreMatch?.name) threadPayload.storeName = myStoreMatch.name.trim().slice(0, 100);
            if (cleanSubject) threadPayload.subject = cleanSubject;
            await setDoc(doc(db, 'supportThreads', targetThreadId), threadPayload);
          }

          const msgPayload: Record<string, unknown> = {
            id: msgId,
            senderUid: firebaseUser.uid,
            senderName,
            senderRole,
            text: clean,
            createdAt: serverTimestamp(),
          };
          if (cleanReplyId && cleanReplyText) {
            msgPayload.replyToId = cleanReplyId;
            if (cleanReplySender) msgPayload.replyToSenderName = cleanReplySender;
            msgPayload.replyToText = cleanReplyText;
          }
          await setDoc(doc(db, 'supportThreads', targetThreadId, 'messages', msgId), msgPayload);

          if (existingThread) {
            const safeUserUnread = Math.max(0, Math.min(99999, Math.trunc(Number(existingThread.userUnreadCount) || 0)));
            const safeAdminUnread = Math.max(0, Math.min(99999, Math.trunc(Number(existingThread.adminUnreadCount) || 0)));
            const threadPatch: Record<string, unknown> = {
              lastMessageText: clean.slice(0, 240),
              lastSenderUid: firebaseUser.uid,
              lastSenderRole: senderRole,
              userUnreadCount: senderRole === 'admin' ? safeUserUnread + 1 : 0,
              adminUnreadCount: senderRole === 'user' ? safeAdminUnread + 1 : 0,
              status: 'open',
              updatedAt: serverTimestamp(),
            };
            if (cleanSubject) threadPatch.subject = cleanSubject;
            if (!isSendingAsAdmin) {
              threadPatch.userName = cleanUserName;
              threadPatch.vendorStatus = profile.vendorStatus || 'none';
              if (profile.email) threadPatch.userEmail = profile.email.trim().slice(0, 160);
              if (myStoreMatch?.name) threadPatch.storeName = myStoreMatch.name.trim().slice(0, 100);
            }
            await updateDoc(doc(db, 'supportThreads', targetThreadId), threadPatch);
          }

          if (senderRole === 'admin' && existingThread?.userUid && existingThread.userUid !== firebaseUser.uid) {
            const sourceEventId = `support_${targetThreadId}_${msgId}`;
            const notifId = await makeDeterministicNotifId(existingThread.userUid, sourceEventId);
            await setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              userId: existingThread.userUid,
              type: 'support_admin_reply',
              category: 'messages',
              title: 'YardPlug Support replied',
              body: clean.slice(0, 140),
              actionUrl: '/profile?section=help',
              sourceEventId: sourceEventId.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            }).catch((err) => {
              console.warn('Could not create user support reply notification:', err);
            });
          }
        } catch (err) {
          console.warn('Could not send support message:', err);
          pushToast(
            'Could not send message',
            err instanceof Error ? err.message : 'Please check your connection and try again.',
            'error'
          );
          return false;
        }
      }

      const nextThread: SupportThread = {
        id: targetThreadId,
        userUid: existingThread?.userUid || activeUid,
        userName: cleanUserName,
        userEmail: existingThread?.userEmail || profile.email,
        vendorStatus: existingThread?.vendorStatus || profile.vendorStatus,
        storeName: existingThread?.storeName || myStoreMatch?.name,
        subject: cleanSubject,
        status: 'open',
        lastMessageText: clean.slice(0, 240),
        lastSenderUid: activeUid,
        lastSenderRole: senderRole,
        userUnreadCount: senderRole === 'admin' ? (existingThread?.userUnreadCount || 0) + 1 : 0,
        adminUnreadCount: senderRole === 'user' ? (existingThread?.adminUnreadCount || 0) + 1 : 0,
        createdAt: existingThread?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      if (!isSendingAsAdmin || targetThreadId === `sup_${activeUid}`) {
        mySupportThreadRef.current = nextThread;
        setMySupportThread(nextThread);
      }
      const nextList = [
        nextThread,
        ...supportThreadsRef.current.filter((t) => t.id !== targetThreadId),
      ].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      supportThreadsRef.current = nextList;
      setSupportThreads(nextList);

      return true;
    },
    [firebaseUser, isAdminFlag, isDemoMode, profile, pushToast, stores]
  );

  const editSupportMessage = useCallback(
    async (
      threadId: string,
      messageId: string,
      newText: string,
      isLatestMessage = false
    ): Promise<boolean> => {
      const clean = newText.trim().slice(0, 1000);
      if (!clean || !profile) return false;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(threadId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(messageId)) {
        return false;
      }

      if (firebaseUser && !isDemoMode) {
        try {
          await updateDoc(doc(db, 'supportThreads', threadId, 'messages', messageId), {
            text: clean,
            editedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          pushToast(
            'Could not edit message',
            err instanceof Error ? err.message : 'You can only edit messages you sent.',
            'error'
          );
          return false;
        }

        if (isLatestMessage) {
          await updateDoc(doc(db, 'supportThreads', threadId), {
            lastMessageText: clean.slice(0, 240),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }

      if (isLatestMessage) {
        const nowIso = new Date().toISOString();
        if (mySupportThreadRef.current?.id === threadId) {
          const updated = { ...mySupportThreadRef.current, lastMessageText: clean.slice(0, 240), updatedAt: nowIso };
          mySupportThreadRef.current = updated;
          setMySupportThread(updated);
        }
        const nextList = supportThreadsRef.current.map((t) =>
          t.id === threadId ? { ...t, lastMessageText: clean.slice(0, 240), updatedAt: nowIso } : t
        );
        supportThreadsRef.current = nextList;
        setSupportThreads(nextList);
      }
      return true;
    },
    [firebaseUser, isDemoMode, profile, pushToast]
  );

  const deleteSupportMessage = useCallback(
    async (
      threadId: string,
      messageId: string,
      fallbackLatest: { text: string; senderUid: string; senderRole: SupportSenderRole } | null = null,
      wasLatestMessage = false
    ): Promise<boolean> => {
      if (!profile) return false;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(threadId) || !/^[a-zA-Z0-9_-]{1,128}$/.test(messageId)) {
        return false;
      }

      if (firebaseUser && !isDemoMode) {
        try {
          await deleteDoc(doc(db, 'supportThreads', threadId, 'messages', messageId));
        } catch (err) {
          pushToast(
            'Could not delete message',
            err instanceof Error ? err.message : 'You can only delete messages you sent.',
            'error'
          );
          return false;
        }

        if (wasLatestMessage) {
          await updateDoc(doc(db, 'supportThreads', threadId), {
            lastMessageText: fallbackLatest ? fallbackLatest.text.slice(0, 240) : '',
            lastSenderUid: fallbackLatest ? fallbackLatest.senderUid : '',
            ...(fallbackLatest ? { lastSenderRole: fallbackLatest.senderRole } : {}),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }

      if (wasLatestMessage) {
        const nowIso = new Date().toISOString();
        const patch = {
          lastMessageText: fallbackLatest ? fallbackLatest.text.slice(0, 240) : '',
          lastSenderUid: fallbackLatest ? fallbackLatest.senderUid : '',
          lastSenderRole: fallbackLatest ? fallbackLatest.senderRole : undefined,
          updatedAt: nowIso,
        };
        if (mySupportThreadRef.current?.id === threadId) {
          const updated = { ...mySupportThreadRef.current, ...patch };
          mySupportThreadRef.current = updated;
          setMySupportThread(updated);
        }
        const nextList = supportThreadsRef.current.map((t) =>
          t.id === threadId ? { ...t, ...patch } : t
        );
        supportThreadsRef.current = nextList;
        setSupportThreads(nextList);
      }

      return true;
    },
    [firebaseUser, isDemoMode, profile, pushToast]
  );

  const markSupportThreadRead = useCallback(
    async (threadId: string, readerRole: SupportSenderRole) => {
      if (!profile) return;
      const thread =
        supportThreadsRef.current.find((t) => t.id === threadId) ??
        (mySupportThreadRef.current?.id === threadId ? mySupportThreadRef.current : null);
      if (!thread) return;
      const unread = readerRole === 'admin' ? thread.adminUnreadCount : thread.userUnreadCount;
      if (unread === 0) return;

      const patch =
        readerRole === 'admin' ? { adminUnreadCount: 0 } : { userUnreadCount: 0 };
      if (mySupportThreadRef.current?.id === threadId) {
        const updated = { ...mySupportThreadRef.current, ...patch };
        mySupportThreadRef.current = updated;
        setMySupportThread(updated);
      }
      const nextList = supportThreadsRef.current.map((t) =>
        t.id === threadId ? { ...t, ...patch } : t
      );
      supportThreadsRef.current = nextList;
      setSupportThreads(nextList);

      if (firebaseUser && !isDemoMode) {
        await updateDoc(doc(db, 'supportThreads', threadId), {
          ...patch,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [firebaseUser, isDemoMode, profile]
  );

  const updateSupportThreadStatus = useCallback(
    async (threadId: string, status: SupportThreadStatus) => {
      if (!profile) return;
      const nowIso = new Date().toISOString();
      if (mySupportThreadRef.current?.id === threadId) {
        const updated = { ...mySupportThreadRef.current, status, updatedAt: nowIso };
        mySupportThreadRef.current = updated;
        setMySupportThread(updated);
      }
      const nextList = supportThreadsRef.current.map((t) =>
        t.id === threadId ? { ...t, status, updatedAt: nowIso } : t
      );
      supportThreadsRef.current = nextList;
      setSupportThreads(nextList);

      if (firebaseUser && !isDemoMode) {
        await updateDoc(doc(db, 'supportThreads', threadId), {
          status,
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          pushToast('Could not update support ticket', err instanceof Error ? err.message : 'Please try again.', 'error');
        });
      }
    },
    [firebaseUser, isDemoMode, profile, pushToast]
  );

  // YardPlug Promote
  const expiredPromoSyncedRef = useRef<Set<string>>(new Set());
  const trackedPromoImpressionsRef = useRef<Set<string>>(new Set());
  const trackedPromoViewsRef = useRef<Set<string>>(new Set());

  // Opportunistically mark elapsed active promotions owned by this vendor as 'ended' and clear product boost
  useEffect(() => {
    if (!authReady || !firebaseUser || isDemoMode) return;
    const nowMs = Date.now();
    const expiredOwned = promotions.filter(
      (p) =>
        p.vendorUid === firebaseUser.uid &&
        p.status === 'active' &&
        Boolean(p.expiresAt) &&
        Date.parse(p.expiresAt!) <= nowMs &&
        !expiredPromoSyncedRef.current.has(p.id)
    );
    if (expiredOwned.length === 0) return;

    expiredOwned.forEach((promo) => {
      expiredPromoSyncedRef.current.add(promo.id);
      const runCleanup = async () => {
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'promotions', promo.id), {
            status: 'ended',
            endedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (promo.productId) {
            const linkedProduct = products.find((prod) => prod.id === promo.productId);
            if (linkedProduct && (!linkedProduct.activePromotionId || linkedProduct.activePromotionId === promo.id)) {
              batch.update(doc(db, 'products', promo.productId), {
                isSponsored: false,
                promotedUntil: deleteField(),
                activePromotionId: deleteField(),
                updatedAt: serverTimestamp(),
              });
            }
          }
          await batch.commit();
        } catch (err) {
          console.warn('Could not sync expired promotion state:', err);
          expiredPromoSyncedRef.current.delete(promo.id);
        }
      };
      void runCleanup();
    });
  }, [authReady, firebaseUser, isDemoMode, products, promotions]);

  const submitPromotion = useCallback(
    async (input: {
      productId: string;
      listingTitle: string;
      planId?: PromotionPlanId;
      budgetKobo: number;
      durationDays: number;
      paymentMethod: PromotionPaymentMethod;
      paymentStatus: PromotionPaymentStatus;
      paymentReference: string;
      flwTransactionId?: string;
      payerName?: string;
      proofImageUrl?: string;
    }): Promise<boolean> => {
      if (!profile || !myStore || profile.vendorStatus !== 'approved' || myStore.status !== 'active') {
        pushToast('Active verified store required', 'Only approved, active stores can promote listings.', 'warning');
        return false;
      }
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email before submitting a promotion.', 'error');
        return false;
      }

      const cleanProductId = input.productId.trim();
      if (!cleanProductId) {
        pushToast('Select a product', 'Choose the product you want to promote.', 'error');
        return false;
      }
      const cleanTitle = input.listingTitle.trim().slice(0, 120);
      if (cleanTitle.length < 2) {
        pushToast('Select a listing', 'Choose a product title (at least 2 characters).', 'error');
        return false;
      }

      const plan = getPromotionPlanById(input.planId);
      const budgetKobo = plan
        ? plan.budgetKobo
        : Math.max(MIN_PROMOTION_BUDGET_KOBO, Math.min(500000000, Math.round(input.budgetKobo)));
      const durationDays = plan
        ? plan.durationDays
        : Math.max(MIN_PROMOTION_DAYS, Math.min(365, Math.round(input.durationDays)));
      const cleanRef = input.paymentReference.trim().slice(0, 120);
      if (cleanRef.length < 4) {
        pushToast('Payment reference required', 'Complete Flutterwave checkout first.', 'error');
        return false;
      }

      const id = createSafeId('promo');
      const now = new Date().toISOString();
      const promo: Promotion = {
        id,
        storeId: myStore.id,
        vendorUid: profile.uid,
        storeName: myStore.name.trim().slice(0, 100),
        productId: cleanProductId,
        listingType: 'product',
        listingTitle: cleanTitle,
        planId: plan?.id || input.planId,
        budgetKobo,
        durationDays,
        paymentMethod: input.paymentMethod,
        paymentStatus: input.paymentStatus,
        paymentReference: cleanRef,
        flwTransactionId: input.flwTransactionId?.trim().slice(0, 64) || undefined,
        payerName: input.payerName?.trim().slice(0, 100) || undefined,
        proofImageUrl: input.proofImageUrl || undefined,
        status: 'pending',
        impressionsCount: 0,
        productViewsCount: 0,
        salesCount: 0,
        salesRevenueKobo: 0,
        renewalCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      if (firebaseUser && !isDemoMode) {
        try {
          const docPayload: Record<string, unknown> = {
            id,
            storeId: myStore.id,
            vendorUid: firebaseUser.uid,
            storeName: promo.storeName,
            productId: cleanProductId,
            listingType: 'product',
            listingTitle: promo.listingTitle,
            budgetKobo,
            durationDays,
            paymentMethod: input.paymentMethod,
            paymentStatus: input.paymentStatus,
            paymentReference: cleanRef,
            status: 'pending',
            impressionsCount: 0,
            productViewsCount: 0,
            salesCount: 0,
            salesRevenueKobo: 0,
            renewalCount: 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (promo.planId) docPayload.planId = promo.planId;
          if (promo.flwTransactionId) docPayload.flwTransactionId = promo.flwTransactionId;
          if (promo.payerName) docPayload.payerName = promo.payerName;
          if (promo.proofImageUrl) docPayload.proofImageUrl = promo.proofImageUrl;
          await setDoc(doc(db, 'promotions', id), docPayload);
        } catch (err) {
          console.warn('Failed to submit promotion:', err);
          pushToast(
            'Could not submit promotion',
            err instanceof Error ? err.message : 'Please try again shortly.',
            'error'
          );
          return false;
        }
      }
      setPromotions((prev) => [promo, ...prev]);
      if (isDemoMode) {
        setNotifications((prev) => [
          {
            id: createSafeId('notif'),
            userId: profile.uid,
            type: 'promo_submitted',
            category: 'promotions',
            title: 'Promotion submitted for review',
            body: `"${promo.listingTitle}" is pending admin review in YardPlug Promote.`,
            actionUrl: '/sell?tab=promote',
            read: false,
            createdAt: now,
          },
          ...prev,
        ]);
      }
      pushToast('Promotion submitted', 'Payment recorded — awaiting YardPlug admin approval to go live.', 'success');
      return true;
    },
    [firebaseUser, isDemoMode, myStore, profile, pushToast]
  );

  const renewPromotion = useCallback(
    async (
      promoId: string,
      input: {
        planId: PromotionPlanId;
        paymentMethod: PromotionPaymentMethod;
        paymentStatus: PromotionPaymentStatus;
        paymentReference: string;
        flwTransactionId?: string;
        payerName?: string;
        proofImageUrl?: string;
      }
    ): Promise<boolean> => {
      const target = promotions.find((p) => p.id === promoId);
      if (!target || !profile || target.vendorUid !== profile.uid) return false;
      const plan = getPromotionPlanById(input.planId);
      if (!plan) {
        pushToast('Invalid plan', 'Choose a promotion plan starting from ₦500.', 'error');
        return false;
      }
      const cleanRef = input.paymentReference.trim().slice(0, 120);
      if (cleanRef.length < 4) {
        pushToast('Payment reference required', 'Complete Flutterwave checkout first.', 'error');
        return false;
      }

      const nextRenewalCount = (target.renewalCount || 0) + 1;
      const now = new Date().toISOString();
      if (firebaseUser && !isDemoMode) {
        try {
          const patch: Record<string, unknown> = {
            planId: plan.id,
            budgetKobo: plan.budgetKobo,
            durationDays: plan.durationDays,
            paymentMethod: input.paymentMethod,
            paymentStatus: input.paymentStatus,
            paymentReference: cleanRef,
            status: 'pending',
            rejectionReason: '',
            renewalCount: nextRenewalCount,
            lastRenewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (input.flwTransactionId?.trim()) patch.flwTransactionId = input.flwTransactionId.trim().slice(0, 64);
          if (input.payerName?.trim()) patch.payerName = input.payerName.trim().slice(0, 100);
          if (input.proofImageUrl) patch.proofImageUrl = input.proofImageUrl;
          await updateDoc(doc(db, 'promotions', promoId), patch);
        } catch (err) {
          pushToast('Could not renew promotion', err instanceof Error ? err.message : 'Please try again.', 'error');
          return false;
        }
      }

      setPromotions((prev) =>
        prev.map((p) =>
          p.id === promoId
            ? {
                ...p,
                planId: plan.id,
                budgetKobo: plan.budgetKobo,
                durationDays: plan.durationDays,
                paymentMethod: input.paymentMethod,
                paymentStatus: input.paymentStatus,
                paymentReference: cleanRef,
                flwTransactionId: input.flwTransactionId?.trim() || p.flwTransactionId,
                payerName: input.payerName?.trim() || p.payerName,
                proofImageUrl: input.proofImageUrl || p.proofImageUrl,
                status: 'pending',
                rejectionReason: '',
                renewalCount: nextRenewalCount,
                lastRenewedAt: now,
                updatedAt: now,
              }
            : p
        )
      );
      pushToast('Renewal submitted', 'Your renewed campaign is awaiting admin approval to go live again.', 'success');
      return true;
    },
    [firebaseUser, isDemoMode, profile, promotions, pushToast]
  );

  const deletePromotion = useCallback(
    async (promoId: string): Promise<boolean> => {
      const target = promotions.find((p) => p.id === promoId);
      if (!target) return false;
      const isOwner = Boolean(profile && target.vendorUid === profile.uid);
      if (!isAdminFlag && !isOwner) return false;

      if (firebaseUser && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          batch.delete(doc(db, 'promotions', promoId));
          if (target.productId) {
            const linkedProduct = products.find((prod) => prod.id === target.productId);
            if (linkedProduct && linkedProduct.activePromotionId === promoId) {
              batch.update(doc(db, 'products', target.productId), {
                isSponsored: false,
                promotedUntil: deleteField(),
                activePromotionId: deleteField(),
                updatedAt: serverTimestamp(),
              });
            }
          }
          await batch.commit();
        } catch (err) {
          pushToast('Could not delete campaign', err instanceof Error ? err.message : 'Please try again.', 'error');
          return false;
        }
      }

      setPromotions((prev) => prev.filter((p) => p.id !== promoId));
      if (target.productId) {
        const clearProd = (prod: Product): Product =>
          prod.id === target.productId && prod.activePromotionId === promoId
            ? { ...prod, isSponsored: false, promotedUntil: undefined, activePromotionId: undefined }
            : prod;
        publicProductsRef.current = publicProductsRef.current.map(clearProd);
        ownedProductsRef.current = ownedProductsRef.current.map(clearProd);
        syncProductsFromRefs();
      }
      pushToast('Campaign deleted', `"${target.listingTitle}" campaign has been removed.`, 'info');
      return true;
    },
    [firebaseUser, isAdminFlag, isDemoMode, products, profile, promotions, pushToast, syncProductsFromRefs]
  );

  const updatePromotionStatus = useCallback(
    async (promoId: string, status: PromotionStatus, rejectionReason?: string) => {
      if (!isAdminFlag) return;
      const targetPromo = promotions.find((p) => p.id === promoId);
      if (!targetPromo) return;
      // Admin approval automatically launches the campaign 'active' (live) for the paid duration
      const nextStatus: PromotionStatus = status === 'approved' ? 'active' : status;
      const nowDate = new Date();
      const nowIso = nowDate.toISOString();
      const durationDays = Math.max(MIN_PROMOTION_DAYS, Number(targetPromo.durationDays || MIN_PROMOTION_DAYS));
      const expiresDate = new Date(nowDate.getTime() + durationDays * 86_400_000);
      const expiresIso = expiresDate.toISOString();

      if (firebaseUser && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          const promoPatch: Record<string, unknown> = {
            status: nextStatus,
            rejectionReason: (rejectionReason || '').slice(0, 300),
            updatedAt: serverTimestamp(),
          };
          if (nextStatus === 'active') {
            promoPatch.paymentStatus = 'verified';
            promoPatch.startsAt = Timestamp.fromDate(nowDate);
            promoPatch.expiresAt = Timestamp.fromDate(expiresDate);
            promoPatch.approvedAt = serverTimestamp();
            promoPatch.approvedBy = firebaseUser.uid;
          } else if (nextStatus === 'ended') {
            promoPatch.endedAt = serverTimestamp();
          }
          batch.update(doc(db, 'promotions', promoId), promoPatch);

          if (targetPromo.productId) {
            const productRef = doc(db, 'products', targetPromo.productId);
            if (nextStatus === 'active') {
              batch.update(productRef, {
                isSponsored: true,
                promotedUntil: Timestamp.fromDate(expiresDate),
                activePromotionId: promoId,
                updatedAt: serverTimestamp(),
              });
            } else if (nextStatus === 'ended' || nextStatus === 'rejected') {
              const linked = products.find((prod) => prod.id === targetPromo.productId);
              if (!linked || !linked.activePromotionId || linked.activePromotionId === promoId) {
                batch.update(productRef, {
                  isSponsored: false,
                  promotedUntil: deleteField(),
                  activePromotionId: deleteField(),
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }

          if (targetPromo.vendorUid) {
            const notifId = createSafeId('notif');
            batch.set(doc(db, 'notifications', notifId), {
              id: notifId,
              userId: targetPromo.vendorUid,
              type: `promo_${nextStatus}`.slice(0, 64),
              category: 'promotions',
              title: (nextStatus === 'active'
                ? `Promotion Live: ${targetPromo.listingTitle}`
                : `Promotion ${nextStatus}: ${targetPromo.listingTitle}`
              ).slice(0, 120),
              body: (rejectionReason
                ? `Promotion update: ${rejectionReason}`
                : nextStatus === 'active'
                  ? `"${targetPromo.listingTitle}" is now live at the top of Featured Products for ${durationDays} days.`
                  : nextStatus === 'ended'
                    ? `Your promotion for "${targetPromo.listingTitle}" has ended. Renew anytime.`
                    : `Your promotion for "${targetPromo.listingTitle}" was marked as ${nextStatus}.`
              ).slice(0, 300),
              actionUrl: '/sell?tab=promote',
              sourceEventId: `promo_${promoId}_${nextStatus}_${notifId.slice(-6)}`.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            });
          }

          const logId = createSafeId('log');
          batch.set(doc(db, 'adminAuditLogs', logId), {
            id: logId,
            adminUid: firebaseUser.uid,
            action: `Set promotion status to ${nextStatus}`,
            targetPath: `promotions/${promoId}`,
            note: (rejectionReason || `${durationDays} days`).slice(0, 300),
            createdAt: serverTimestamp(),
          });

          await batch.commit();
        } catch (err) {
          pushToast('Could not update promotion', err instanceof Error ? err.message : 'Please try again.', 'error');
          return;
        }
      }

      setPromotions((prev) =>
        prev.map((p) =>
          p.id === promoId
            ? {
                ...p,
                status: nextStatus,
                paymentStatus: nextStatus === 'active' ? 'verified' : p.paymentStatus,
                startsAt: nextStatus === 'active' ? nowIso : p.startsAt,
                expiresAt: nextStatus === 'active' ? expiresIso : p.expiresAt,
                endedAt: nextStatus === 'ended' ? nowIso : p.endedAt,
                approvedAt: nextStatus === 'active' ? nowIso : p.approvedAt,
                approvedBy: nextStatus === 'active' ? profile?.uid : p.approvedBy,
                rejectionReason,
                updatedAt: nowIso,
              }
            : p
        )
      );

      if (targetPromo.productId) {
        const updateProd = (prod: Product): Product => {
          if (prod.id !== targetPromo.productId) return prod;
          if (nextStatus === 'active') {
            return { ...prod, isSponsored: true, promotedUntil: expiresIso, activePromotionId: promoId, updatedAt: nowIso };
          }
          if (!prod.activePromotionId || prod.activePromotionId === promoId) {
            return { ...prod, isSponsored: false, promotedUntil: undefined, activePromotionId: undefined, updatedAt: nowIso };
          }
          return prod;
        };
        publicProductsRef.current = publicProductsRef.current.map(updateProd);
        ownedProductsRef.current = ownedProductsRef.current.map(updateProd);
        syncProductsFromRefs();
      }

      setAuditLogs((prev) => [
        {
          id: createSafeId('log'),
          adminUid: profile?.uid || 'admin',
          action: `Set promotion status to ${nextStatus}`,
          targetPath: `promotions/${promoId}`,
          note: rejectionReason,
          createdAt: nowIso,
        },
        ...prev,
      ]);
      pushToast(
        nextStatus === 'active' ? 'Promotion is Live!' : 'Promotion updated',
        nextStatus === 'active'
          ? `"${targetPromo.listingTitle}" is now boosted to Featured Products for ${durationDays} days.`
          : `Status set to ${nextStatus}.`,
        'success'
      );
    },
    [firebaseUser, isAdminFlag, isDemoMode, products, profile?.uid, promotions, pushToast, syncProductsFromRefs]
  );

  const trackPromotionImpression = useCallback(
    (promotionId: string, ownerUid?: string) => {
      if (!promotionId) return;
      if (ownerUid && (firebaseUser?.uid === ownerUid || profile?.uid === ownerUid)) return;
      if (trackedPromoImpressionsRef.current.has(promotionId)) return;
      try {
        const key = `yp_promo_imp_${promotionId}`;
        if (window.sessionStorage.getItem(key)) {
          trackedPromoImpressionsRef.current.add(promotionId);
          return;
        }
        window.sessionStorage.setItem(key, '1');
      } catch {
        // ignore storage restrictions
      }
      trackedPromoImpressionsRef.current.add(promotionId);

      if (firebaseUser && !isDemoMode) {
        void updateDoc(doc(db, 'promotions', promotionId), {
          impressionsCount: increment(1),
        }).catch(() => {});
      } else {
        setPromotions((prev) =>
          prev.map((p) => (p.id === promotionId ? { ...p, impressionsCount: (p.impressionsCount || 0) + 1 } : p))
        );
      }
    },
    [firebaseUser, isDemoMode, profile?.uid]
  );

  const trackPromotionProductView = useCallback(
    (promotionId: string, ownerUid?: string) => {
      if (!promotionId) return;
      if (ownerUid && (firebaseUser?.uid === ownerUid || profile?.uid === ownerUid)) return;
      if (trackedPromoViewsRef.current.has(promotionId)) return;
      try {
        const key = `yp_promo_view_${promotionId}`;
        if (window.sessionStorage.getItem(key)) {
          trackedPromoViewsRef.current.add(promotionId);
          return;
        }
        window.sessionStorage.setItem(key, '1');
      } catch {
        // ignore
      }
      trackedPromoViewsRef.current.add(promotionId);

      if (firebaseUser && !isDemoMode) {
        void updateDoc(doc(db, 'promotions', promotionId), {
          productViewsCount: increment(1),
        }).catch(() => {});
      } else {
        setPromotions((prev) =>
          prev.map((p) => (p.id === promotionId ? { ...p, productViewsCount: (p.productViewsCount || 0) + 1 } : p))
        );
      }
    },
    [firebaseUser, isDemoMode, profile?.uid]
  );

  const logPromotionDirectSale = useCallback(
    async (promoId: string, quantity: number, revenueKobo: number): Promise<boolean> => {
      const target = promotions.find((p) => p.id === promoId);
      if (!target || !profile || target.vendorUid !== profile.uid) return false;
      const safeQty = Math.max(1, Math.min(50, Math.round(quantity)));
      const safeRev = Math.max(0, Math.round(revenueKobo));
      const now = new Date().toISOString();

      if (firebaseUser && !isDemoMode) {
        try {
          await updateDoc(doc(db, 'promotions', promoId), {
            salesCount: increment(safeQty),
            salesRevenueKobo: increment(safeRev),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          pushToast('Could not log sale', err instanceof Error ? err.message : 'Please try again.', 'error');
          return false;
        }
      }

      setPromotions((prev) =>
        prev.map((p) =>
          p.id === promoId
            ? {
                ...p,
                salesCount: (p.salesCount || 0) + safeQty,
                salesRevenueKobo: (p.salesRevenueKobo || 0) + safeRev,
                updatedAt: now,
              }
            : p
        )
      );
      pushToast('Sale recorded', `Added ${safeQty} sale${safeQty > 1 ? 's' : ''} to campaign performance.`, 'success');
      return true;
    },
    [firebaseUser, isDemoMode, profile, promotions, pushToast]
  );

  // Blue Tick Verification Payment (₦1,000 review fee — manual review workflow)
  const submitBlueTickPayment = useCallback(
    async (input: {
      paymentMethod: VerificationPaymentMethod;
      paymentReference: string;
      payerName?: string;
      fullName?: string;
      idType?: VerificationRequest['idType'];
      idNumber?: string;
      idDocumentUrl?: string;
      selfieUrl?: string;
      businessProofUrl?: string;
      cacNumber?: string;
      proofImageUrl?: string;
    }): Promise<boolean> => {
      if (!profile || !myStore || profile.vendorStatus !== 'approved' || myStore.status !== 'active') {
        pushToast('Active store required', 'Only approved, active stores can apply for YardPlug Verified.', 'error');
        return false;
      }
      if (myStore.verified) {
        pushToast('Already verified', 'Your store already has an active Blue Tick.', 'info');
        return false;
      }
      const hasPending = verificationRequests.some(
        (r) => r.storeId === myStore.id && r.status === 'pending'
      );
      if (hasPending) {
        pushToast(
          'Application already submitted',
          'Your YardPlug Verified application is awaiting manual review.',
          'warning'
        );
        return false;
      }
      if (!isDemoMode && firebaseUser && !firebaseUser.emailVerified) {
        try {
          await firebaseUser.reload();
        } catch {
          // ignore reload errors
        }
      }
      if (!isDemoMode && (!firebaseUser || !firebaseUser.emailVerified)) {
        pushToast('Email verification required', 'Verify your email address before submitting verification.', 'error');
        return false;
      }

      const cleanRef = input.paymentReference.trim().slice(0, 120);
      if (cleanRef.length < 4) {
        pushToast('Reference required', 'Enter a valid Flutterwave payment reference (min 4 characters).', 'warning');
        return false;
      }
      const imgRegex = /^(https?:\/\/.+|data:image\/(jpeg|png|webp);base64,.+)$/;
      const validateImg = (raw: string | undefined, label: string): string | null => {
        const val = (raw || '').trim();
        if (!val) return '';
        if (!imgRegex.test(val)) {
          pushToast(`Invalid ${label}`, 'Upload a JPG/PNG/WebP image or valid image URL.', 'error');
          return null;
        }
        if (val.length > 250000) {
          pushToast(`${label} too large`, 'Please use a smaller compressed image (under 240 KB).', 'error');
          return null;
        }
        return val;
      };

      const cleanProof = validateImg(input.proofImageUrl, 'receipt image');
      if (cleanProof === null) return false;
      const cleanIdDoc = validateImg(input.idDocumentUrl, 'ID document image');
      if (cleanIdDoc === null) return false;
      const cleanSelfie = validateImg(input.selfieUrl, 'selfie image');
      if (cleanSelfie === null) return false;
      const cleanBizProof = validateImg(input.businessProofUrl, 'business proof image');
      if (cleanBizProof === null) return false;

      const cleanPayerName = (input.payerName || '').trim().slice(0, 100);
      const cleanFullName = (input.fullName || '').trim().slice(0, 100);
      const cleanIdNumber = (input.idNumber || '').trim().slice(0, 64);
      const cleanCac = (input.cacNumber || '').trim().slice(0, 40);

      const id = createSafeId('vreq');
      const now = new Date().toISOString();
      const record: VerificationRequest = {
        id,
        storeId: myStore.id,
        vendorUid: profile.uid,
        storeName: myStore.name.trim().slice(0, 100),
        amountKobo: BLUE_TICK_FEE_KOBO,
        paymentMethod: input.paymentMethod,
        paymentReference: cleanRef,
        payerName: cleanPayerName || undefined,
        fullName: cleanFullName || undefined,
        idType: input.idType || undefined,
        idNumber: cleanIdNumber || undefined,
        idDocumentUrl: cleanIdDoc || undefined,
        selfieUrl: cleanSelfie || undefined,
        businessProofUrl: cleanBizProof || undefined,
        cacNumber: cleanCac || undefined,
        proofImageUrl: cleanProof || undefined,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };

      if (firebaseUser && !isDemoMode) {
        const fsPayload: Record<string, unknown> = {
          id,
          storeId: myStore.id,
          vendorUid: firebaseUser.uid,
          storeName: record.storeName,
          amountKobo: BLUE_TICK_FEE_KOBO,
          paymentMethod: input.paymentMethod,
          paymentReference: cleanRef,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (cleanPayerName) fsPayload.payerName = cleanPayerName;
        if (cleanFullName) fsPayload.fullName = cleanFullName;
        if (input.idType) fsPayload.idType = input.idType;
        if (cleanIdNumber) fsPayload.idNumber = cleanIdNumber;
        if (cleanIdDoc) fsPayload.idDocumentUrl = cleanIdDoc;
        if (cleanSelfie) fsPayload.selfieUrl = cleanSelfie;
        if (cleanBizProof) fsPayload.businessProofUrl = cleanBizProof;
        if (cleanCac) fsPayload.cacNumber = cleanCac;
        if (cleanProof) fsPayload.proofImageUrl = cleanProof;

        try {
          await setDoc(doc(db, 'verificationRequests', id), fsPayload);
        } catch (err) {
          console.warn('Failed to submit Blue Tick application:', err);
          pushToast(
            'Could not submit application',
            err instanceof Error ? err.message : 'Please check your connection and try again.',
            'error'
          );
          return false;
        }

        // Send self-confirmation notification to the applicant
        const notifId = createSafeId('notif');
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          userId: firebaseUser.uid,
          type: 'blue_tick_submitted',
          category: 'updates',
          title: 'YardPlug Verified application submitted'.slice(0, 120),
          body: `Your verification request (${cleanRef}) for ${record.storeName} is awaiting manual review.`.slice(0, 300),
          actionUrl: '/sell?tab=bluetick',
          sourceEventId: `blue_tick_submit_${id}`.slice(0, 160),
          read: false,
          createdAt: serverTimestamp(),
        }).catch((err) => {
          console.warn('Could not create verification confirmation notification:', err);
        });
      }

      setVerificationRequests((prev) => [record, ...prev]);
      pushToast(
        'Verification application submitted',
        'Your YardPlug Verified review request is pending admin confirmation.',
        'success'
      );
      return true;
    },
    [firebaseUser, isDemoMode, myStore, profile, pushToast, verificationRequests]
  );

  const reviewBlueTickPayment = useCallback(
    async (
      requestId: string,
      decision: 'approved' | 'rejected',
      rejectionReason?: string,
      adminNote?: string
    ) => {
      if (!isAdminFlag || !firebaseUser) return;
      const req = verificationRequests.find((r) => r.id === requestId);
      if (!req || req.status !== 'pending') return;

      const now = new Date().toISOString();
      const cleanReason =
        decision === 'rejected'
          ? (rejectionReason || 'Verification criteria or payment could not be confirmed.').trim().slice(0, 300)
          : '';
      const cleanAdminNote = (adminNote || '').trim().slice(0, 500);

      if (!isDemoMode) {
        try {
          const batch = writeBatch(db);
          const reqPatch: Record<string, unknown> = {
            status: decision,
            reviewedBy: firebaseUser.uid,
            reviewedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          reqPatch.rejectionReason = decision === 'rejected' ? cleanReason : '';
          if (cleanAdminNote) reqPatch.adminNote = cleanAdminNote;
          batch.update(doc(db, 'verificationRequests', requestId), reqPatch);

          if (decision === 'approved') {
            batch.update(doc(db, 'stores', req.storeId), {
              verified: true,
              verifiedPaidAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          const logId = createSafeId('log');
          batch.set(doc(db, 'adminAuditLogs', logId), {
            id: logId,
            adminUid: firebaseUser.uid,
            action:
              decision === 'approved'
                ? 'Approved YardPlug Verified (Blue Tick)'
                : 'Declined YardPlug Verified request',
            targetPath: `verificationRequests/${requestId}`,
            note:
              decision === 'approved'
                ? `${req.storeName} · Ref ${req.paymentReference}${cleanAdminNote ? ` · ${cleanAdminNote}` : ''}`.slice(0, 400)
                : `${req.storeName} · ${cleanReason}`.slice(0, 400),
            createdAt: serverTimestamp(),
          });

          if (req.vendorUid) {
            const notifId = `notif_btick_${requestId}_${decision}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
            batch.set(doc(db, 'notifications', notifId), {
              id: notifId,
              userId: req.vendorUid,
              type: decision === 'approved' ? 'blue_tick_approved' : 'blue_tick_rejected',
              category: 'updates',
              title:
                decision === 'approved'
                  ? 'YardPlug Verified Blue Tick active!'
                  : 'YardPlug Verified request not approved',
              body:
                decision === 'approved'
                  ? `Your verification (${req.paymentReference}) was approved. ${req.storeName} now shows the Blue Tick across YardPlug.`
                  : `We could not approve request ${req.paymentReference}: ${cleanReason}`,
              actionUrl: '/sell',
              sourceEventId: `blue_tick_${requestId}_${decision}`.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            });
          }

          await batch.commit();
        } catch (err) {
          console.warn('Failed to review Blue Tick application:', err);
          pushToast(
            'Could not update verification',
            err instanceof Error ? err.message : 'Please try again.',
            'error'
          );
          return;
        }
      }

      setVerificationRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: decision,
                rejectionReason: decision === 'rejected' ? cleanReason : undefined,
                adminNote: cleanAdminNote || r.adminNote,
                reviewedBy: firebaseUser.uid,
                reviewedAt: now,
                updatedAt: now,
              }
            : r
        )
      );

      if (decision === 'approved') {
        const applyVerified = (list: Store[]) =>
          list.map((s) =>
            s.id === req.storeId
              ? { ...s, verified: true, verifiedPaidAt: now, updatedAt: now }
              : s
          );
        publicStoresRef.current = applyVerified(publicStoresRef.current);
        ownedStoresRef.current = applyVerified(ownedStoresRef.current);
        setStores(applyVerified);
        pushToast('Blue Tick activated', `${req.storeName} is now a Verified Seller.`, 'success');
      } else {
        pushToast('Request declined', req.storeName, 'info');
      }
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, verificationRequests]
  );

  // Hybrid Marketplace: Listing Packages CRUD (Admin only)
  const saveListingPackage = useCallback(
    async (pkg: ListingPackage): Promise<boolean> => {
      if (!isAdminFlag || !firebaseUser) {
        pushToast('Admin required', 'Only administrators can manage listing packages.', 'error');
        return false;
      }
      const cleanId = (pkg.id || createSafeId('pkg')).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
      const cleanPkg: ListingPackage = {
        id: cleanId,
        name: pkg.name.trim().slice(0, 100),
        description: (pkg.description || '').trim().slice(0, 300),
        priceKobo: Math.max(0, Math.round(pkg.priceKobo)),
        listingLimit: Math.max(1, Math.min(10000, Math.round(pkg.listingLimit))),
        durationDays: Math.max(1, Math.min(365, Math.round(pkg.durationDays))),
        isAvailable: Boolean(pkg.isAvailable),
        sortOrder: Math.max(0, Math.min(100, Math.round(pkg.sortOrder))),
      };
      if (cleanPkg.name.length < 2) {
        pushToast('Invalid package name', 'Enter at least 2 characters.', 'warning');
        return false;
      }
      if (!isDemoMode) {
        try {
          await setDoc(doc(db, 'listingPackages', cleanId), {
            ...cleanPkg,
            updatedAt: serverTimestamp(),
          });
          const logId = createSafeId('log');
          await setDoc(doc(db, 'adminAuditLogs', logId), {
            id: logId,
            adminUid: firebaseUser.uid,
            action: 'Saved listing package',
            targetPath: `listingPackages/${cleanId}`,
            note: `${cleanPkg.name} · ${formatNaira(cleanPkg.priceKobo)} · ${cleanPkg.listingLimit} listings`.slice(0, 400),
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          pushToast('Could not save package', err instanceof Error ? err.message : 'Please try again.', 'error');
          return false;
        }
      }
      setListingPackages((prev) => {
        const rest = prev.filter((p) => p.id !== cleanId);
        return [...rest, cleanPkg].sort((a, b) => a.sortOrder - b.sortOrder);
      });
      pushToast('Listing package saved', `${cleanPkg.name} updated.`, 'success');
      return true;
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast]
  );

  const deleteListingPackage = useCallback(
    async (pkgId: string): Promise<boolean> => {
      if (!isAdminFlag || !firebaseUser) return false;
      if (!isDemoMode) {
        try {
          await deleteDoc(doc(db, 'listingPackages', pkgId));
          const logId = createSafeId('log');
          await setDoc(doc(db, 'adminAuditLogs', logId), {
            id: logId,
            adminUid: firebaseUser.uid,
            action: 'Deleted listing package',
            targetPath: `listingPackages/${pkgId}`,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          pushToast('Could not delete package', err instanceof Error ? err.message : 'Please try again.', 'error');
          return false;
        }
      }
      setListingPackages((prev) => prev.filter((p) => p.id !== pkgId));
      pushToast('Package removed', 'Vendors will no longer see this package.', 'info');
      return true;
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast]
  );

  const activateListingPackagePurchase = useCallback(
    async (input: {
      packageId: string;
      paymentReference: string;
      flwTransactionId?: string;
      payerName?: string;
    }): Promise<boolean> => {
      if (!profile || !myStore || profile.vendorStatus !== 'approved' || myStore.status !== 'active') {
        pushToast('Active store required', 'Only active vendor stores can activate listing packages.', 'error');
        return false;
      }
      const cleanRef = input.paymentReference.trim();
      if (!/^YP-LP-[a-zA-Z0-9_-]{6,110}$/.test(cleanRef)) {
        pushToast('Invalid payment reference', 'Complete Flutterwave checkout first to activate this package.', 'error');
        return false;
      }
      const existingPurchase = listingPackagePurchases.find(
        (p) => p.storeId === myStore.id && p.paymentReference === cleanRef
      );
      if (existingPurchase) {
        return true;
      }
      const availablePackages = resolveAvailableListingPackages(listingPackages);
      const pkg = availablePackages.find((p) => p.id === input.packageId);
      if (!pkg) {
        pushToast('Package not found', 'Selected listing package is no longer available.', 'error');
        return false;
      }

      const purchaseId = `lpkg_${cleanRef.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 90)}`;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAtMs = nowMs + pkg.durationDays * 86_400_000;
      const expiresIso = new Date(expiresAtMs).toISOString();
      const cleanPayerName = (input.payerName || '').trim().slice(0, 100);
      const cleanFlwTxId = (input.flwTransactionId || '').trim().slice(0, 80);

      const record: ListingPackagePurchase = {
        id: purchaseId,
        storeId: myStore.id,
        vendorUid: profile.uid,
        storeName: myStore.name.trim().slice(0, 100),
        packageId: pkg.id,
        packageName: pkg.name.slice(0, 100),
        amountKobo: Math.max(0, Math.round(pkg.priceKobo)),
        listingLimit: pkg.listingLimit,
        durationDays: pkg.durationDays,
        paymentMethod: 'flutterwave',
        paymentStatus: 'verified',
        paymentReference: cleanRef,
        flwTransactionId: cleanFlwTxId || undefined,
        payerName: cleanPayerName || undefined,
        activatedAt: nowIso,
        expiresAt: expiresIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (firebaseUser && !isDemoMode) {
        try {
          const batch = writeBatch(db);
          const fsDoc: Record<string, unknown> = {
            id: purchaseId,
            storeId: myStore.id,
            vendorUid: firebaseUser.uid,
            storeName: record.storeName,
            packageId: pkg.id,
            packageName: record.packageName,
            amountKobo: record.amountKobo,
            listingLimit: pkg.listingLimit,
            durationDays: pkg.durationDays,
            paymentMethod: 'flutterwave',
            paymentStatus: 'verified',
            paymentReference: cleanRef,
            expiresAt: Timestamp.fromMillis(expiresAtMs),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (cleanFlwTxId) fsDoc.flwTransactionId = cleanFlwTxId;
          if (cleanPayerName) fsDoc.payerName = cleanPayerName;
          batch.set(doc(db, 'listingPackagePurchases', purchaseId), fsDoc);

          batch.update(doc(db, 'stores', myStore.id), {
            listingAllowance: pkg.listingLimit,
            activePackageId: pkg.id,
            activePackageName: record.packageName,
            activePackagePurchaseId: purchaseId,
            packageExpiresAt: Timestamp.fromMillis(expiresAtMs),
            updatedAt: serverTimestamp(),
          });

          const notifId = `notif_lpkg_${purchaseId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
          batch.set(doc(db, 'notifications', notifId), {
            id: notifId,
            userId: firebaseUser.uid,
            type: 'listing_package_activated',
            category: 'updates',
            title: `${record.packageName} activated`,
            body: `${record.storeName} can now publish up to ${pkg.listingLimit} active product listings for ${pkg.durationDays} days.`,
            actionUrl: '/sell?tab=products',
            sourceEventId: `listing_pkg_${purchaseId}`.slice(0, 160),
            read: false,
            createdAt: serverTimestamp(),
          });

          await batch.commit();
        } catch (err) {
          console.warn('Failed to activate listing package:', err);
          pushToast(
            'Could not activate package',
            err instanceof Error ? err.message : 'Please try verifying again or contact support.',
            'error'
          );
          return false;
        }
      }

      setListingPackagePurchases((prev) =>
        prev.some((p) => p.id === purchaseId) ? prev : [record, ...prev]
      );
      const applyPackageToStore = (list: Store[]) =>
        list.map((s) =>
          s.id === myStore.id
            ? {
                ...s,
                listingAllowance: pkg.listingLimit,
                activePackageId: pkg.id,
                activePackageName: record.packageName,
                activePackagePurchaseId: purchaseId,
                packageExpiresAt: expiresIso,
                updatedAt: nowIso,
              }
            : s
        );
      publicStoresRef.current = applyPackageToStore(publicStoresRef.current);
      ownedStoresRef.current = applyPackageToStore(ownedStoresRef.current);
      setStores(applyPackageToStore);
      pushToast(
        `${record.packageName} active!`,
        `You can now list up to ${pkg.listingLimit} active products for ${pkg.durationDays} days.`,
        'success'
      );
      return true;
    },
    [firebaseUser, isDemoMode, listingPackagePurchases, listingPackages, myStore, profile, pushToast]
  );

  // Hybrid Marketplace: Checkout Coming Soon Waitlist
  const subscribeToCheckoutWaitlist = useCallback(
    async (
      email: string,
      phone?: string,
      notifyPreferences: 'both' | 'in_app' | 'email' = 'both',
      source: CheckoutWaitlistEntry['source'] = 'checkout_page'
    ): Promise<{ ok: boolean; message: string }> => {
      const cleanEmail = email.trim().slice(0, 160);
      const cleanPhone = (phone || '').trim().slice(0, 32);
      if (cleanEmail.length < 3 && cleanPhone.length < 7) {
        return { ok: false, message: 'Provide a valid email or phone number.' };
      }

      const id = createSafeId('wl');
      const nowIso = new Date().toISOString();
      const entry: CheckoutWaitlistEntry = {
        id,
        userId: firebaseUser?.uid || profile?.uid,
        email: cleanEmail,
        phone: cleanPhone || undefined,
        notifyPreferences,
        source,
        createdAt: nowIso,
      };

      if (firebaseConfigured && !isDemoMode) {
        try {
          const payload: Record<string, unknown> = {
            id,
            email: cleanEmail,
            notifyPreferences,
            source,
            createdAt: serverTimestamp(),
          };
          if (cleanPhone) payload.phone = cleanPhone;
          if (firebaseUser) payload.userId = firebaseUser.uid;
          await setDoc(doc(db, 'checkoutWaitlist', id), payload);

          if (firebaseUser) {
            const notifId = createSafeId('notif_wl');
            await setDoc(doc(db, 'notifications', notifId), {
              id: notifId,
              userId: firebaseUser.uid,
              type: 'checkout_waitlist',
              category: 'updates',
              title: 'Checkout launch alert enabled',
              body: 'You are on the YardPlug list! We will notify you here as soon as integrated online checkout launches.',
              actionUrl: '/checkout',
              sourceEventId: `checkout_waitlist_${id}`.slice(0, 160),
              read: false,
              createdAt: serverTimestamp(),
            }).catch((err) => {
              console.warn('Waitlist notification write warning:', err);
            });
          }
        } catch (err) {
          console.warn('Waitlist write warning:', err);
        }
      }

      setCheckoutWaitlist((prev) => [entry, ...prev]);
      return {
        ok: true,
        message: 'We will notify you right here when integrated checkout launches on YardPlug.',
      };
    },
    [firebaseUser, isDemoMode, profile?.uid]
  );

  // Admin: Toggle Sponsored label on a product or service
  const toggleListingSponsored = useCallback(
    async (type: 'product' | 'service', id: string, isSponsored: boolean) => {
      if (!isAdminFlag || !firebaseUser) return;
      const coll = type === 'product' ? 'products' : 'services';
      if (!isDemoMode) {
        try {
          await updateDoc(doc(db, coll, id), {
            isSponsored,
            updatedAt: serverTimestamp(),
          });
          const logId = createSafeId('log');
          await setDoc(doc(db, 'adminAuditLogs', logId), {
            id: logId,
            adminUid: firebaseUser.uid,
            action: isSponsored ? `Marked ${type} as Sponsored` : `Removed Sponsored tag from ${type}`,
            targetPath: `${coll}/${id}`,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          pushToast('Could not update listing', err instanceof Error ? err.message : 'Please try again.', 'error');
          return;
        }
      }
      if (type === 'product') {
        publicProductsRef.current = publicProductsRef.current.map((p) => (p.id === id ? { ...p, isSponsored } : p));
        ownedProductsRef.current = ownedProductsRef.current.map((p) => (p.id === id ? { ...p, isSponsored } : p));
        syncProductsFromRefs();
      } else {
        publicServicesRef.current = publicServicesRef.current.map((s) => (s.id === id ? { ...s, isSponsored } : s));
        ownedServicesRef.current = ownedServicesRef.current.map((s) => (s.id === id ? { ...s, isSponsored } : s));
        syncServicesFromRefs();
      }
      pushToast(isSponsored ? 'Marked as Sponsored' : 'Sponsored tag removed', `${type} visibility updated.`, 'success');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast, syncProductsFromRefs, syncServicesFromRefs]
  );

  // Admin Campaigns
  const createNotificationCampaign = useCallback(
    async (input: {
      title: string;
      message: string;
      audience: CampaignAudience;
      targetValue?: string;
      actionUrl?: string;
      scheduledAt?: string;
    }) => {
      if (!isAdminFlag || !profile) return;
      const id = createSafeId('camp');
      const now = new Date().toISOString();
      const status: NotificationCampaign['status'] = input.scheduledAt ? 'scheduled' : 'draft';
      const campaign: NotificationCampaign = {
        id,
        title: input.title.trim().slice(0, 120),
        message: input.message.trim().slice(0, 300),
        audience: input.audience,
        targetValue: input.targetValue?.trim() || undefined,
        actionUrl: input.actionUrl?.trim() || '/explore',
        status,
        scheduledAt: input.scheduledAt || undefined,
        createdBy: profile.uid,
        createdAt: now,
      };
      if (firebaseUser && !isDemoMode) {
        const fsDoc: Record<string, unknown> = {
          id,
          title: campaign.title,
          message: campaign.message,
          audience: campaign.audience,
          status: campaign.status,
          createdBy: profile.uid,
          createdAt: serverTimestamp(),
        };
        if (campaign.targetValue) fsDoc.targetValue = campaign.targetValue;
        if (campaign.actionUrl) fsDoc.actionUrl = campaign.actionUrl;
        if (campaign.scheduledAt) {
          const parsed = new Date(campaign.scheduledAt);
          if (!Number.isNaN(parsed.getTime())) {
            fsDoc.scheduledAt = Timestamp.fromDate(parsed);
          }
        }
        await setDoc(doc(db, 'notificationCampaigns', id), fsDoc);
      }
      setCampaigns((prev) => [campaign, ...prev]);
      setAuditLogs((prev) => [
        {
          id: createSafeId('log'),
          adminUid: profile.uid,
          action: status === 'scheduled' ? 'Scheduled notification campaign' : 'Created campaign draft',
          targetPath: `notificationCampaigns/${id}`,
          note: `${campaign.audience}: ${campaign.title}`,
          createdAt: now,
        },
        ...prev,
      ]);
      pushToast(
        status === 'scheduled' ? 'Campaign scheduled' : 'Campaign draft saved',
        'Scheduled campaigns are dispatched by the deployed Cloud Functions scheduler.',
        'success'
      );
    },
    [firebaseUser, isAdminFlag, isDemoMode, profile, pushToast]
  );

  const cancelNotificationCampaign = useCallback(
    async (campaignId: string) => {
      if (!isAdminFlag) return;
      if (firebaseUser && !isDemoMode) {
        await updateDoc(doc(db, 'notificationCampaigns', campaignId), {
          status: 'cancelled',
        }).catch(() => {});
      }
      setCampaigns((prev) => prev.map((c) => (c.id === campaignId ? { ...c, status: 'cancelled' } : c)));
      pushToast('Campaign cancelled', undefined, 'info');
    },
    [firebaseUser, isAdminFlag, isDemoMode, pushToast]
  );

  const previewNotificationCampaign = useCallback(
    (campaignId: string) => {
      const camp = campaigns.find((c) => c.id === campaignId);
      if (!camp) return;
      setNotifications((prev) => [
        {
          id: createSafeId('notif'),
          userId: profile?.uid || 'admin',
          type: 'admin_campaign_preview',
          category: 'promotions',
          title: `[Preview] ${camp.title}`,
          body: camp.message,
          actionUrl: camp.actionUrl || '/explore',
          read: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      pushToast('Preview added', 'Check your Notification Centre to inspect how this alert renders.', 'info');
    },
    [campaigns, profile?.uid, pushToast]
  );

  const cartCount = useMemo(() => cart.reduce((acc, i) => acc + i.quantity, 0), [cart]);
  const cartSubtotalKobo = useMemo(
    () => cart.reduce((acc, i) => acc + i.priceKobo * i.quantity, 0),
    [cart]
  );
  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );
  const unreadMessagesCount = useMemo(() => {
    if (!profile) return 0;
    return conversations.reduce((acc, c) => {
      if (c.buyerUid === profile.uid) return acc + c.buyerUnreadCount;
      if (c.vendorUid === profile.uid) return acc + c.vendorUnreadCount;
      return acc;
    }, 0);
  }, [conversations, profile]);

  const adminSupportUnreadCount = useMemo(
    () => supportThreads.reduce((acc, t) => acc + (t.adminUnreadCount || 0), 0),
    [supportThreads]
  );
  const userSupportUnreadCount = mySupportThread?.userUnreadCount ?? 0;

  const value: MarketplaceContextValue = {
    authReady,
    firebaseUser,
    profile,
    isDemoMode,
    isAdmin: isAdminFlag,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerification,
    logout,
    enableDemoMode,
    updateUserProfile,
    location,
    setLocation,
    notifications,
    notificationsLoading,
    notificationsError,
    hasMoreNotifications,
    loadMoreNotifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    clearAllNotifications,
    sendTestNotification,
    notificationPrefs,
    updateNotificationPreferences,
    resetNotificationPreferences,
    pushCapability,
    refreshPushCapability,
    deviceTokens,
    enablePushOnThisDevice,
    disableDeviceToken,
    removeDeviceToken,
    userInterests,
    toggleFollowStore,
    toggleFavouriteCategory,
    toggleLocationInterest,
    conversations,
    conversationsLoading,
    unreadMessagesCount,
    myPresence,
    reportPresence,
    startOrOpenConversation,
    sendMessage,
    editMessage,
    deleteMessage,
    markConversationRead,
    mySupportThread,
    supportThreads,
    supportThreadsLoading,
    adminSupportUnreadCount,
    userSupportUnreadCount,
    sendSupportMessage,
    editSupportMessage,
    deleteSupportMessage,
    markSupportThreadRead,
    updateSupportThreadStatus,
    promotions,
    submitPromotion,
    renewPromotion,
    deletePromotion,
    updatePromotionStatus,
    trackPromotionImpression,
    trackPromotionProductView,
    logPromotionDirectSale,
    listingPackages,
    listingPackagePurchases,
    saveListingPackage,
    deleteListingPackage,
    activateListingPackagePurchase,
    checkoutWaitlist,
    subscribeToCheckoutWaitlist,
    toggleListingSponsored,
    campaigns,
    deliveryLogs,
    notificationJobs,
    createNotificationCampaign,
    cancelNotificationCampaign,
    previewNotificationCampaign,
    categories,
    stores,
    products,
    services,
    reviews,
    storesLoaded,
    productsLoaded,
    servicesLoaded,
    catalogLoaded: storesLoaded && productsLoaded && servicesLoaded,
    favorites,
    toggleFavorite,
    addReview,
    cart,
    cartCount,
    cartStoreId: cart[0]?.storeId ?? null,
    cartStoreName: cart[0]?.storeName ?? null,
    cartSubtotalKobo,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    pendingCartConflict,
    confirmReplaceCart,
    cancelReplaceCart,
    orders,
    bookings,
    placeOrder,
    recordDirectSale,
    verifyPaymentSimulation,
    updateOrderStatus,
    deleteOrder,
    createBooking,
    updateBookingStatus,
    vendorApplications,
    myApplication,
    myStore,
    submitVendorApplication,
    addVendorProduct,
    updateVendorProduct,
    removeVendorProduct,
    addVendorService,
    updateVendorService,
    removeVendorService,
    updateStoreSettings,
    verificationRequests,
    submitBlueTickPayment,
    reviewBlueTickPayment,
    reports,
    auditLogs,
    startReviewVendorApplication,
    requestMoreInfoVendorApplication,
    approveVendorApplication,
    rejectVendorApplication,
    suspendVendor,
    restoreVendor,
    addVendorInternalNote,
    moderateListing,
    submitReport,
    resolveReport,
    toasts,
    pushToast,
    dismissToast,
  };

  return (
    <MarketplaceContext.Provider value={value}>
      {children}
    </MarketplaceContext.Provider>
  );
};

export function useMarketplace(): MarketplaceContextValue {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error('useMarketplace must be used inside MarketplaceProvider');
  }
  return ctx;
}
