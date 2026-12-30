import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { sendEmailVerification } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Globe,
  KeyRound,
  Image as ImageIcon,
  Lock,
  Mail,
  MailCheck,
  MapPin,
  MessageSquare,
  Moon,
  Package,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Save,
  SearchCheck,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Sun,
  Sunset,
  Trash2,
  UploadCloud,
  User as UserIcon,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { AuthCheckingState } from '../../components/AuthCheckingState';
import { BusinessHoursPicker } from '../../components/BusinessHoursPicker';
import { ListingVisual } from '../../components/ListingVisual';
import { DualPresenceBar } from '../../components/PresenceBadge';
import { VerificationBadge, VerifiedBlueTick } from '../../components/VerificationBadge';
import { WhySellShowcase } from './WhySellShowcase';
import {
  FREE_LISTING_ALLOWANCE,
  getEffectiveListingAllowance,
  getStorePackageDaysRemaining,
  isStorePackageActive,
  resolveAvailableListingPackages,
} from '../../constants/listingPackages';
import {
  PROMOTION_PLANS,
  getEffectivePromotionStatus,
  getPromotionDaysRemaining,
  getPromotionPlanById,
} from '../../constants/promotionPlans';
import { usePresenceMap } from '../../hooks/usePresence';
import {
  getFlutterwaveStatus,
  initiateBlueTickFlutterwavePayment,
  initiateListingPackageFlutterwavePayment,
  initiatePromotionFlutterwavePayment,
  verifyFlutterwavePayment,
  type FlutterwaveVerifyResult,
} from '../../services/payments';
import {
  MAX_EVIDENCE_FILES,
  deleteVendorEvidence,
  formatFileSize,
  uploadVendorEvidence,
  validateEvidenceFile,
} from '../../services/vendorEvidence';
import type {
  CategorySlug,
  ListingPackage,
  ListingStatus,
  Product,
  PromotionPlanId,
  Service,
  VendorApplication,
  VendorEvidenceFile,
  VendorType,
} from '../../types/marketplace';
import {
  BLUE_TICK_FEE_KOBO,
  NIGERIA_LOCATIONS,
  createSafeId,
  formatDateUTC,
  formatNaira,
  nairaToKobo,
} from '../../utils/format';
import { compressListingImage } from '../../utils/imageUpload';
import { getStoreRatingStats } from '../../utils/ratings';
import { isValidWhatsAppNumber } from '../../utils/whatsapp';

type VendorTab = 'overview' | 'products' | 'services' | 'orders' | 'bookings' | 'promote' | 'bluetick' | 'settings';

const WIZARD_STEPS = [
  { id: 1, label: 'Contact' },
  { id: 2, label: 'Business' },
  { id: 3, label: 'Portfolio' },
  { id: 4, label: 'Review' },
] as const;

export const SellPage: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    profile,
    myApplication,
    myStore,
    products,
    services,
    orders,
    bookings,
    reviews,
    categories,
    submitVendorApplication,
    addVendorProduct,
    updateVendorProduct,
    removeVendorProduct,
    addVendorService,
    updateVendorService,
    removeVendorService,
    updateOrderStatus,
    deleteOrder,
    recordDirectSale,
    updateBookingStatus,
    updateStoreSettings,
    unreadCount,
    unreadMessagesCount,
    promotions,
    submitPromotion,
    renewPromotion,
    deletePromotion,
    logPromotionDirectSale,
    listingPackages,
    listingPackagePurchases,
    activateListingPackagePurchase,
    verificationRequests,
    submitBlueTickPayment,
    pushToast,
  } = useMarketplace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState<VendorTab>(() => {
    const t = searchParams.get('tab');
    if (t === 'bluetick') return 'bluetick';
    if (t === 'promote') return 'promote';
    if (t === 'products') return 'products';
    return 'overview';
  });
  const [editingApplication, setEditingApplication] = useState(false);
  const [showVendorIntro, setShowVendorIntro] = useState(() => searchParams.get('apply') !== '1');
  const [step, setStep] = useState<number>(1);
  const [submitting, setSubmitting] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [refreshingEmail, setRefreshingEmail] = useState(false);
  const [emailVerifiedLocal, setEmailVerifiedLocal] = useState<boolean>(
    Boolean(firebaseUser?.emailVerified)
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [pickupCodeInput, setPickupCodeInput] = useState<Record<string, string>>({});
  const [orderFilterTab, setOrderFilterTab] = useState<'all' | 'pending' | 'paid' | 'completed'>('all');
  const [confirmDeleteOrderId, setConfirmDeleteOrderId] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);

  // Stable draft application ID so evidence uploads map cleanly to the same Storage folder
  const stableAppIdRef = useRef<string>(myApplication?.id || createSafeId('app'));
  const activeAppId = myApplication?.id || stableAppIdRef.current;

  // Onboarding wizard state
  const [fullName, setFullName] = useState(
    myApplication?.fullName || profile?.displayName || ''
  );
  const [bizPhone, setBizPhone] = useState(
    myApplication?.phoneNumber || myApplication?.contactPhone || profile?.phone || ''
  );
  const [bizName, setBizName] = useState(myApplication?.businessName || '');
  const [vendorType, setVendorType] = useState<VendorType>(
    myApplication?.vendorType || 'individual'
  );
  const [bizCat, setBizCat] = useState(myApplication?.category || 'Fashion');
  const [bizDesc, setBizDesc] = useState(myApplication?.description || '');
  const [bizLoc, setBizLoc] = useState(myApplication?.location || 'Oye-Ekiti');
  const [bizAddress, setBizAddress] = useState(myApplication?.address || '');
  const [offerings, setOfferings] = useState(myApplication?.offerings || '');
  const [cacNumber, setCacNumber] = useState(myApplication?.cacNumber || '');
  const [kycNote, setKycNote] = useState(myApplication?.kycNote || '');
  const [evidenceFiles, setEvidenceFiles] = useState<VendorEvidenceFile[]>(
    myApplication?.evidenceFiles || []
  );
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);

  // Add / Edit Product form state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pCat, setPCat] = useState<CategorySlug>('fashion');
  const [pPrice, setPPrice] = useState('');
  const [pStock, setPStock] = useState('10');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pStatus, setPStatus] = useState<ListingStatus>('active');
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<string | null>(null);
  const [publishingProduct, setPublishingProduct] = useState(false);
  const [productFormError, setProductFormError] = useState<string | null>(null);
  const [sellingProductId, setSellingProductId] = useState<string | null>(null);
  const [saleQty, setSaleQty] = useState('1');
  const [saleAmountNaira, setSaleAmountNaira] = useState('');
  const [saleAmountEdited, setSaleAmountEdited] = useState(false);
  const [saleBuyerName, setSaleBuyerName] = useState('');
  const [saleMarkSoldOut, setSaleMarkSoldOut] = useState(false);
  const [recordingSale, setRecordingSale] = useState(false);
  const [showQuickSaleForm, setShowQuickSaleForm] = useState(false);
  const [quickSaleProductId, setQuickSaleProductId] = useState('');
  const [publishingService, setPublishingService] = useState(false);
  const [serviceFormError, setServiceFormError] = useState<string | null>(null);

  // Add / Edit Service form state
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [sTitle, setSTitle] = useState('');
  const [sDesc, setSDesc] = useState('');
  const [sCat, setSCat] = useState<CategorySlug>('beauty');
  const [sPrice, setSPrice] = useState('');
  const [sDuration, setSDuration] = useState('60');
  const [sSlots, setSSlots] = useState('Tomorrow · 10:00 AM, Tomorrow · 2:00 PM, Sat · 11:00 AM');
  const [sImageUrl, setSImageUrl] = useState('');
  const [sStatus, setSStatus] = useState<ListingStatus>('active');
  const [confirmDeleteServiceId, setConfirmDeleteServiceId] = useState<string | null>(null);

  // Store settings
  const [storeName, setStoreName] = useState(myStore?.name || '');
  const [storeTagline, setStoreTagline] = useState(myStore?.tagline || '');
  const [storeDesc, setStoreDesc] = useState(myStore?.description || '');
  const [storeCategory, setStoreCategory] = useState(myStore?.category || 'Fashion');
  const [storeLoc, setStoreLoc] = useState(myStore?.location || 'Oye-Ekiti');
  const [storeAddress, setStoreAddress] = useState(myStore?.address || '');
  const [storeHours, setStoreHours] = useState(myStore?.businessHours || '');
  const [storePhone, setStorePhone] = useState(myStore?.contactPhone || '');
  const [storeWhatsappPhone, setStoreWhatsappPhone] = useState(myStore?.whatsappPhone || '');
  const [storeEnableWhatsApp, setStoreEnableWhatsApp] = useState(Boolean(myStore?.enableWhatsAppContact));
  const [storeEmail, setStoreEmail] = useState(myStore?.contactEmail || '');
  const [storeSocial, setStoreSocial] = useState(myStore?.socialHandle || '');
  const [storeLogoUrl, setStoreLogoUrl] = useState(myStore?.logoUrl || '');
  const [storeBannerUrl, setStoreBannerUrl] = useState(myStore?.bannerUrl || '');
  const [savingStoreSettings, setSavingStoreSettings] = useState(false);
  const [storeSettingsError, setStoreSettingsError] = useState<string | null>(null);

  useEffect(() => {
    if (!myStore) return;
    setStoreName(myStore.name || '');
    setStoreTagline(myStore.tagline || '');
    setStoreDesc(myStore.description || '');
    setStoreCategory(myStore.category || 'Fashion');
    setStoreLoc(myStore.location || 'Oye-Ekiti');
    setStoreAddress(myStore.address || '');
    setStoreHours(myStore.businessHours || '');
    setStorePhone(myStore.contactPhone || '');
    setStoreWhatsappPhone(myStore.whatsappPhone || '');
    setStoreEnableWhatsApp(Boolean(myStore.enableWhatsAppContact));
    setStoreEmail(myStore.contactEmail || '');
    setStoreSocial(myStore.socialHandle || '');
    setStoreLogoUrl(myStore.logoUrl || '');
    setStoreBannerUrl(myStore.bannerUrl || '');
  }, [myStore?.id, myStore?.updatedAt]);

  // YardPlug Promote state
  const [promoProductId, setPromoProductId] = useState('');
  const [promoTitle, setPromoTitle] = useState('');
  const [promoPlanId, setPromoPlanId] = useState<PromotionPlanId>('promo_3d');
  const [promoPayRef, setPromoPayRef] = useState('');
  const [promoPayerName, setPromoPayerName] = useState(profile?.displayName || '');
  const [promoError, setPromoError] = useState<string | null>(null);
  const [submittingPromo, setSubmittingPromo] = useState(false);
  const [generatingPromoFlw, setGeneratingPromoFlw] = useState(false);
  const [promoFlwUrl, setPromoFlwUrl] = useState<string | null>(null);
  const [promoFlwTxRef, setPromoFlwTxRef] = useState('');
  const [promoFlwNote, setPromoFlwNote] = useState<string | null>(null);
  const [verifyingPromoFlw, setVerifyingPromoFlw] = useState(false);
  const [promoFlwVerified, setPromoFlwVerified] = useState<FlutterwaveVerifyResult | null>(null);
  const [renewingPromoId, setRenewingPromoId] = useState<string | null>(null);
  const [confirmDeletePromoId, setConfirmDeletePromoId] = useState<string | null>(null);
  const [deletingPromoId, setDeletingPromoId] = useState<string | null>(null);
  const [loggingSalePromoId, setLoggingSalePromoId] = useState<string | null>(null);
  const [logSaleQty, setLogSaleQty] = useState('1');
  const [savingDirectSale, setSavingDirectSale] = useState(false);

  // Paid YardPlug Verified / Blue Tick (₦1,000 review fee) state
  const [blueTickRef, setBlueTickRef] = useState('');
  const [blueTickPayer, setBlueTickPayer] = useState(profile?.displayName || '');
  const [btFullName, setBtFullName] = useState(myApplication?.fullName || profile?.displayName || '');
  const [btIdType, setBtIdType] = useState<'student_id' | 'national_id' | 'voters_card' | 'drivers_license' | 'passport'>('student_id');
  const [btIdNumber, setBtIdNumber] = useState('');
  const [btIdDocUrl, setBtIdDocUrl] = useState('');
  const [btBizProofUrl, setBtBizProofUrl] = useState('');
  const [btCacNumber, setBtCacNumber] = useState(myApplication?.cacNumber || '');
  const [blueTickError, setBlueTickError] = useState<string | null>(null);
  const [submittingBlueTick, setSubmittingBlueTick] = useState(false);
  const [generatingFlwRef, setGeneratingFlwRef] = useState(false);
  const [flwConfigured, setFlwConfigured] = useState<boolean | null>(null);
  const [flwPaymentUrl, setFlwPaymentUrl] = useState<string | null>(null);
  const [flwTxRef, setFlwTxRef] = useState('');
  const [flwStatusNote, setFlwStatusNote] = useState<string | null>(null);
  const [verifyingFlw, setVerifyingFlw] = useState(false);
  const [flwVerifiedResult, setFlwVerifiedResult] = useState<FlutterwaveVerifyResult | null>(null);
  const handledFlwReturnRef = useRef<string>('');

  // Listing Package Flutterwave upgrade state
  const [selectedPkgId, setSelectedPkgId] = useState('');
  const [pkgFlwLoadingId, setPkgFlwLoadingId] = useState<string | null>(null);
  const [pkgFlwUrl, setPkgFlwUrl] = useState<string | null>(null);
  const [pkgFlwTxRef, setPkgFlwTxRef] = useState('');
  const [pkgFlwNote, setPkgFlwNote] = useState<string | null>(null);
  const [pkgFlwError, setPkgFlwError] = useState<string | null>(null);
  const [verifyingPkgFlw, setVerifyingPkgFlw] = useState(false);

  // Overview hub UI state & smooth scroll targets
  const [overviewStatusExpanded, setOverviewStatusExpanded] = useState(false);
  const [overviewSection, setOverviewSection] = useState<'hub' | 'reviews' | 'insights'>('hub');
  const listingPackagesRef = useRef<HTMLDivElement | null>(null);
  const productFormRef = useRef<HTMLFormElement | null>(null);

  const isEmailVerified = Boolean(firebaseUser?.emailVerified || emailVerifiedLocal);
  const accountEmail = firebaseUser?.email || profile?.email || '';

  useEffect(() => {
    if (tab !== 'bluetick' && tab !== 'promote' && tab !== 'products') return;
    let cancelled = false;
    void getFlutterwaveStatus().then((status) => {
      if (!cancelled) {
        setFlwConfigured(status.configured);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    const txRef = (searchParams.get('tx_ref') || '').trim();
    const transactionId = (searchParams.get('transaction_id') || '').trim();
    const statusParam = (searchParams.get('status') || '').trim().toLowerCase();

    if (paramTab === 'bluetick') {
      setTab('bluetick');
    } else if (paramTab === 'promote') {
      setTab('promote');
    } else if (paramTab === 'products') {
      setTab('products');
    }

    if (!myStore || (!txRef && !transactionId)) return;
    const returnKey = `${txRef}:${transactionId}:${statusParam}`;
    if (handledFlwReturnRef.current === returnKey) return;
    handledFlwReturnRef.current = returnKey;

    const isListingPkgReturn = paramTab === 'products' || txRef.startsWith('YP-LP-');
    if (isListingPkgReturn) {
      setTab('products');
      if (txRef) {
        setPkgFlwTxRef(txRef);
      }
      let draftPackageId: string | undefined;
      try {
        const rawDraft = window.sessionStorage.getItem('yp_lp_flw_draft');
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft) as { packageId?: string };
          if (parsed.packageId) {
            draftPackageId = parsed.packageId;
            setSelectedPkgId(parsed.packageId);
          }
        }
      } catch {
        // ignore storage errors
      }

      if (statusParam === 'cancelled' || statusParam === 'canceled') {
        setPkgFlwNote('Flutterwave checkout was cancelled before payment completed.');
        const next = new URLSearchParams(searchParams);
        next.delete('status');
        next.delete('transaction_id');
        next.delete('tx_ref');
        setSearchParams(next, { replace: true });
        return;
      }

      setVerifyingPkgFlw(true);
      setPkgFlwError(null);
      setPkgFlwNote('Confirming your listing package payment with Flutterwave…');
      void verifyFlutterwavePayment({
        transactionId: transactionId || undefined,
        txRef: txRef || undefined,
        storeId: myStore.id,
        purpose: 'listing_package',
        packageId: draftPackageId,
      })
        .then(async (res) => {
          setFlwConfigured(res.configured);
          if (res.reference) {
            setPkgFlwTxRef(res.reference);
          }
          const resolvedPkgId = res.packageId || draftPackageId || '';
          if (resolvedPkgId) {
            setSelectedPkgId(resolvedPkgId);
          }
          if (res.verified && res.reference && resolvedPkgId) {
            const activated = await activateListingPackagePurchase({
              packageId: resolvedPkgId,
              paymentReference: res.reference,
              flwTransactionId: res.transactionId,
              payerName: res.payerName,
            });
            if (activated) {
              setPkgFlwUrl(null);
              setPkgFlwNote(null);
              setPkgFlwTxRef('');
              try {
                window.sessionStorage.removeItem('yp_lp_flw_draft');
              } catch {
                // ignore
              }
            }
          } else {
            setPkgFlwNote(res.message || 'Could not confirm listing package payment yet.');
          }
        })
        .finally(() => {
          setVerifyingPkgFlw(false);
          const next = new URLSearchParams(searchParams);
          next.delete('status');
          next.delete('transaction_id');
          next.delete('tx_ref');
          setSearchParams(next, { replace: true });
        });
      return;
    }

    const isPromoReturn = paramTab === 'promote' || txRef.startsWith('YP-PR-');

    if (isPromoReturn) {
      setTab('promote');
      if (txRef) {
        setPromoFlwTxRef(txRef);
        setPromoPayRef(txRef);
      }

      let draftPlanId: PromotionPlanId | undefined;
      let draftProductId: string | undefined;
      try {
        const rawDraft = window.sessionStorage.getItem('yp_promo_flw_draft');
        if (rawDraft) {
          const parsed = JSON.parse(rawDraft) as {
            renewPromoId?: string;
            productId?: string;
            productTitle?: string;
            planId?: PromotionPlanId;
          };
          if (parsed.renewPromoId) setRenewingPromoId(parsed.renewPromoId);
          if (parsed.productId) {
            draftProductId = parsed.productId;
            setPromoProductId(parsed.productId);
          }
          if (parsed.productTitle) setPromoTitle(parsed.productTitle);
          if (parsed.planId && getPromotionPlanById(parsed.planId)) {
            draftPlanId = parsed.planId;
            setPromoPlanId(parsed.planId);
          }
        }
      } catch {
        // ignore storage errors
      }

      if (statusParam === 'cancelled' || statusParam === 'canceled') {
        setPromoFlwNote('Flutterwave checkout was cancelled before payment completed.');
        const next = new URLSearchParams(searchParams);
        next.delete('status');
        next.delete('transaction_id');
        next.delete('tx_ref');
        setSearchParams(next, { replace: true });
        return;
      }

      setVerifyingPromoFlw(true);
      setPromoError(null);
      setPromoFlwNote('Checking your promotion payment with Flutterwave…');
      void verifyFlutterwavePayment({
        transactionId: transactionId || undefined,
        txRef: txRef || undefined,
        storeId: myStore.id,
        purpose: 'product_promotion',
        planId: draftPlanId,
        productId: draftProductId,
      })
        .then((res) => {
          setFlwConfigured(res.configured);
          setPromoFlwVerified(res);
          if (res.reference) {
            setPromoFlwTxRef(res.reference);
            setPromoPayRef(res.reference);
          }
          if (res.planId && getPromotionPlanById(res.planId)) {
            setPromoPlanId(res.planId as PromotionPlanId);
          }
          if (res.productId) {
            setPromoProductId(res.productId);
          }
          if (res.payerName) {
            setPromoPayerName((prev) => prev.trim() || res.payerName || '');
          }
          if (res.verified) {
            setPromoFlwNote(null);
            pushToast(
              'Payment verified',
              'Flutterwave confirmed your promotion payment. Submit below for admin approval to go live.',
              'success'
            );
          } else {
            setPromoFlwNote(res.message);
          }
        })
        .finally(() => {
          setVerifyingPromoFlw(false);
          const next = new URLSearchParams(searchParams);
          next.delete('status');
          next.delete('transaction_id');
          next.delete('tx_ref');
          setSearchParams(next, { replace: true });
        });
      return;
    }

    setTab('bluetick');
    if (txRef) {
      setFlwTxRef(txRef);
      setBlueTickRef(txRef);
    }

    if (statusParam === 'cancelled' || statusParam === 'canceled') {
      setFlwStatusNote('Flutterwave checkout was cancelled before payment completed.');
      const next = new URLSearchParams(searchParams);
      next.delete('status');
      next.delete('transaction_id');
      next.delete('tx_ref');
      setSearchParams(next, { replace: true });
      return;
    }

    setVerifyingFlw(true);
    setBlueTickError(null);
    setFlwStatusNote('Checking your payment with Flutterwave…');
    void verifyFlutterwavePayment({
      transactionId: transactionId || undefined,
      txRef: txRef || undefined,
      storeId: myStore.id,
      purpose: 'blue_tick_verification',
    })
      .then((res) => {
        setFlwConfigured(res.configured);
        setFlwVerifiedResult(res);
        if (res.reference) {
          setFlwTxRef(res.reference);
          setBlueTickRef(res.reference);
        }
        if (res.payerName) {
          setBlueTickPayer((prev) => prev.trim() || res.payerName || '');
        }
        if (res.verified) {
          setFlwStatusNote(null);
          pushToast(
            'Payment verified',
            'Your ₦1,000 Flutterwave payment is confirmed. Submit your details below for manual review.',
            'success'
          );
        } else {
          setFlwStatusNote(res.message);
        }
      })
      .finally(() => {
        setVerifyingFlw(false);
        const next = new URLSearchParams(searchParams);
        next.delete('status');
        next.delete('transaction_id');
        next.delete('tx_ref');
        setSearchParams(next, { replace: true });
      });
  }, [activateListingPackagePurchase, myStore, pushToast, searchParams, setSearchParams]);

  const effectiveStatus = useMemo(() => {
    if (myStore?.status === 'suspended' || myApplication?.status === 'suspended') {
      return 'suspended' as const;
    }
    if (myApplication?.status) {
      return myApplication.status;
    }
    if (profile?.vendorStatus && profile.vendorStatus !== 'none') {
      return profile.vendorStatus;
    }
    return null;
  }, [myApplication?.status, myStore?.status, profile?.vendorStatus]);

  const vendorOrderPresenceUids = useMemo(() => {
    const uids: (string | null | undefined)[] = [];
    const matching = orders.filter(
      (o) =>
        (myStore && o.storeId === myStore.id) ||
        (profile && o.vendorUid === profile.uid)
    );
    matching.slice(0, 10).forEach((o) => {
      uids.push(o.vendorUid, o.buyerUid);
    });
    return uids;
  }, [orders, myStore?.id, profile?.uid]);
  const { presenceMap: orderPresenceMap, nowMs: orderPresenceNowMs } =
    usePresenceMap(vendorOrderPresenceUids);

  const hydrateFromApplication = (app: VendorApplication) => {
    stableAppIdRef.current = app.id;
    setFullName(app.fullName || profile?.displayName || '');
    setBizPhone(app.phoneNumber || app.contactPhone || profile?.phone || '');
    setBizName(app.businessName || '');
    setVendorType(app.vendorType || 'individual');
    setBizCat(app.category || 'Fashion');
    setBizDesc(app.description || '');
    setBizLoc(app.location || 'Oye-Ekiti');
    setBizAddress(app.address || '');
    setOfferings(app.offerings || '');
    setCacNumber(app.cacNumber || '');
    setKycNote(app.kycNote || '');
    setEvidenceFiles(app.evidenceFiles || []);
    setFormError(null);
    setStep(1);
    setEditingApplication(true);
  };

  const handleResendVerification = async () => {
    if (!firebaseUser || resendingEmail) return;
    setResendingEmail(true);
    try {
      await sendEmailVerification(firebaseUser);
      pushToast('Verification email sent', `Check ${firebaseUser.email || 'your inbox'}.`, 'success');
    } catch (err) {
      pushToast(
        'Could not send email',
        err instanceof Error ? err.message : 'Wait a minute and try again.',
        'error'
      );
    } finally {
      setResendingEmail(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!firebaseUser || refreshingEmail) return;
    setRefreshingEmail(true);
    try {
      await firebaseUser.reload();
      if (firebaseUser.emailVerified) {
        setEmailVerifiedLocal(true);
        pushToast('Email verified', 'You can now submit your vendor application.', 'success');
      } else {
        pushToast(
          'Not verified yet',
          'Open the link sent to your email inbox, then tap refresh.',
          'info'
        );
      }
    } catch (err) {
      pushToast(
        'Could not refresh status',
        err instanceof Error ? err.message : 'Please try again.',
        'error'
      );
    } finally {
      setRefreshingEmail(false);
    }
  };

  const handleEvidenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0 || !profile) return;
    const remaining = MAX_EVIDENCE_FILES - evidenceFiles.length;
    if (remaining <= 0) {
      pushToast('Limit reached', `You can upload up to ${MAX_EVIDENCE_FILES} files.`, 'warning');
      e.target.value = '';
      return;
    }

    const files = Array.from(fileList).slice(0, remaining);
    for (const file of files) {
      const validationErr = validateEvidenceFile(file);
      if (validationErr) {
        pushToast('Invalid file', `${file.name}: ${validationErr}`, 'error');
        continue;
      }
      setUploadingFileName(file.name);
      setUploadProgress(0);
      try {
        const uploaded = await uploadVendorEvidence({
          userId: profile.uid,
          applicationId: activeAppId,
          file,
          onProgress: (pct) => setUploadProgress(pct),
        });
        setEvidenceFiles((prev) => [...prev, uploaded]);
        pushToast('File uploaded', file.name, 'success');
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Firebase Storage may not be enabled or rules need deploying.';
        console.warn('Evidence upload failed:', err);
        setFormError(msg);
        pushToast('Upload failed', msg, 'error');
      } finally {
        setUploadProgress(null);
        setUploadingFileName(null);
      }
    }
    e.target.value = '';
  };

  const handleRemoveEvidence = async (item: VendorEvidenceFile) => {
    try {
      await deleteVendorEvidence(item.path);
    } catch {
      // Remove from list even if already deleted remotely
    }
    setEvidenceFiles((prev) => prev.filter((f) => f.path !== item.path));
    pushToast('File removed', item.name, 'info');
  };

  const validateStep = (targetStep: number): string | null => {
    if (targetStep === 1) {
      if (fullName.trim().length < 2) return 'Enter your full name.';
      if (!accountEmail) return 'Your account must have an email address.';
      if (bizPhone.trim().length < 7) return 'Enter a valid contact phone number.';
    }
    if (targetStep === 2) {
      if (bizName.trim().length < 2) return 'Enter your store or business name.';
      if (bizDesc.trim().length < 10) return 'Describe your business in at least 10 characters.';
      if (bizAddress.trim().length < 3) return 'Enter your store address or service coverage area.';
      if (offerings.trim().length < 3) return 'List the products or services you plan to offer.';
    }
    return null;
  };

  const handleNextStep = () => {
    const err = validateStep(step);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError(null);
    setStep((s) => Math.min(4, s + 1));
  };

  const handleSaveDraft = async () => {
    setFormError(null);
    setSubmitting(true);
    try {
      const saved = await submitVendorApplication({
        applicationId: activeAppId,
        fullName: fullName.trim(),
        businessName: bizName.trim(),
        vendorType,
        description: bizDesc.trim(),
        category: bizCat,
        contactPhone: bizPhone.trim(),
        contactEmail: accountEmail,
        location: bizLoc,
        address: bizAddress.trim(),
        offerings: offerings.trim(),
        cacNumber: vendorType === 'registered_business' ? cacNumber.trim() : '',
        evidenceFiles,
        kycNote: kycNote.trim(),
        asDraft: true,
      });
      if (saved) {
        stableAppIdRef.current = saved.id;
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    const err1 = validateStep(1);
    if (err1) {
      setStep(1);
      setFormError(err1);
      return;
    }
    const err2 = validateStep(2);
    if (err2) {
      setStep(2);
      setFormError(err2);
      return;
    }
    if (!isEmailVerified) {
      setFormError('Verify your email address before submitting your application.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const saved = await submitVendorApplication({
        applicationId: activeAppId,
        fullName: fullName.trim(),
        businessName: bizName.trim(),
        vendorType,
        description: bizDesc.trim(),
        category: bizCat,
        contactPhone: bizPhone.trim(),
        contactEmail: accountEmail,
        location: bizLoc,
        address: bizAddress.trim(),
        offerings: offerings.trim(),
        cacNumber: vendorType === 'registered_business' ? cacNumber.trim() : '',
        evidenceFiles,
        kycNote: kycNote.trim(),
        asDraft: false,
      });
      if (saved) {
        setEditingApplication(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // 0. Wait for Firebase Auth session restoration on refresh
  if (!authReady) {
    return <AuthCheckingState />;
  }

  // 1. Unauthenticated view — show Why Sell on YardPlug showcase with sign-in CTA
  if (!profile) {
    return (
      <WhySellShowcase
        onBack={() => navigate(-1)}
        onStartSelling={() => navigate('/auth?redirect=/sell?apply=1')}
        ctaLabel="Sign in to Start Selling"
      />
    );
  }

  // 2. Suspended / Restricted Vendor view (preserves existing order & booking history read-only)
  if (effectiveStatus === 'suspended') {
    const existingOrders = orders.filter((o) =>
      myStore ? o.storeId === myStore.id : o.vendorUid === profile.uid
    );
    const existingBookings = bookings.filter((b) =>
      myStore ? b.storeId === myStore.id : b.vendorUid === profile.uid
    );

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-6 sm:pt-10 space-y-6">
        <div className="bg-white border border-rose-200 rounded-3xl p-6 sm:p-8 space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#172C35]">
                  {myStore?.name || myApplication?.businessName || 'Vendor Account'}
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">Publishing and new orders are paused</p>
              </div>
            </div>
            <VerificationBadge status="suspended" size="md" />
          </div>

          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <p className="font-semibold">Account restricted</p>
            <p className="mt-1 text-rose-800">
              {myApplication?.rejectionReason ||
                myApplication?.reviewNote ||
                'Your vendor store is currently suspended. Contact YardPlug support if you believe this is a mistake.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 leading-relaxed">
              You cannot publish new listings or accept new orders or bookings while suspended. All existing order, booking, and payment records remain intact below for your reference.
            </p>
            <Link
              to="/profile?section=help"
              className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat with Support
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#172C35]">
              Existing orders ({existingOrders.length})
            </h2>
            {existingOrders.length === 0 ? (
              <p className="text-xs text-slate-500">No historical orders found.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {existingOrders.slice(0, 10).map((o) => (
                  <div key={o.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#172C35] truncate">{o.customerName}</p>
                      <p className="text-[11px] text-slate-500 truncate">{o.itemsSummary}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold tabular-nums">{formatNaira(o.totalKobo)}</p>
                      <p className="text-[11px] capitalize text-slate-500">{o.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#172C35]">
              Existing bookings ({existingBookings.length})
            </h2>
            {existingBookings.length === 0 ? (
              <p className="text-xs text-slate-500">No historical bookings found.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {existingBookings.slice(0, 10).map((b) => (
                  <div key={b.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#172C35] truncate">{b.serviceTitle}</p>
                      <p className="text-[11px] text-slate-500 truncate">{b.appointmentSlot}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-bold tabular-nums">{formatNaira(b.priceKobo)}</p>
                      <p className="text-[11px] capitalize text-slate-500">{b.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. Pending Review / Under Review status view
  if (
    !editingApplication &&
    (effectiveStatus === 'pending' || effectiveStatus === 'under_review')
  ) {
    const isUnderReview = effectiveStatus === 'under_review';
    return (
      <div className="max-w-xl mx-auto px-4 pt-8 sm:pt-10 space-y-4">
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-col items-center text-center space-y-3">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                isUnderReview
                  ? 'bg-blue-50 text-[#2457D6]'
                  : 'bg-amber-50 text-amber-700'
              }`}
            >
              {isUnderReview ? <SearchCheck className="w-7 h-7" /> : <Clock className="w-7 h-7" />}
            </div>
            <VerificationBadge status={effectiveStatus} size="md" />
            <h1 className="text-2xl font-extrabold text-[#172C35]">
              {isUnderReview ? 'Application under review' : 'Application submitted'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-md">
              {isUnderReview
                ? `A YardPlug reviewer is currently checking your application for ${myApplication?.businessName || 'your business'}. We'll notify you as soon as a decision is made.`
                : `Your application for ${myApplication?.businessName || 'your business'} is awaiting review. Public product and service publishing stays locked until approved.`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2">
            {[
              { label: 'Submitted', done: true },
              { label: 'Under Review', done: isUnderReview },
              { label: 'Decision', done: false },
            ].map((item, idx) => (
              <div
                key={item.label}
                className={`rounded-xl border px-2 py-2.5 text-center ${
                  item.done
                    ? 'border-[#2457D6]/30 bg-[#2457D6]/5 text-[#172C35]'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <p className="text-[11px] font-bold">
                  {idx + 1}. {item.label}
                </p>
              </div>
            ))}
          </div>

          {myApplication && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5 text-xs text-slate-600">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Store name</span>
                <span className="font-semibold text-[#172C35]">{myApplication.businessName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Category</span>
                <span className="font-semibold text-[#172C35]">{myApplication.category}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Location</span>
                <span className="font-semibold text-[#172C35]">{myApplication.location}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Contact phone (unverified)</span>
                <span className="font-semibold text-[#172C35]">{myApplication.contactPhone}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Files attached</span>
                <span className="font-semibold text-[#172C35]">
                  {myApplication.evidenceFiles?.length || 0}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Submitted</span>
                <span className="font-semibold text-[#172C35]">
                  {formatDateUTC(myApplication.submittedAt || myApplication.createdAt)}
                </span>
              </div>
            </div>
          )}

          <div className="flex justify-center pt-1">
            <Link
              to="/notifications"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2457D6] hover:underline"
            >
              <Bell className="w-3.5 h-3.5" />
              Check notifications for updates
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // 4. More Info Required or Rejected view (allows editing & resubmitting)
  if (
    !editingApplication &&
    myApplication &&
    (effectiveStatus === 'more_info_required' || effectiveStatus === 'rejected')
  ) {
    const isMoreInfo = effectiveStatus === 'more_info_required';
    const feedback = isMoreInfo
      ? myApplication.infoRequestNote || myApplication.reviewNote
      : myApplication.rejectionReason || myApplication.reviewNote;

    return (
      <div className="max-w-xl mx-auto px-4 pt-8 sm:pt-10 space-y-4">
        <div
          className={`bg-white border rounded-3xl p-6 sm:p-8 space-y-5 ${
            isMoreInfo ? 'border-orange-200' : 'border-rose-200'
          }`}
        >
          <div className="flex flex-col items-center text-center space-y-3">
            <div
              className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                isMoreInfo ? 'bg-orange-50 text-orange-700' : 'bg-rose-50 text-rose-700'
              }`}
            >
              {isMoreInfo ? <AlertCircle className="w-7 h-7" /> : <XCircle className="w-7 h-7" />}
            </div>
            <VerificationBadge status={effectiveStatus} size="md" />
            <h1 className="text-2xl font-extrabold text-[#172C35]">
              {isMoreInfo ? 'Additional details requested' : 'Application not approved'}
            </h1>
            <p className="text-sm text-slate-600">
              {myApplication.businessName} · Updated {formatDateUTC(myApplication.updatedAt)}
            </p>
          </div>

          <div
            className={`rounded-2xl border p-4 text-sm ${
              isMoreInfo
                ? 'border-orange-200 bg-orange-50 text-orange-950'
                : 'border-rose-200 bg-rose-50 text-rose-950'
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-wide opacity-75">
              {isMoreInfo ? 'Reviewer request' : 'Reason for decision'}
            </p>
            <p className="mt-1 leading-relaxed">
              {feedback || 'Please review your application details and resubmit with clearer information.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => hydrateFromApplication(myApplication)}
            className="w-full min-h-[48px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors inline-flex items-center justify-center gap-2"
          >
            Update &amp; resubmit application
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // 4b. Approved vendor whose store record is still syncing (never bounce back to the application form)
  if (effectiveStatus === 'approved' && !myStore && !editingApplication) {
    return (
      <div className="max-w-xl mx-auto px-4 sm:px-6 pt-8 pb-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 mx-auto flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <VerificationBadge status="approved" showDisclaimer />
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#172C35]">
            Setting up your verified store…
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Your vendor application is approved! We&apos;re syncing your store profile now. If this takes more than a few seconds, refresh the page.
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[42px] px-5 rounded-xl bg-[#2457D6] text-white text-sm font-semibold hover:bg-[#1B46B3] transition-colors"
            >
              Refresh store
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5. Multi-step Vendor Onboarding Wizard (none, draft, or editing resubmission)
  if (effectiveStatus !== 'approved' || editingApplication) {
    if (!myApplication && !editingApplication && showVendorIntro) {
      return (
        <WhySellShowcase
          onBack={() => navigate(-1)}
          onStartSelling={() => {
            setShowVendorIntro(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          ctaLabel="Start Selling"
        />
      );
    }

    const progressPercent = Math.round((step / WIZARD_STEPS.length) * 100);
    const isResubmitting =
      myApplication && ['more_info_required', 'rejected'].includes(myApplication.status);

    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 pb-12 space-y-5">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-xs font-semibold text-[#2457D6]">
                {isResubmitting ? 'Resubmit Verification' : 'Vendor Verification'}
              </p>
              {!myApplication && !editingApplication && (
                <button
                  type="button"
                  onClick={() => setShowVendorIntro(true)}
                  className="text-xs font-semibold text-slate-500 hover:text-[#2457D6] underline underline-offset-2"
                >
                  Why sell on YardPlug?
                </button>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35] mt-0.5">
              {isResubmitting ? 'Update your application' : 'Open your YardPlug store'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Free manual verification — no SMS fees, no NIN required by default.
            </p>
          </div>
          {myApplication && (
            <VerificationBadge status={myApplication.status} />
          )}
        </div>

        {/* Email Verification Gate Banner */}
        {!isEmailVerified && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <MailCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-sm text-amber-950">
                <p className="font-bold">Verify your email before submitting</p>
                <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
                  You can save a draft now, but <strong>{accountEmail}</strong> must be verified before you submit for review.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-8">
              <button
                type="button"
                disabled={resendingEmail}
                onClick={() => void handleResendVerification()}
                className="min-h-[36px] px-3.5 rounded-xl bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 disabled:opacity-60"
              >
                {resendingEmail ? 'Sending...' : 'Resend verification email'}
              </button>
              <button
                type="button"
                disabled={refreshingEmail}
                onClick={() => void handleRefreshVerification()}
                className="min-h-[36px] px-3.5 rounded-xl border border-amber-300 bg-white text-amber-900 text-xs font-semibold hover:bg-amber-100 inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingEmail ? 'animate-spin' : ''}`} />
                I&apos;ve verified — refresh
              </button>
            </div>
          </div>
        )}

        {/* Progress Indicator */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>Step {step} of {WIZARD_STEPS.length}</span>
            <span className="tabular-nums text-[#2457D6]">{progressPercent}% complete</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full bg-[#2457D6] rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="grid grid-cols-4 gap-2">
            {WIZARD_STEPS.map((s) => {
              const active = s.id === step;
              const completed = s.id < step;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (s.id <= step) {
                      setFormError(null);
                      setStep(s.id);
                    }
                  }}
                  className={`rounded-xl py-2 px-1 text-[11px] sm:text-xs font-semibold transition-colors truncate ${
                    active
                      ? 'bg-[#172C35] text-white'
                      : completed
                        ? 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-50 text-slate-400'
                  }`}
                >
                  {completed ? '✓ ' : `${s.id}. `}{s.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Form Card */}
        <form onSubmit={handleSubmitApplication} className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-5">
          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {formError}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#172C35]">Applicant &amp; contact details</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tell us who manages this store so reviewers can contact you if needed.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-fullname">
                  Full name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="v-fullname"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Adewale Ogunleye"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700" htmlFor="v-email">
                    Email address (from your account)
                  </label>
                  <span
                    className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                      isEmailVerified ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {isEmailVerified ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" /> Unverified
                      </>
                    )}
                  </span>
                </div>
                <input
                  id="v-email"
                  type="email"
                  readOnly
                  value={accountEmail}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600 cursor-not-allowed"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1 gap-2 flex-wrap">
                  <label className="text-xs font-semibold text-slate-700" htmlFor="v-phone">
                    Phone number <span className="text-rose-600">*</span>
                  </label>
                  <span className="text-[11px] font-medium text-slate-500">
                    Contact only — not verified via SMS
                  </span>
                </div>
                <input
                  id="v-phone"
                  type="tel"
                  required
                  value={bizPhone}
                  onChange={(e) => setBizPhone(e.target.value)}
                  placeholder="e.g., 0803 000 0000"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Used strictly for order coordination and manual review contact.
                </p>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#172C35]">Business details</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Students and individual sellers do not need CAC registration.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-name">
                  Store or business name <span className="text-rose-600">*</span>
                </label>
                <input
                  id="v-name"
                  required
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  placeholder="e.g., Oye Sneakers Studio"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Vendor type <span className="text-rose-600">*</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(
                    [
                      {
                        value: 'individual' as const,
                        title: 'Individual',
                        desc: 'Student entrepreneur, freelancer, or solo seller',
                        icon: UserIcon,
                      },
                      {
                        value: 'registered_business' as const,
                        title: 'Registered Business',
                        desc: 'Formal shop or company (CAC optional)',
                        icon: Building2,
                      },
                    ]
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = vendorType === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setVendorType(opt.value)}
                        className={`text-left rounded-2xl border p-3.5 transition-colors flex items-start gap-3 ${
                          active
                            ? 'border-[#2457D6] bg-[#2457D6]/5'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            active ? 'bg-[#2457D6] text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-[#172C35]">{opt.title}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                            {opt.desc}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-cat">
                    Business category <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="v-cat"
                    value={bizCat}
                    onChange={(e) => setBizCat(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-[#2457D6] focus:outline-none"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-loc">
                    Operating location <span className="text-rose-600">*</span>
                  </label>
                  <select
                    id="v-loc"
                    value={bizLoc}
                    onChange={(e) => setBizLoc(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-[#2457D6] focus:outline-none"
                  >
                    {NIGERIA_LOCATIONS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-address">
                  Store address or service coverage area <span className="text-rose-600">*</span>
                </label>
                <input
                  id="v-address"
                  required
                  value={bizAddress}
                  onChange={(e) => setBizAddress(e.target.value)}
                  placeholder="e.g., Phase 1 Hostel, FUOYE Gate, or delivery across Oye-Ekiti"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-desc">
                  Short business description <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="v-desc"
                  required
                  rows={3}
                  maxLength={600}
                  value={bizDesc}
                  onChange={(e) => setBizDesc(e.target.value)}
                  placeholder="Briefly describe your store, experience, and how you fulfill orders..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
                <p className="text-[11px] text-slate-400 text-right tabular-nums">
                  {bizDesc.length}/600
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-offerings">
                  Products or services you intend to offer <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="v-offerings"
                  required
                  rows={2}
                  maxLength={500}
                  value={offerings}
                  onChange={(e) => setOfferings(e.target.value)}
                  placeholder="e.g., Sneakers, slides, thrifted hoodies, or knotless braids and home service"
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>

              {vendorType === 'registered_business' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-cac">
                    CAC registration number (optional)
                  </label>
                  <input
                    id="v-cac"
                    maxLength={40}
                    value={cacNumber}
                    onChange={(e) => setCacNumber(e.target.value)}
                    placeholder="e.g., BN 1234567 or RC 1234567"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#172C35]">Portfolio &amp; work examples</h2>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Optional: share product photos, portfolio samples, or previous work so reviewers can verify your storefront is genuine.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-start gap-2.5 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-[#2457D6] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Privacy protected:</strong> We do <strong>not</strong> ask for NIN or national ID documents by default. Uploaded files are stored privately and visible only to you and authorized YardPlug administrators.
                </p>
              </div>

              <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/50 hover:bg-slate-50 hover:border-[#2457D6]/50 transition-colors px-4 py-8 cursor-pointer text-center">
                <UploadCloud className="w-8 h-8 text-[#2457D6] mb-2" />
                <p className="text-sm font-bold text-[#172C35]">
                  Tap to upload photos or portfolio PDF
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  JPG, PNG, WebP (auto-compressed) or PDF (max 280 KB) · Up to {MAX_EVIDENCE_FILES} files
                </p>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => void handleEvidenceUpload(e)}
                  disabled={evidenceFiles.length >= MAX_EVIDENCE_FILES || uploadProgress !== null}
                  className="sr-only"
                />
              </label>

              {uploadProgress !== null && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                    <span className="truncate">Uploading {uploadingFileName}...</span>
                    <span className="tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-blue-200 overflow-hidden">
                    <div
                      className="h-full bg-[#2457D6] transition-all"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {evidenceFiles.length > 0 && (
                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                  {evidenceFiles.map((file) => {
                    const isPdf = file.contentType === 'application/pdf';
                    return (
                      <div key={file.path} className="p-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                            {isPdf ? <FileText className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#172C35] truncate">{file.name}</p>
                            <p className="text-[11px] text-slate-500">{formatFileSize(file.sizeBytes)}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveEvidence(file)}
                          aria-label={`Remove ${file.name}`}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="v-kyc">
                  Optional note for reviewer
                </label>
                <input
                  id="v-kyc"
                  maxLength={240}
                  value={kycNote}
                  onChange={(e) => setKycNote(e.target.value)}
                  placeholder="e.g., Instagram handle, campus stall location, or helpful context"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#172C35]">Review &amp; submit</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Double-check your details before sending your application to the YardPlug team.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-xs">
                <div className="p-3.5 flex justify-between gap-3">
                  <span className="text-slate-500">Full name</span>
                  <span className="font-semibold text-[#172C35] text-right">{fullName}</span>
                </div>
                <div className="p-3.5 flex justify-between gap-3">
                  <span className="text-slate-500">Email</span>
                  <span className="font-semibold text-[#172C35] text-right">
                    {accountEmail} ({isEmailVerified ? 'verified' : 'unverified'})
                  </span>
                </div>
                <div className="p-3.5 flex justify-between gap-3">
                  <span className="text-slate-500">Phone (unverified)</span>
                  <span className="font-semibold text-[#172C35] text-right">{bizPhone}</span>
                </div>
                <div className="p-3.5 flex justify-between gap-3">
                  <span className="text-slate-500">Store / business</span>
                  <span className="font-semibold text-[#172C35] text-right">{bizName}</span>
                </div>
                <div className="p-3.5 flex justify-between gap-3">
                  <span className="text-slate-500">Type &amp; category</span>
                  <span className="font-semibold text-[#172C35] text-right">
                    {vendorType === 'registered_business' ? 'Registered Business' : 'Individual'} · {bizCat}
                  </span>
                </div>
                <div className="p-3.5 flex justify-between gap-3">
                  <span className="text-slate-500">Location</span>
                  <span className="font-semibold text-[#172C35] text-right">
                    {bizLoc} — {bizAddress}
                  </span>
                </div>
                <div className="p-3.5 space-y-1">
                  <span className="text-slate-500 block">Description</span>
                  <p className="text-[#172C35] leading-relaxed">{bizDesc}</p>
                </div>
                <div className="p-3.5 space-y-1">
                  <span className="text-slate-500 block">Offerings</span>
                  <p className="text-[#172C35] leading-relaxed">{offerings}</p>
                </div>
                {vendorType === 'registered_business' && cacNumber && (
                  <div className="p-3.5 flex justify-between gap-3">
                    <span className="text-slate-500">CAC number</span>
                    <span className="font-semibold text-[#172C35] text-right">{cacNumber}</span>
                  </div>
                )}
                <div className="p-3.5 flex justify-between gap-3">
                  <span className="text-slate-500">Evidence files</span>
                  <span className="font-semibold text-[#172C35] text-right">
                    {evidenceFiles.length} file{evidenceFiles.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                By submitting, you confirm this information is accurate. Public product and service listings remain locked until an administrator approves your store. Approval confirms required checks were completed and does not guarantee product quality or vendor performance.
              </p>
            </div>
          )}

          {/* Navigation Controls */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setStep((s) => Math.max(1, s - 1));
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#172C35] hover:bg-slate-50 inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              )}
              {editingApplication && (
                <button
                  type="button"
                  onClick={() => setEditingApplication(false)}
                  className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-slate-500 hover:text-[#172C35]"
                >
                  Cancel
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting || uploadProgress !== null}
                onClick={() => void handleSaveDraft()}
                className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#172C35] hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                Save draft
              </button>

              {step < 4 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-[#2457D6] text-white text-xs sm:text-sm font-bold hover:bg-[#1B46B3] inline-flex items-center justify-center gap-1.5"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting || uploadProgress !== null || !isEmailVerified}
                  className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-[#2457D6] text-white text-xs sm:text-sm font-bold hover:bg-[#1B46B3] disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {submitting
                    ? 'Submitting...'
                    : isResubmitting
                      ? 'Resubmit application'
                      : 'Submit application'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    );
  }

  // 6. Approved & Active Vendor Dashboard
  if (!myStore) return null;
  const myProducts = products.filter((p) => p.storeId === myStore.id);
  const myServices = services.filter((s) => s.storeId === myStore.id);
  const activeProductsCount = myProducts.filter((p) => p.status === 'active').length;
  const pausedProductsCount = myProducts.length - activeProductsCount;
  const effectiveListingAllowance = getEffectiveListingAllowance(myStore);
  const availableListingPackages = resolveAvailableListingPackages(listingPackages);
  const packageActive = isStorePackageActive(myStore);
  const packageDaysLeft = getStorePackageDaysRemaining(myStore);
  const myPkgPurchases = listingPackagePurchases.filter((p) => p.storeId === myStore.id);
  const isAtProductLimit = activeProductsCount >= effectiveListingAllowance;
  const myOrders = orders.filter(
    (o) => o.storeId === myStore.id || (profile && o.vendorUid === profile.uid)
  );
  const myBookings = bookings.filter(
    (b) => b.storeId === myStore.id || (profile && b.vendorUid === profile.uid)
  );
  const totalSalesKobo = myOrders
    .filter((o) => o.status !== 'cancelled' && o.status !== 'rejected')
    .reduce((acc, o) => acc + o.totalKobo, 0);
  const pendingBookings = myBookings.filter((b) => b.status === 'requested').length;
  const pendingOrdersCount = myOrders.filter((o) => o.status === 'pending').length;
  const followersCount = Math.max(0, Math.trunc(Number(myStore.followersCount ?? 0)));
  const storeRatingStats = getStoreRatingStats(myStore, myProducts, myServices, reviews);

  const storePromotions = promotions.filter(
    (p) => p.storeId === myStore.id || (profile && p.vendorUid === profile.uid)
  );
  const activePromotionsCount = storePromotions.filter(
    (p) => getEffectivePromotionStatus(p) === 'active'
  ).length;
  const pendingPromotionsCount = storePromotions.filter(
    (p) => getEffectivePromotionStatus(p) === 'pending'
  ).length;
  const totalPromoImpressions = storePromotions.reduce(
    (acc, p) => acc + (p.impressionsCount || 0),
    0
  );
  const totalPromoProductViews = storePromotions.reduce(
    (acc, p) => acc + (p.productViewsCount || 0),
    0
  );
  const totalPromoSalesCount = storePromotions.reduce((acc, p) => acc + (p.salesCount || 0), 0);
  const totalPromoRevenueKobo = storePromotions.reduce(
    (acc, p) => acc + (p.salesRevenueKobo || 0),
    0
  );

  const storeProductById = new Map(myProducts.map((p) => [p.id, p]));
  const storeServiceById = new Map(myServices.map((s) => [s.id, s]));
  const storeRelatedReviews = reviews
    .filter(
      (r) =>
        r.targetId === myStore.id ||
        storeProductById.has(r.targetId) ||
        storeServiceById.has(r.targetId)
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const currentHour = new Date().getHours();
  const timeGreeting =
    currentHour < 12 ? 'Good morning' : currentHour < 17 ? 'Good afternoon' : 'Good evening';

  const scrollToRefAfterTabSwitch = (ref: React.RefObject<HTMLElement | null>) => {
    window.setTimeout(() => {
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const openRecordSaleForProduct = (product: Product) => {
    if (sellingProductId === product.id) {
      setSellingProductId(null);
      return;
    }
    setSellingProductId(product.id);
    setSaleQty('1');
    setSaleAmountNaira(String(Math.round(product.priceKobo / 100)));
    setSaleAmountEdited(false);
    setSaleBuyerName('');
    setSaleMarkSoldOut(product.stock <= 1);
  };

  const handleSubmitRecordSale = async (product: Product) => {
    const qty = Math.max(1, Math.round(Number(saleQty) || 1));
    const amount = Number(saleAmountNaira);
    if (!Number.isFinite(amount) || amount <= 0) {
      pushToast('Invalid sale amount', 'Enter the amount sold in Naira (greater than ₦0).', 'warning');
      return;
    }
    setRecordingSale(true);
    try {
      const ok = await recordDirectSale({
        productId: product.id,
        quantity: qty,
        amountNaira: amount,
        buyerName: saleBuyerName.trim() || undefined,
        markSoldOut: saleMarkSoldOut,
      });
      if (ok) {
        setSellingProductId(null);
        setShowQuickSaleForm(false);
        setSaleBuyerName('');
      }
    } finally {
      setRecordingSale(false);
    }
  };
  const myVerificationRequests = verificationRequests.filter((r) => r.storeId === myStore.id);
  const pendingBlueTickReq = myVerificationRequests.find((r) => r.status === 'pending') ?? null;
  const latestRejectedBlueTick = !pendingBlueTickReq
    ? myVerificationRequests.find((r) => r.status === 'rejected') ?? null
    : null;

  const handleStartFlutterwaveCheckout = async () => {
    setGeneratingFlwRef(true);
    setBlueTickError(null);
    setFlwStatusNote(null);
    setFlwVerifiedResult(null);
    try {
      const email = accountEmail.trim();
      if (!email) {
        setBlueTickError('A valid email address on your account is required to pay with Flutterwave.');
        return;
      }
      const res = await initiateBlueTickFlutterwavePayment({
        storeId: myStore.id,
        storeName: myStore.name,
        customerEmail: email,
        customerName: btFullName.trim() || blueTickPayer.trim() || myStore.name,
        customerPhone: myApplication?.contactPhone || myStore.whatsappPhone || '',
        redirectUrl: `${window.location.origin}/sell?tab=bluetick`,
      });
      setFlwConfigured(res.configured);
      if (res.error) {
        setBlueTickError(res.error);
        return;
      }
      if (res.reference) {
        setFlwTxRef(res.reference);
        setBlueTickRef(res.reference);
      }
      if (!res.configured) {
        setFlwPaymentUrl(null);
        setFlwStatusNote(res.message);
        return;
      }
      if (res.paymentUrl) {
        setFlwPaymentUrl(res.paymentUrl);
        setFlwStatusNote('Checkout link ready. Complete payment on Flutterwave, then click "Verify payment" below.');
      }
    } finally {
      setGeneratingFlwRef(false);
    }
  };

  const handleVerifyFlutterwave = async () => {
    const refToCheck = (flwTxRef || blueTickRef).trim();
    if (refToCheck.length < 4) {
      setBlueTickError('Start Flutterwave checkout or enter your tx_ref first.');
      return;
    }
    setVerifyingFlw(true);
    setBlueTickError(null);
    try {
      const res = await verifyFlutterwavePayment({
        txRef: refToCheck,
        storeId: myStore.id,
      });
      setFlwConfigured(res.configured);
      setFlwVerifiedResult(res);
      if (res.reference) {
        setFlwTxRef(res.reference);
        setBlueTickRef(res.reference);
      }
      if (res.payerName && !blueTickPayer.trim()) {
        setBlueTickPayer(res.payerName);
      }
      if (res.verified) {
        setFlwStatusNote(null);
        pushToast(
          'Payment verified',
          'Flutterwave confirmed your ₦1,000 payment. Complete and submit the form below.',
          'success'
        );
      } else {
        setFlwStatusNote(res.message);
      }
    } finally {
      setVerifyingFlw(false);
    }
  };

  const handleSubmitBlueTick = async (e: React.FormEvent) => {
    e.preventDefault();
    setBlueTickError(null);
    const cleanRef = blueTickRef.trim();
    if (cleanRef.length < 4) {
      setBlueTickError('Start Flutterwave checkout and complete payment first.');
      return;
    }

    if (flwConfigured === false) {
      setBlueTickError(
        'Flutterwave checkout is not configured on the server yet. Please contact YardPlug Support.'
      );
      return;
    }

    const alreadyVerified =
      flwVerifiedResult?.verified &&
      (!flwVerifiedResult.reference || flwVerifiedResult.reference === cleanRef);

    if (!alreadyVerified) {
      setSubmittingBlueTick(true);
      try {
        const check = await verifyFlutterwavePayment({
          txRef: cleanRef,
          storeId: myStore.id,
        });
        setFlwConfigured(check.configured);
        setFlwVerifiedResult(check);
        if (!check.configured) {
          setBlueTickError(
            'Flutterwave checkout is not configured on the server yet. Please contact YardPlug Support.'
          );
          return;
        }
        if (!check.verified) {
          setFlwStatusNote(check.message);
          setBlueTickError(
            check.message || 'Please complete your ₦1,000 Flutterwave payment before submitting.'
          );
          return;
        }
      } finally {
        setSubmittingBlueTick(false);
      }
    }

    setSubmittingBlueTick(true);
    try {
      const ok = await submitBlueTickPayment({
        paymentMethod: 'flutterwave_pending',
        paymentReference: cleanRef,
        payerName: blueTickPayer.trim() || undefined,
        fullName: btFullName.trim() || undefined,
        idType: btIdType,
        idNumber: btIdNumber.trim() || undefined,
        idDocumentUrl: btIdDocUrl.trim() || undefined,
        businessProofUrl: btBizProofUrl.trim() || undefined,
        cacNumber: btCacNumber.trim() || undefined,
      });
      if (ok) {
        setBlueTickRef('');
        setBtIdNumber('');
        setBtIdDocUrl('');
        setBtBizProofUrl('');
        setFlwPaymentUrl(null);
        setFlwTxRef('');
        setFlwStatusNote(null);
        setFlwVerifiedResult(null);
      }
    } finally {
      setSubmittingBlueTick(false);
    }
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setPTitle('');
    setPDesc('');
    setPCat('fashion');
    setPPrice('');
    setPStock('10');
    setPImageUrl('');
    setPStatus('active');
    setProductFormError(null);
  };

  const startEditProduct = (product: Product) => {
    setEditingProductId(product.id);
    setPTitle(product.title);
    setPDesc(product.description);
    setPCat(product.category);
    setPPrice(String(Math.round(product.priceKobo / 100)));
    setPStock(String(product.stock));
    setPImageUrl(product.imageUrl || '');
    setPStatus(product.status);
    setProductFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProductFormError(null);
    try {
      const dataUrl = await compressListingImage(file);
      setPImageUrl(dataUrl);
    } catch (err) {
      setProductFormError(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const resetServiceForm = () => {
    setEditingServiceId(null);
    setSTitle('');
    setSDesc('');
    setSCat('beauty');
    setSPrice('');
    setSDuration('60');
    setSSlots('Tomorrow · 10:00 AM, Tomorrow · 2:00 PM, Sat · 11:00 AM');
    setSImageUrl('');
    setSStatus('active');
    setServiceFormError(null);
  };

  const startEditService = (service: Service) => {
    setEditingServiceId(service.id);
    setSTitle(service.title);
    setSDesc(service.description);
    setSCat(service.category);
    setSPrice(String(Math.round(service.startingPriceKobo / 100)));
    setSDuration(String(service.durationMinutes || 60));
    setSSlots(service.availableSlots.join(', '));
    setSImageUrl(service.imageUrl || '');
    setSStatus(service.status);
    setServiceFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleServiceImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setServiceFormError(null);
    try {
      const dataUrl = await compressListingImage(file);
      setSImageUrl(dataUrl);
    } catch (err) {
      setServiceFormError(err instanceof Error ? err.message : 'Could not load image.');
    }
  };

  const handlePromoteListing = (listingTitle: string, productId?: string) => {
    setRenewingPromoId(null);
    setPromoTitle(listingTitle);
    if (productId) {
      setPromoProductId(productId);
    }
    setPromoError(null);
    setPromoFlwVerified(null);
    setPromoFlwUrl(null);
    setPromoFlwTxRef('');
    setPromoPayRef('');
    setTab('promote');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setProductFormError(null);
    const title = pTitle.trim();
    const desc = pDesc.trim() || 'Quality product available for local pickup or delivery.';
    const price = Number(pPrice);
    const cleanImg = pImageUrl.trim();
    if (title.length < 2) {
      setProductFormError('Product title must be at least 2 characters.');
      return;
    }
    if (desc.length < 5) {
      setProductFormError('Description must be at least 5 characters.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setProductFormError('Enter a valid price greater than ₦0.');
      return;
    }
    if (cleanImg && !/^(https?:\/\/.+|data:image\/(jpeg|png|webp);base64,.+)$/.test(cleanImg)) {
      setProductFormError('Image must be a valid http(s) URL or an uploaded JPG/PNG/WebP photo.');
      return;
    }

    if (!editingProductId && activeProductsCount >= effectiveListingAllowance) {
      setProductFormError(
        `You have reached your ${effectiveListingAllowance} active product limit. Upgrade your listing package above or pause an existing product.`
      );
      return;
    }
    if (editingProductId && pStatus === 'active') {
      const existingProduct = myProducts.find((item) => item.id === editingProductId);
      if (existingProduct && existingProduct.status !== 'active' && activeProductsCount >= effectiveListingAllowance) {
        setProductFormError(
          `Your store allows up to ${effectiveListingAllowance} active products. Upgrade your listing package above or pause another product first.`
        );
        return;
      }
    }

    setPublishingProduct(true);
    try {
      const ok = editingProductId
        ? await updateVendorProduct(editingProductId, {
            title,
            description: desc,
            category: pCat,
            priceKobo: nairaToKobo(price),
            stock: Math.max(0, Math.round(Number(pStock) || 0)),
            status: pStatus,
            imageUrl: cleanImg,
          })
        : await addVendorProduct({
            title,
            description: desc,
            category: pCat,
            priceKobo: nairaToKobo(price),
            stock: Math.max(0, Math.round(Number(pStock) || 0)),
            location: myStore.location,
            imageUrl: cleanImg || undefined,
            status: 'active',
            visualVariant: 'apparel',
          });
      if (ok) {
        resetProductForm();
      }
    } finally {
      setPublishingProduct(false);
    }
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    setServiceFormError(null);
    const title = sTitle.trim();
    const desc = sDesc.trim() || 'Professional local service available by appointment.';
    const price = Number(sPrice);
    const cleanImg = sImageUrl.trim();
    if (title.length < 2) {
      setServiceFormError('Service name must be at least 2 characters.');
      return;
    }
    if (desc.length < 5) {
      setServiceFormError('Service description must be at least 5 characters.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setServiceFormError('Enter a valid starting price greater than ₦0.');
      return;
    }
    if (cleanImg && !/^(https?:\/\/.+|data:image\/(jpeg|png|webp);base64,.+)$/.test(cleanImg)) {
      setServiceFormError('Image must be a valid http(s) URL or an uploaded JPG/PNG/WebP photo.');
      return;
    }

    const parsedSlots = sSlots
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);

    setPublishingService(true);
    try {
      const ok = editingServiceId
        ? await updateVendorService(editingServiceId, {
            title,
            description: desc,
            category: sCat,
            startingPriceKobo: nairaToKobo(price),
            durationMinutes: Math.max(15, Math.round(Number(sDuration) || 60)),
            availableSlots: parsedSlots,
            status: sStatus,
            imageUrl: cleanImg,
          })
        : await addVendorService({
            title,
            description: desc,
            category: sCat,
            startingPriceKobo: nairaToKobo(price),
            durationMinutes: Math.max(15, Math.round(Number(sDuration) || 60)),
            location: myStore.location,
            availableSlots: parsedSlots,
            imageUrl: cleanImg || undefined,
            status: 'active',
            visualVariant: 'braids',
          });
      if (ok) {
        resetServiceForm();
      }
    } finally {
      setPublishingService(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-14 h-14 rounded-2xl bg-[#172C35] text-white font-extrabold text-lg flex items-center justify-center shrink-0 overflow-hidden border border-slate-200">
            {myStore.logoUrl ? (
              <img src={myStore.logoUrl} alt={myStore.name} className="w-full h-full object-cover" />
            ) : (
              myStore.name.slice(0, 2).toUpperCase()
            )}
          </div>
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-xs font-semibold text-[#2457D6]">Vendor Dashboard</p>
              {myStore.verified ? (
                <VerifiedBlueTick showLabel size="md" />
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 px-2.5 py-0.5 text-[11px] font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approved Store
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('bluetick')}
                    className="inline-flex items-center gap-1 rounded-full border border-[#1D9BF0]/40 bg-[#1D9BF0]/10 text-[#0B66C3] px-2.5 py-0.5 text-[11px] font-bold hover:bg-[#1D9BF0]/20 transition-colors"
                  >
                    <BadgeCheck className="w-3.5 h-3.5 text-[#1D9BF0]" />
                    Get Blue Tick · {formatNaira(BLUE_TICK_FEE_KOBO)}
                  </button>
                </>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35] truncate">{myStore.name}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500">
              <span>{myStore.location} · {myStore.category}</span>
              <span className="inline-flex items-center gap-1 text-[#172C35] font-semibold tabular-nums">
                <Users className="w-3.5 h-3.5 text-[#2457D6]" />
                {followersCount} {followersCount === 1 ? 'follower' : 'followers'}
              </span>
              <span className="inline-flex items-center gap-1 text-[#172C35] font-semibold tabular-nums">
                <Star
                  className={`w-3.5 h-3.5 ${
                    storeRatingStats.reviewCount > 0 ? 'fill-[#B8E34A] text-[#172C35]' : 'text-slate-300'
                  }`}
                />
                {storeRatingStats.reviewCount > 0
                  ? `${storeRatingStats.rating.toFixed(1)} (${storeRatingStats.reviewCount} ${storeRatingStats.reviewCount === 1 ? 'review' : 'reviews'})`
                  : 'No reviews yet'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {myStore.verified
                ? 'Blue Tick Verified Seller active across your storefront, products, and services.'
                : `Approved stores can sell immediately. Unlock the Blue Tick Verified Seller badge for ${formatNaira(BLUE_TICK_FEE_KOBO)}.`}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/explore"
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50 whitespace-nowrap"
          >
            <UserIcon className="w-3.5 h-3.5 text-[#2457D6]" />
            Buyer view
          </Link>
          <Link
            to={`/stores/${myStore.id}`}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#2457D6]" />
            View store
          </Link>
          <Link
            to="/notifications"
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50 whitespace-nowrap"
          >
            <Bell className="w-4 h-4 text-[#2457D6]" />
            Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </Link>
          <Link
            to="/messages"
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 hover:bg-slate-50 whitespace-nowrap"
          >
            <MessageSquare className="w-4 h-4 text-[#2457D6]" />
            Messages{unreadMessagesCount > 0 ? ` (${unreadMessagesCount})` : ''}
          </Link>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['overview', 'Overview'],
            ['products', `Products (${myProducts.length})`],
            ['services', `Services (${myServices.length})`],
            ['orders', `Orders (${myOrders.length})`],
            ['bookings', `Bookings (${myBookings.length})`],
            ['promote', 'Promote'],
            ['bluetick', myStore.verified ? 'Blue Tick ✓' : `Blue Tick · ${formatNaira(BLUE_TICK_FEE_KOBO)}`],
            ['settings', 'Settings'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              if (key === 'overview') {
                setOverviewSection('hub');
              }
            }}
            className={`min-h-[44px] px-4 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
              tab === key
                ? 'bg-[#172C35] text-white border-[#172C35]'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          {pendingOrdersCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-sm text-amber-950 tabular-nums">
                    {pendingOrdersCount} new {pendingOrdersCount === 1 ? 'order' : 'orders'} awaiting action
                  </p>
                  <p className="text-xs text-amber-900/90 mt-0.5">
                    Review customer details and confirm pickup or delivery to keep your rating strong.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('orders')}
                className="min-h-[44px] px-4 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Review orders
              </button>
            </div>
          )}

          {(!myStore.enableWhatsAppContact || !myStore.whatsappPhone) && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-sm text-[#172C35]">
                    Connect your store WhatsApp line
                  </p>
                  <p className="text-xs text-emerald-900 mt-0.5">
                    Add your WhatsApp number in Settings so buyers can message or order directly from your listings.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                Add WhatsApp
              </button>
            </div>
          )}

          {/* Greeting & Collapsible Store Status Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#F4F6FA] text-[#172C35] flex items-center justify-center shrink-0">
                  {currentHour < 12 ? (
                    <Sun className="w-4 h-4 text-[#2457D6]" />
                  ) : currentHour < 17 ? (
                    <Sunset className="w-4 h-4 text-[#2457D6]" />
                  ) : (
                    <Moon className="w-4 h-4 text-[#2457D6]" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-[#172C35] truncate">
                    {timeGreeting}, {myStore.name}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {myStore.status === 'active' ? 'Store active' : 'Store paused'} ·{' '}
                    {myStore.verified ? 'Blue Tick verified' : 'Approved store'} ·{' '}
                    {packageActive
                      ? `${myStore.activePackageName || 'Paid plan'} (${packageDaysLeft}d left)`
                      : `Free ${FREE_LISTING_ALLOWANCE}-slot plan`}
                  </p>
                </div>
              </div>

              {overviewSection !== 'hub' && (
                <button
                  type="button"
                  onClick={() => setOverviewSection('hub')}
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F4F6FA] text-xs font-bold text-[#172C35] hover:bg-slate-200/70 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to hub
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setOverviewStatusExpanded((prev) => !prev)}
              aria-expanded={overviewStatusExpanded}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100/80 transition-colors flex items-center justify-between gap-3 text-left"
            >
              <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#172C35] min-w-0">
                <Store className="w-4 h-4 text-[#2457D6] shrink-0" />
                <span className="truncate">Store Status &amp; Verification</span>
                <span className="text-xs font-normal text-slate-500 hidden sm:inline">
                  · {overviewStatusExpanded ? 'Hide details' : 'Tap to view'}
                </span>
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                  overviewStatusExpanded ? 'rotate-180' : ''
                }`}
              />
            </button>

            {overviewStatusExpanded && (
              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#172C35]">Seller verification</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {myStore.verified
                        ? 'Blue Tick badge is live on your store and products.'
                        : pendingBlueTickReq
                          ? 'Blue Tick payment submitted and pending admin review.'
                          : `Standard approved store · Unlock Blue Tick for ${formatNaira(BLUE_TICK_FEE_KOBO)}`}
                    </p>
                  </div>
                  {!myStore.verified && (
                    <button
                      type="button"
                      onClick={() => setTab('bluetick')}
                      className="min-h-[38px] px-3 rounded-lg bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3] whitespace-nowrap shrink-0"
                    >
                      {pendingBlueTickReq ? 'View status' : 'Get Blue Tick'}
                    </button>
                  )}
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#172C35]">Product listing allowance</p>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {activeProductsCount} of {effectiveListingAllowance} active slots used ·{' '}
                      {packageActive
                        ? `${myStore.activePackageName} expires in ${packageDaysLeft}d`
                        : 'Free 5-slot tier'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('products');
                      scrollToRefAfterTabSwitch(listingPackagesRef);
                    }}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#172C35] hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    {packageActive ? 'Manage plan' : 'Upgrade'}
                  </button>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#172C35]">WhatsApp direct ordering</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {myStore.enableWhatsAppContact && myStore.whatsappPhone
                        ? `Enabled on ${myStore.whatsappPhone}`
                        : 'Not enabled yet — add your number to receive WhatsApp chats'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#172C35] hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Edit settings
                  </button>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-[#172C35]">Seller perks &amp; guide</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Review everything included with your YardPlug store account.
                    </p>
                  </div>
                  <Link
                    to="/why-sell"
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#172C35] hover:bg-slate-50 inline-flex items-center whitespace-nowrap shrink-0"
                  >
                    View benefits
                  </Link>
                </div>
              </div>
            )}
          </div>

          {overviewSection === 'hub' && (
            <>
              {/* Live Snapshot Strip (2-col mobile, 4-col desktop) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className="bg-white border border-slate-200 hover:border-[#2457D6]/40 rounded-2xl p-4 sm:p-5 text-left transition-colors flex flex-col justify-between gap-2.5 min-h-[112px]"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-xs font-semibold text-slate-500">Active Products</span>
                    <div className="w-8 h-8 rounded-lg bg-[#F4F6FA] text-[#172C35] flex items-center justify-center shrink-0">
                      <Package className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <p className="text-2xl font-extrabold text-[#172C35] tabular-nums">
                      {activeProductsCount}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {pausedProductsCount > 0
                        ? `${pausedProductsCount} paused · ${myServices.length} services`
                        : `${myServices.length} services listed`}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTab('products');
                    scrollToRefAfterTabSwitch(listingPackagesRef);
                  }}
                  className="bg-white border border-slate-200 hover:border-[#2457D6]/40 rounded-2xl p-4 sm:p-5 text-left transition-colors flex flex-col justify-between gap-2.5 min-h-[112px]"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-xs font-semibold text-slate-500">Product Limit</span>
                    <div className="w-8 h-8 rounded-lg bg-[#F4F6FA] text-[#2457D6] flex items-center justify-center shrink-0">
                      <CreditCard className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-2xl font-extrabold text-[#172C35] tabular-nums">
                      {activeProductsCount}{' '}
                      <span className="text-sm font-bold text-slate-400">
                        / {effectiveListingAllowance}
                      </span>
                    </p>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isAtProductLimit ? 'bg-amber-500' : 'bg-[#2457D6]'
                        }`}
                        style={{
                          width: `${Math.min(
                            100,
                            effectiveListingAllowance > 0
                              ? Math.round((activeProductsCount / effectiveListingAllowance) * 100)
                              : 0
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {packageActive
                        ? `${packageDaysLeft}d left on plan`
                        : isAtProductLimit
                          ? 'Limit reached · Tap to upgrade'
                          : `${Math.max(0, effectiveListingAllowance - activeProductsCount)} free slots open`}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="bg-white border border-slate-200 hover:border-[#2457D6]/40 rounded-2xl p-4 sm:p-5 text-left transition-colors flex flex-col justify-between gap-2.5 min-h-[112px]"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-xs font-semibold text-slate-500">Order Volume</span>
                    <div className="w-8 h-8 rounded-lg bg-[#F4F6FA] text-[#172C35] flex items-center justify-center shrink-0">
                      <ShoppingBag className="w-4 h-4" />
                    </div>
                  </div>
                  <div>
                    <p className="text-xl sm:text-2xl font-extrabold text-[#172C35] tabular-nums truncate">
                      {formatNaira(totalSalesKobo)}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {myOrders.length} {myOrders.length === 1 ? 'order' : 'orders'} ·{' '}
                      {pendingOrdersCount} pending
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setOverviewSection('reviews')}
                  className="bg-white border border-slate-200 hover:border-[#2457D6]/40 rounded-2xl p-4 sm:p-5 text-left transition-colors flex flex-col justify-between gap-2.5 min-h-[112px]"
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-xs font-semibold text-slate-500">Rating &amp; Reach</span>
                    <div className="w-8 h-8 rounded-lg bg-[#F4F6FA] text-[#172C35] flex items-center justify-center shrink-0">
                      <Star
                        className={`w-4 h-4 ${
                          storeRatingStats.reviewCount > 0
                            ? 'fill-[#B8E34A] text-[#172C35]'
                            : 'text-slate-400'
                        }`}
                      />
                    </div>
                  </div>
                  <div>
                    <p className="text-2xl font-extrabold text-[#172C35] tabular-nums">
                      {storeRatingStats.reviewCount > 0
                        ? storeRatingStats.rating.toFixed(1)
                        : '—'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                      {storeRatingStats.reviewCount}{' '}
                      {storeRatingStats.reviewCount === 1 ? 'review' : 'reviews'} ·{' '}
                      {followersCount} {followersCount === 1 ? 'follower' : 'followers'}
                    </p>
                  </div>
                </button>
              </div>

              {/* 2-Col Mobile / 5-Col Desktop Quick-Action Seller Hub */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#172C35]">Quick Actions</h3>
                  <p className="text-xs text-slate-500">Tap any card to manage your shop</p>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-3.5">
                  <button
                    type="button"
                    onClick={() => {
                      resetProductForm();
                      setTab('products');
                      scrollToRefAfterTabSwitch(productFormRef);
                    }}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#2457D6] text-white flex items-center justify-center shrink-0">
                        <Plus className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Add Product</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        {isAtProductLimit
                          ? 'Slot limit reached · Manage or upgrade'
                          : `List a new item · ${Math.max(0, effectiveListingAllowance - activeProductsCount)} slots left`}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('products')}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <Package className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Manage Products</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        Edit, pause, or log sales · {myProducts.length} listed
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setTab(pendingOrdersCount === 0 && pendingBookings > 0 ? 'bookings' : 'orders')
                    }
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <ClipboardList className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Orders &amp; Requests</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        {pendingOrdersCount + pendingBookings > 0
                          ? `${pendingOrdersCount + pendingBookings} waiting for review`
                          : `${myOrders.length} orders · ${myBookings.length} bookings`}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/messages')}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <MessageSquare className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Customer Messages</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        {unreadMessagesCount > 0
                          ? `${unreadMessagesCount} unread buyer ${unreadMessagesCount === 1 ? 'chat' : 'chats'}`
                          : 'Reply to buyer inquiries'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTab('products');
                      scrollToRefAfterTabSwitch(listingPackagesRef);
                    }}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <CreditCard className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Subscription &amp; Slots</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        {packageActive
                          ? `${myStore.activePackageName} · ${packageDaysLeft}d remaining`
                          : '5 free slots · Upgrade from ₦500'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('promote')}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Promote &amp; Boost</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        {activePromotionsCount > 0
                          ? `${activePromotionsCount} featured campaign${activePromotionsCount === 1 ? '' : 's'} live`
                          : pendingPromotionsCount > 0
                            ? `${pendingPromotionsCount} promo awaiting review`
                            : 'Feature products from ₦500'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOverviewSection('reviews')}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <Star className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Ratings &amp; Reviews</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        {storeRatingStats.reviewCount > 0
                          ? `${storeRatingStats.rating.toFixed(1)} avg across ${storeRatingStats.reviewCount} reviews`
                          : 'View customer feedback'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOverviewSection('insights')}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <BarChart3 className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Analytics &amp; Insights</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        Sales volume, ad reach &amp; audience
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('services')}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <Briefcase className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Services &amp; Slots</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug tabular-nums">
                        Manage bookable work · {myServices.length} active
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="group bg-white border border-slate-200 hover:border-[#2457D6]/50 active:scale-[0.99] transition-all rounded-2xl p-4 text-left flex flex-col justify-between gap-3.5 min-h-[128px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-10 h-10 rounded-xl bg-[#F4F6FA] text-[#172C35] group-hover:bg-[#172C35] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                        <SlidersHorizontal className="w-5 h-5" />
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#2457D6] transition-colors" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">Store Settings</p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                        Logo, banner, hours &amp; WhatsApp
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            </>
          )}

          {overviewSection === 'reviews' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#172C35]">
                    Customer Ratings &amp; Reviews
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Buyer ratings left across your storefront, products, and services.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-2xl font-extrabold text-[#172C35] tabular-nums">
                      {storeRatingStats.reviewCount > 0
                        ? storeRatingStats.rating.toFixed(1)
                        : '—'}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {storeRatingStats.reviewCount}{' '}
                      {storeRatingStats.reviewCount === 1 ? 'review' : 'reviews'}
                    </p>
                  </div>
                  <div className="w-11 h-11 rounded-xl bg-[#F4F6FA] flex items-center justify-center shrink-0">
                    <Star
                      className={`w-5 h-5 ${
                        storeRatingStats.reviewCount > 0
                          ? 'fill-[#B8E34A] text-[#172C35]'
                          : 'text-slate-300'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {storeRelatedReviews.length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <p className="text-sm font-bold text-[#172C35]">No customer reviews yet</p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Once buyers rate your store or listings from your storefront and product pages, their scores and feedback will appear here.
                  </p>
                  <Link
                    to={`/stores/${myStore.id}`}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-bold hover:bg-[#102027]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Preview public storefront
                  </Link>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 bg-[#F8FAFC] border border-slate-100 rounded-xl p-3.5">
                    {[5, 4, 3, 2, 1].map((stars) => {
                      const count = storeRelatedReviews.filter(
                        (r) => Math.round(Number(r.rating || 0)) === stars
                      ).length;
                      const pct = Math.round((count / storeRelatedReviews.length) * 100);
                      return (
                        <div key={stars} className="space-y-1">
                          <div className="flex items-center justify-between text-xs tabular-nums">
                            <span className="font-bold text-[#172C35]">{stars} ★</span>
                            <span className="text-slate-500">{count}</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#2457D6]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="divide-y divide-slate-100">
                    {storeRelatedReviews.map((rev) => {
                      const prod = storeProductById.get(rev.targetId);
                      const svc = storeServiceById.get(rev.targetId);
                      const targetLabel = prod
                        ? `Product · ${prod.title}`
                        : svc
                          ? `Service · ${svc.title}`
                          : 'Storefront review';
                      return (
                        <div key={rev.id} className="py-3.5 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#172C35]">
                                {rev.authorName || 'YardPlug Buyer'}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">{targetLabel}</p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="text-xs font-extrabold text-[#172C35] tabular-nums inline-flex items-center gap-1">
                                <Star className="w-3.5 h-3.5 fill-[#B8E34A] text-[#172C35]" />
                                {Number(rev.rating || 0).toFixed(1)}
                              </p>
                              <p className="text-[11px] text-slate-400 tabular-nums">
                                {formatDateUTC(rev.createdAt)}
                              </p>
                            </div>
                          </div>
                          {rev.comment && (
                            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                              {rev.comment}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {overviewSection === 'insights' && (() => {
            const completedOrdersCount = myOrders.filter((o) => o.status === 'completed').length;
            const directSaleOrdersCount = myOrders.filter(
              (o) => o.source === 'direct_sale'
            ).length;
            const onlineOrdersCount = myOrders.length - directSaleOrdersCount;

            return (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-[#172C35]">
                      Analytics &amp; Performance Insights
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Live figures computed from your YardPlug orders, promotions, and listings.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setTab('promote')}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3] whitespace-nowrap"
                    >
                      Boost a product
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('products')}
                      className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#172C35] hover:bg-slate-50 whitespace-nowrap"
                    >
                      Manage catalog
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Order revenue</p>
                    <p className="text-xl font-extrabold text-[#172C35] tabular-nums">
                      {formatNaira(totalSalesKobo)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {completedOrdersCount} completed · {pendingOrdersCount} pending
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Promoted ad views</p>
                    <p className="text-xl font-extrabold text-[#172C35] tabular-nums">
                      {totalPromoImpressions.toLocaleString('en-NG')}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {totalPromoProductViews.toLocaleString('en-NG')} product opens
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Promoted sales</p>
                    <p className="text-xl font-extrabold text-[#2457D6] tabular-nums">
                      {totalPromoSalesCount.toLocaleString('en-NG')}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatNaira(totalPromoRevenueKobo)} tracked ad revenue
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Store followers</p>
                    <p className="text-xl font-extrabold text-[#172C35] tabular-nums">
                      {followersCount.toLocaleString('en-NG')}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {myBookings.length} service bookings
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
                    <span className="font-semibold text-[#172C35]">Order channel mix</span>
                    <span className="text-slate-600 tabular-nums">
                      {onlineOrdersCount} online checkout · {directSaleOrdersCount} direct logged
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
                    <span className="font-semibold text-[#172C35]">Listing slot usage</span>
                    <span className="text-slate-600 tabular-nums">
                      {activeProductsCount} / {effectiveListingAllowance} active slots (
                      {packageActive ? myStore.activePackageName : 'Free tier'})
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm">
                    <span className="font-semibold text-[#172C35]">Buyer rating score</span>
                    <span className="text-slate-600 tabular-nums">
                      {storeRatingStats.reviewCount > 0
                        ? `${storeRatingStats.rating.toFixed(1)} / 5.0 (${storeRatingStats.reviewCount} reviews)`
                        : 'No buyer reviews recorded yet'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'products' && (() => {
        const handleStartListingPackageFlw = async (pkg: ListingPackage) => {
          const email = accountEmail.trim();
          if (!email) {
            setPkgFlwError('A valid email address on your account is required for Flutterwave checkout.');
            return;
          }
          setSelectedPkgId(pkg.id);
          setPkgFlwLoadingId(pkg.id);
          setPkgFlwError(null);
          setPkgFlwNote(null);
          try {
            const res = await initiateListingPackageFlutterwavePayment({
              storeId: myStore.id,
              storeName: myStore.name,
              packageId: pkg.id,
              customerEmail: email,
              customerName: profile?.displayName || myStore.name,
              customerPhone: myApplication?.contactPhone || myStore.whatsappPhone || '',
              redirectUrl: `${window.location.origin}/sell?tab=products`,
            });
            setFlwConfigured(res.configured);
            if (res.error) {
              setPkgFlwError(res.error);
              return;
            }
            if (res.reference) {
              setPkgFlwTxRef(res.reference);
            }
            try {
              window.sessionStorage.setItem(
                'yp_lp_flw_draft',
                JSON.stringify({ packageId: pkg.id, txRef: res.reference })
              );
            } catch {
              // ignore storage errors
            }
            if (!res.configured) {
              setPkgFlwUrl(null);
              setPkgFlwNote(res.message);
              return;
            }
            if (res.paymentUrl) {
              setPkgFlwUrl(res.paymentUrl);
              setPkgFlwNote(
                `Checkout ready for ${pkg.name} (${formatNaira(pkg.priceKobo)}). Complete payment on Flutterwave, then your ${pkg.listingLimit} listing slots unlock automatically.`
              );
            }
          } finally {
            setPkgFlwLoadingId(null);
          }
        };

        const handleVerifyListingPackageFlw = async () => {
          const refToCheck = pkgFlwTxRef.trim();
          if (refToCheck.length < 4) {
            setPkgFlwError('Click Upgrade with Flutterwave on a plan or enter your payment tx_ref first.');
            return;
          }
          setVerifyingPkgFlw(true);
          setPkgFlwError(null);
          try {
            const res = await verifyFlutterwavePayment({
              txRef: refToCheck,
              storeId: myStore.id,
              purpose: 'listing_package',
              packageId: selectedPkgId || undefined,
            });
            setFlwConfigured(res.configured);
            if (res.reference) {
              setPkgFlwTxRef(res.reference);
            }
            const resolvedPkgId = res.packageId || selectedPkgId;
            if (res.verified && res.reference && resolvedPkgId) {
              const activated = await activateListingPackagePurchase({
                packageId: resolvedPkgId,
                paymentReference: res.reference,
                flwTransactionId: res.transactionId,
                payerName: res.payerName,
              });
              if (activated) {
                setPkgFlwUrl(null);
                setPkgFlwNote(null);
                setPkgFlwTxRef('');
                try {
                  window.sessionStorage.removeItem('yp_lp_flw_draft');
                } catch {
                  // ignore
                }
              }
            } else {
              setPkgFlwNote(res.message);
            }
          } finally {
            setVerifyingPkgFlw(false);
          }
        };

        return (
        <div className="space-y-5">
          {/* Listing Allowance & Instant Flutterwave Upgrades */}
          <div
            ref={listingPackagesRef}
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 scroll-mt-20"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#172C35]">Product Listing Slots</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-bold tabular-nums ${
                      isAtProductLimit
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-100 text-[#2457D6]'
                    }`}
                  >
                    {activeProductsCount} / {effectiveListingAllowance} active used
                  </span>
                  {packageActive ? (
                    <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                      {myStore.activePackageName || 'Paid Plan'} · {packageDaysLeft}d left
                    </span>
                  ) : myStore.activePackageId && myStore.packageExpiresAt ? (
                    <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      Plan expired · Free {FREE_LISTING_ALLOWANCE}-slot limit active
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-600">
                      Free Plan ({FREE_LISTING_ALLOWANCE} active listings)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Every store gets <strong>{FREE_LISTING_ALLOWANCE} active product listings free</strong>. Pausing or deleting a product frees a slot immediately, or upgrade via Flutterwave for instant slot unlock based on your chosen plan.
                  {pausedProductsCount > 0 ? ` (${pausedProductsCount} paused)` : ''}
                </p>
              </div>
              {effectiveListingAllowance > 0 && (
                <div className="w-full md:w-48 shrink-0">
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isAtProductLimit ? 'bg-amber-500' : 'bg-[#2457D6]'
                      }`}
                      style={{
                        width: `${Math.min(100, Math.round((activeProductsCount / effectiveListingAllowance) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {pkgFlwError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{pkgFlwError}</span>
              </div>
            )}

            {(pkgFlwNote || pkgFlwUrl) && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-2.5 text-xs">
                {pkgFlwNote && <p className="text-[#172C35] font-medium">{pkgFlwNote}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  {pkgFlwUrl && (
                    <a
                      href={pkgFlwUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3] inline-flex items-center gap-1.5"
                    >
                      Pay on Flutterwave <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  {pkgFlwTxRef && (
                    <button
                      type="button"
                      disabled={verifyingPkgFlw}
                      onClick={() => void handleVerifyListingPackageFlw()}
                      className="min-h-[36px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60 inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {verifyingPkgFlw ? 'Verifying…' : 'Verify & Unlock Slots'}
                    </button>
                  )}
                  {pkgFlwTxRef && (
                    <span className="text-[11px] font-mono text-slate-600">
                      Ref: {pkgFlwTxRef}
                    </span>
                  )}
                </div>
              </div>
            )}

            {availableListingPackages.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {availableListingPackages.map((pkg) => {
                  const isCurrentActive =
                    packageActive && myStore.activePackageId === pkg.id;
                  const isLoadingThis = pkgFlwLoadingId === pkg.id;
                  return (
                    <div
                      key={pkg.id}
                      className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                        isCurrentActive
                          ? 'border-emerald-300 bg-emerald-50/40'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-extrabold text-[#172C35]">{pkg.name}</p>
                          <span className="text-sm font-extrabold text-[#2457D6] tabular-nums">
                            {formatNaira(pkg.priceKobo)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-700">
                          Up to {pkg.listingLimit} active products · {pkg.durationDays} days
                        </p>
                        {pkg.description && (
                          <p className="text-[11px] text-slate-500 leading-relaxed">{pkg.description}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={pkgFlwLoadingId !== null || verifyingPkgFlw}
                        onClick={() => void handleStartListingPackageFlw(pkg)}
                        className={`w-full min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 ${
                          isCurrentActive
                            ? 'border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50'
                            : 'bg-[#172C35] text-white hover:bg-[#102027]'
                        }`}
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        {isLoadingThis
                          ? 'Preparing checkout…'
                          : isCurrentActive
                            ? `Extend (+${pkg.durationDays}d)`
                            : `Upgrade · ${formatNaira(pkg.priceKobo)}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {myPkgPurchases.length > 0 && (
              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                <span className="font-semibold text-slate-600">Last upgrade:</span>
                <span>
                  {myPkgPurchases[0].packageName} ({formatNaira(myPkgPurchases[0].amountKobo)}) · Ref{' '}
                  <span className="font-mono">{myPkgPurchases[0].paymentReference}</span> · Paid{' '}
                  {formatDateUTC(myPkgPurchases[0].createdAt)}
                </span>
              </div>
            )}
          </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            ref={productFormRef}
            onSubmit={handleAddProduct}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5 scroll-mt-20"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
                {editingProductId ? (
                  <>
                    <Pencil className="w-4 h-4 text-[#2457D6]" /> Edit product
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-[#2457D6]" /> Add product
                  </>
                )}
              </h2>
              {editingProductId && (
                <button
                  type="button"
                  onClick={resetProductForm}
                  className="text-xs font-semibold text-slate-500 hover:text-[#172C35]"
                >
                  Cancel edit
                </button>
              )}
            </div>
            {productFormError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {productFormError}
              </div>
            )}
            <input
              required
              minLength={2}
              maxLength={120}
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="Product title"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
            <textarea
              rows={2}
              maxLength={1200}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              placeholder="Short description (min 5 chars if provided)"
              className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                min={1}
                value={pPrice}
                onChange={(e) => setPPrice(e.target.value)}
                placeholder="Price (₦)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
              <input
                required
                type="number"
                min={0}
                value={pStock}
                onChange={(e) => setPStock(e.target.value)}
                placeholder="Stock qty"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div className={editingProductId ? 'grid grid-cols-2 gap-3' : ''}>
              <select
                value={pCat}
                onChange={(e) => setPCat(e.target.value as CategorySlug)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {categories.filter((c) => c.slug !== 'all').map((c) => (
                  <option key={c.id} value={c.slug}>{c.name}</option>
                ))}
              </select>
              {editingProductId && (
                <select
                  value={pStatus}
                  onChange={(e) => setPStatus(e.target.value as ListingStatus)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              )}
            </div>

            {/* Product Image */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#2457D6]" />
                  Product photo (optional)
                </span>
                {pImageUrl && (
                  <button
                    type="button"
                    onClick={() => setPImageUrl('')}
                    className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-0.5"
                  >
                    <X className="w-3 h-3" /> Remove
                  </button>
                )}
              </div>
              {pImageUrl ? (
                <img
                  src={pImageUrl}
                  alt="Product preview"
                  className="w-full h-36 object-cover rounded-xl border border-slate-200 bg-white"
                />
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[36px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#172C35] hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5">
                  <UploadCloud className="w-3.5 h-3.5 text-[#2457D6]" />
                  {pImageUrl ? 'Change photo' : 'Upload photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleProductImageUpload(e)}
                    className="sr-only"
                  />
                </label>
                <span className="text-[11px] text-slate-500">JPG, PNG, or WebP</span>
              </div>
              <input
                type="url"
                value={pImageUrl.startsWith('data:') ? '' : pImageUrl}
                onChange={(e) => setPImageUrl(e.target.value)}
                placeholder="Or paste an image URL (https://...)"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-xs focus:border-[#2457D6] focus:outline-none"
              />
            </div>

            {!editingProductId && isAtProductLimit && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                You&apos;ve used all <strong>{effectiveListingAllowance}</strong> active product slots. Choose an upgrade plan above or pause an existing product to publish more.
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={publishingProduct || (!editingProductId && isAtProductLimit)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] disabled:opacity-60"
              >
                {publishingProduct
                  ? editingProductId
                    ? 'Saving...'
                    : 'Publishing...'
                  : editingProductId
                    ? 'Save changes'
                    : 'Publish product'}
              </button>
              {editingProductId && (
                <button
                  type="button"
                  onClick={resetProductForm}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {myProducts.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No products yet.</p>
            ) : (
              myProducts.map((p) => (
                <div key={p.id} className="p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200/80">
                        <ListingVisual src={p.imageUrl} alt={p.title} variant={p.visualVariant} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#172C35] truncate">{p.title}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {formatNaira(p.priceKobo)} · {p.stock > 0 ? `${p.stock} in stock` : 'Sold out'} ·{' '}
                          <span className={p.status === 'active' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                            {p.status}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openRecordSaleForProduct(p)}
                        className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                          sellingProductId === p.id
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        }`}
                      >
                        <ShoppingBag className="w-3.5 h-3.5" /> Mark Sold
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePromoteListing(p.title, p.id)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#2457D6] hover:bg-blue-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> Promote
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditProduct(p)}
                        aria-label={`Edit ${p.title}`}
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#172C35] hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                      {confirmDeleteProductId === p.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              const deleted = await removeVendorProduct(p.id);
                              if (deleted && editingProductId === p.id) resetProductForm();
                              setConfirmDeleteProductId(null);
                            }}
                            className="min-h-[34px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProductId(null)}
                            className="min-h-[34px] px-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProductId(p.id)}
                          aria-label={`Delete ${p.title}`}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {sellingProductId === p.id && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-emerald-950">
                          Record sale for &ldquo;{p.title}&rdquo;
                        </p>
                        <span className="text-[11px] text-emerald-800">
                          Updates Order Volume &amp; Total Orders
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Quantity sold
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={500}
                            value={saleQty}
                            onChange={(e) => {
                              const nextQtyStr = e.target.value;
                              setSaleQty(nextQtyStr);
                              if (!saleAmountEdited) {
                                const q = Math.max(1, Math.round(Number(nextQtyStr) || 1));
                                setSaleAmountNaira(String(Math.round((p.priceKobo * q) / 100)));
                              }
                            }}
                            className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-200 bg-white text-xs tabular-nums focus:border-[#2457D6] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Amount sold for (₦)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={saleAmountNaira}
                            onChange={(e) => {
                              setSaleAmountEdited(true);
                              setSaleAmountNaira(e.target.value);
                            }}
                            placeholder={String(Math.round(p.priceKobo / 100))}
                            className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-200 bg-white text-xs font-semibold tabular-nums focus:border-[#2457D6] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                            Buyer name / note (optional)
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={saleBuyerName}
                            onChange={(e) => setSaleBuyerName(e.target.value)}
                            placeholder="e.g. WhatsApp buyer"
                            className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-200 bg-white text-xs focus:border-[#2457D6] focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={saleMarkSoldOut}
                            onChange={(e) => setSaleMarkSoldOut(e.target.checked)}
                            className="accent-emerald-600 rounded"
                          />
                          Mark product sold out (0 left in stock)
                        </label>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSellingProductId(null)}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={recordingSale}
                            onClick={() => void handleSubmitRecordSale(p)}
                            className="min-h-[36px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
                          >
                            {recordingSale ? 'Saving...' : 'Save sale'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
        </div>
        );
      })()}

      {tab === 'services' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleAddService} className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
                {editingServiceId ? (
                  <>
                    <Pencil className="w-4 h-4 text-[#2457D6]" /> Edit service
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4 text-[#2457D6]" /> Add service
                  </>
                )}
              </h2>
              {editingServiceId && (
                <button
                  type="button"
                  onClick={resetServiceForm}
                  className="text-xs font-semibold text-slate-500 hover:text-[#172C35]"
                >
                  Cancel edit
                </button>
              )}
            </div>
            {serviceFormError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {serviceFormError}
              </div>
            )}
            <input
              required
              minLength={2}
              maxLength={120}
              value={sTitle}
              onChange={(e) => setSTitle(e.target.value)}
              placeholder="Service name"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <textarea
              rows={2}
              maxLength={1200}
              value={sDesc}
              onChange={(e) => setSDesc(e.target.value)}
              placeholder="Service description (min 5 chars if provided)"
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                type="number"
                min={1}
                value={sPrice}
                onChange={(e) => setSPrice(e.target.value)}
                placeholder="Starting price (₦)"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
              <input
                type="number"
                min={15}
                value={sDuration}
                onChange={(e) => setSDuration(e.target.value)}
                placeholder="Minutes"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>
            <div className={editingServiceId ? 'grid grid-cols-2 gap-3' : ''}>
              <select
                value={sCat}
                onChange={(e) => setSCat(e.target.value as CategorySlug)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {categories.filter((c) => c.slug !== 'all').map((c) => (
                  <option key={c.id} value={c.slug}>{c.name}</option>
                ))}
              </select>
              {editingServiceId && (
                <select
                  value={sStatus}
                  onChange={(e) => setSStatus(e.target.value as ListingStatus)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="active">Active</option>
                  <option value="paused">Paused</option>
                </select>
              )}
            </div>
            <input
              value={sSlots}
              onChange={(e) => setSSlots(e.target.value)}
              placeholder="Comma-separated appointment slots"
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm"
            />

            {/* Service Image */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#2457D6]" />
                  Service photo (optional)
                </span>
                {sImageUrl && (
                  <button
                    type="button"
                    onClick={() => setSImageUrl('')}
                    className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-0.5"
                  >
                    <X className="w-3 h-3" /> Remove
                  </button>
                )}
              </div>
              {sImageUrl ? (
                <img
                  src={sImageUrl}
                  alt="Service preview"
                  className="w-full h-36 object-cover rounded-xl border border-slate-200 bg-white"
                />
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[36px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#172C35] hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1.5">
                  <UploadCloud className="w-3.5 h-3.5 text-[#2457D6]" />
                  {sImageUrl ? 'Change photo' : 'Upload photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleServiceImageUpload(e)}
                    className="sr-only"
                  />
                </label>
                <span className="text-[11px] text-slate-500">JPG, PNG, or WebP</span>
              </div>
              <input
                type="url"
                value={sImageUrl.startsWith('data:') ? '' : sImageUrl}
                onChange={(e) => setSImageUrl(e.target.value)}
                placeholder="Or paste an image URL (https://...)"
                className="w-full min-h-[38px] px-3 rounded-lg border border-slate-200 bg-white text-xs focus:border-[#2457D6] focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                disabled={publishingService}
                className="flex-1 min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] disabled:opacity-60"
              >
                {publishingService
                  ? editingServiceId
                    ? 'Saving...'
                    : 'Publishing...'
                  : editingServiceId
                    ? 'Save changes'
                    : 'Publish service'}
              </button>
              {editingServiceId && (
                <button
                  type="button"
                  onClick={resetServiceForm}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {myServices.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No services listed yet.</p>
            ) : (
              myServices.map((s) => (
                <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200/80">
                      <ListingVisual src={s.imageUrl} alt={s.title} variant={s.visualVariant} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#172C35] truncate">{s.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        From {formatNaira(s.startingPriceKobo)} · ~{s.durationMinutes} mins · {s.availableSlots.length} slots ·{' '}
                        <span className={s.status === 'active' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                          {s.status}
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePromoteListing(s.title)}
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#2457D6] hover:bg-blue-50 inline-flex items-center gap-1"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> Promote
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditService(s)}
                      aria-label={`Edit ${s.title}`}
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#172C35] hover:bg-slate-50 inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
                    </button>
                    {confirmDeleteServiceId === s.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            const deleted = await removeVendorService(s.id);
                            if (deleted && editingServiceId === s.id) resetServiceForm();
                            setConfirmDeleteServiceId(null);
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteServiceId(null)}
                          className="min-h-[34px] px-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteServiceId(s.id)}
                        aria-label={`Delete ${s.title}`}
                        className="p-2 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          {/* Order Filters and Stats */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setOrderFilterTab('all')}
                className={`px-3 py-1.5 rounded-xl transition-colors ${
                  orderFilterTab === 'all'
                    ? 'bg-[#172C35] text-white font-bold'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                All Orders ({myOrders.length})
              </button>
              <button
                type="button"
                onClick={() => setOrderFilterTab('pending')}
                className={`px-3 py-1.5 rounded-xl transition-colors ${
                  orderFilterTab === 'pending'
                    ? 'bg-amber-600 text-white font-bold'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Pending Action ({myOrders.filter((o) => o.status === 'pending').length})
              </button>
              <button
                type="button"
                onClick={() => setOrderFilterTab('paid')}
                className={`px-3 py-1.5 rounded-xl transition-colors ${
                  orderFilterTab === 'paid'
                    ? 'bg-emerald-700 text-white font-bold'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Paid ({myOrders.filter((o) => o.paymentStatus === 'verified').length})
              </button>
              <button
                type="button"
                onClick={() => setOrderFilterTab('completed')}
                className={`px-3 py-1.5 rounded-xl transition-colors ${
                  orderFilterTab === 'completed'
                    ? 'bg-[#2457D6] text-white font-bold'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Completed ({myOrders.filter((o) => o.status === 'completed').length})
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 self-end sm:self-auto">
              <span className="text-xs text-slate-500 font-medium">
                Order Volume: <strong className="text-[#172C35] tabular-nums">{formatNaira(totalSalesKobo)}</strong>
              </span>
              {myProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!showQuickSaleForm) {
                      const firstProd = myProducts[0];
                      setQuickSaleProductId(firstProd.id);
                      setSaleQty('1');
                      setSaleAmountNaira(String(Math.round(firstProd.priceKobo / 100)));
                      setSaleAmountEdited(false);
                      setSaleBuyerName('');
                      setSaleMarkSoldOut(firstProd.stock <= 1);
                    }
                    setShowQuickSaleForm((v) => !v);
                  }}
                  className="min-h-[34px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Record Sale
                </button>
              )}
            </div>
          </div>

          {showQuickSaleForm && myProducts.length > 0 && (() => {
            const targetProd = myProducts.find((p) => p.id === quickSaleProductId) || myProducts[0];
            return (
              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm text-emerald-950">Record completed sale (WhatsApp / in-person)</p>
                  <button
                    type="button"
                    onClick={() => setShowQuickSaleForm(false)}
                    className="text-xs font-semibold text-slate-500 hover:text-[#172C35]"
                  >
                    Close
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Product</label>
                    <select
                      value={targetProd.id}
                      onChange={(e) => {
                        const next = myProducts.find((p) => p.id === e.target.value);
                        setQuickSaleProductId(e.target.value);
                        if (next) {
                          setSaleQty('1');
                          setSaleAmountNaira(String(Math.round(next.priceKobo / 100)));
                          setSaleAmountEdited(false);
                          setSaleMarkSoldOut(next.stock <= 1);
                        }
                      }}
                      className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-200 bg-white text-xs"
                    >
                      {myProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({formatNaira(p.priceKobo)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Quantity sold</label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={saleQty}
                      onChange={(e) => {
                        const nextQtyStr = e.target.value;
                        setSaleQty(nextQtyStr);
                        if (!saleAmountEdited) {
                          const q = Math.max(1, Math.round(Number(nextQtyStr) || 1));
                          setSaleAmountNaira(String(Math.round((targetProd.priceKobo * q) / 100)));
                        }
                      }}
                      className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-200 bg-white text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Amount sold for (₦)</label>
                    <input
                      type="number"
                      min={1}
                      value={saleAmountNaira}
                      onChange={(e) => {
                        setSaleAmountEdited(true);
                        setSaleAmountNaira(e.target.value);
                      }}
                      className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-200 bg-white text-xs font-semibold tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Buyer name / note</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={saleBuyerName}
                      onChange={(e) => setSaleBuyerName(e.target.value)}
                      placeholder="e.g. WhatsApp buyer"
                      className="w-full min-h-[38px] px-3 rounded-lg border border-emerald-200 bg-white text-xs"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saleMarkSoldOut}
                      onChange={(e) => setSaleMarkSoldOut(e.target.checked)}
                      className="accent-emerald-600 rounded"
                    />
                    Mark product sold out (0 left in stock)
                  </label>
                  <button
                    type="button"
                    disabled={recordingSale}
                    onClick={() => void handleSubmitRecordSale(targetProd)}
                    className="min-h-[38px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60"
                  >
                    {recordingSale ? 'Saving...' : 'Save completed sale'}
                  </button>
                </div>
              </div>
            );
          })()}

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 shadow-xs">
            {myOrders.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No incoming orders yet.</p>
            ) : (
              myOrders
                .filter((order) => {
                  if (orderFilterTab === 'pending') return order.status === 'pending';
                  if (orderFilterTab === 'paid') return order.paymentStatus === 'verified';
                  if (orderFilterTab === 'completed') return order.status === 'completed';
                  return true;
                })
                .map((order) => {
                  const isPaid = order.paymentStatus === 'verified';
                  const isDirectSale = order.source === 'direct_sale';
                  const isPickup = order.fulfillment === 'pickup';
                  const codeVal = pickupCodeInput[order.id] || '';

                  return (
                    <div key={order.id} className="p-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-[#172C35]">
                              {order.customerName}
                            </p>
                            <span className="text-xs text-slate-500 font-mono font-bold">
                              #{order.id.slice(-6).toUpperCase()}
                            </span>
                            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 capitalize font-medium">
                              {isDirectSale ? 'direct sale' : order.fulfillment}
                            </span>
                            <span
                              className={`text-xs px-2.5 py-0.5 rounded-full font-bold ${
                                isPaid
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : order.paymentMethod === 'pay_online'
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-blue-100 text-blue-900'
                              }`}
                            >
                              {isDirectSale
                                ? '✓ Recorded Sale'
                                : isPaid
                                  ? '✓ Paid (Flutterwave)'
                                  : order.paymentMethod === 'pay_online'
                                    ? '⏳ Awaiting Payment'
                                    : '📦 Pay on Pickup'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 flex items-center gap-2">
                            <span>Phone: <a href={`tel:${order.customerPhone}`} className="text-[#2457D6] font-semibold hover:underline">{order.customerPhone}</a></span>
                            {order.deliveryAddress && <span>· Deliver to: <strong>{order.deliveryAddress}</strong></span>}
                          </p>
                          <div className="pt-0.5">
                            <DualPresenceBar
                              sellerPresence={orderPresenceMap[order.vendorUid]}
                              buyerPresence={orderPresenceMap[order.buyerUid]}
                              nowMs={orderPresenceNowMs}
                            />
                          </div>
                        </div>
                        <div className="text-left sm:text-right">
                          <p className="text-base font-extrabold text-[#172C35] tabular-nums">
                            {formatNaira(order.totalKobo)}
                          </p>
                          <span className="text-xs font-semibold capitalize text-[#2457D6]">
                            Status: {order.status}
                          </span>
                        </div>
                      </div>

                      <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3 text-xs text-slate-700">
                        <span className="text-slate-500 font-medium">Items: </span>
                        <strong className="text-[#172C35]">{order.itemsSummary}</strong>
                      </div>

                      {/* Pickup Handover Collection Code Verification */}
                      {isPickup && order.status !== 'completed' && order.status !== 'cancelled' && (
                        <div className="bg-[#B8E34A]/10 border border-[#B8E34A]/60 rounded-xl p-3.5 space-y-2">
                          <p className="text-xs font-bold text-[#172C35] flex items-center gap-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-emerald-700" />
                            Verify Customer Pickup Collection Code
                          </p>
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              maxLength={6}
                              placeholder="Enter buyer's 6-digit code"
                              value={codeVal}
                              onChange={(e) =>
                                setPickupCodeInput((prev) => ({ ...prev, [order.id]: e.target.value.trim() }))
                              }
                              className="px-3 min-h-[38px] rounded-lg border border-slate-300 text-xs font-mono font-bold bg-white focus:outline-none focus:border-[#2457D6]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!codeVal) {
                                  pushToast('Code required', 'Ask customer for their 6-digit collection code.', 'warning');
                                  return;
                                }
                                if (order.pickupCode && codeVal === order.pickupCode) {
                                  updateOrderStatus(order.id, 'completed');
                                  pushToast('Collection Confirmed!', 'Pickup code matches. Order marked delivered.', 'success');
                                  setPickupCodeInput((prev) => ({ ...prev, [order.id]: '' }));
                                } else {
                                  pushToast('Invalid code', 'The code entered does not match this order.', 'error');
                                }
                              }}
                              className="min-h-[38px] px-4 rounded-lg bg-[#172C35] text-white text-xs font-bold hover:bg-slate-800 transition-colors"
                            >
                              Verify & Handover
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Pay-on-Pickup Direct Handover Notice */}
                      {order.paymentMethod === 'pay_on_pickup' && !isPaid && (
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
                          <div>
                            <p className="font-bold">Direct Handover Payment</p>
                            <p className="text-amber-800">
                              Collect {formatNaira(order.totalKobo)} directly from the buyer upon inspection and handover. YardPlug does not currently process product payments.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Order Status Workflow Buttons */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        <span className="text-[11px] text-slate-400">
                          Ordered on {new Date(order.createdAt).toLocaleDateString()}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {order.status === 'pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  updateOrderStatus(order.id, 'accepted');
                                  pushToast('Order Accepted', `Order #${order.id.slice(-6).toUpperCase()} accepted.`, 'success');
                                }}
                                className="min-h-[36px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3]"
                              >
                                Accept Order
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  updateOrderStatus(order.id, 'rejected');
                                  pushToast('Order Rejected', 'Order declined.', 'info');
                                }}
                                className="min-h-[36px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {order.status === 'accepted' && (
                            <button
                              type="button"
                              onClick={() => {
                                updateOrderStatus(order.id, 'preparing');
                                pushToast('Status Updated', 'Order is now being prepared.', 'info');
                              }}
                              className="min-h-[36px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold hover:bg-[#1B46B3]"
                            >
                              Mark Preparing
                            </button>
                          )}
                          {order.status === 'preparing' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  updateOrderStatus(order.id, 'ready');
                                  pushToast('Ready for Pickup', 'Customer notified to come for pickup.', 'success');
                                }}
                                className="min-h-[36px] px-4 rounded-xl bg-[#B8E34A] text-[#172C35] text-xs font-bold hover:bg-[#a6d13e]"
                              >
                                Ready for Pickup
                              </button>
                              {order.fulfillment === 'delivery' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateOrderStatus(order.id, 'dispatched');
                                    pushToast('Dispatched', 'Order dispatched for delivery.', 'info');
                                  }}
                                  className="min-h-[36px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold hover:bg-[#1B46B3]"
                                >
                                  Dispatched
                                </button>
                              )}
                            </>
                          )}
                          {(order.status === 'ready' || order.status === 'dispatched') && (
                            <button
                              type="button"
                              onClick={() => {
                                updateOrderStatus(order.id, 'completed');
                                pushToast('Order Completed', 'Order marked delivered and complete.', 'success');
                              }}
                              className="min-h-[36px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-bold hover:bg-slate-800"
                            >
                              Mark Delivered
                            </button>
                          )}
                          {confirmDeleteOrderId === order.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingOrderId === order.id}
                                onClick={async () => {
                                  setDeletingOrderId(order.id);
                                  await deleteOrder(order.id);
                                  setDeletingOrderId(null);
                                  setConfirmDeleteOrderId(null);
                                }}
                                className="min-h-[36px] px-3 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 disabled:opacity-60"
                              >
                                {deletingOrderId === order.id ? 'Deleting…' : 'Confirm delete'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingOrderId === order.id}
                                onClick={() => setConfirmDeleteOrderId(null)}
                                className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOrderId(order.id)}
                              aria-label={`Delete order #${order.id.slice(-6).toUpperCase()}`}
                              className="min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      )}

      {tab === 'bookings' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {myBookings.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No service bookings yet.</p>
          ) : (
            myBookings.map((b) => (
              <div key={b.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#172C35]">
                    {b.serviceTitle} — {b.customerName}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{b.appointmentSlot} · {b.customerPhone}</p>
                  <p className="text-xs font-semibold capitalize text-[#2457D6] mt-1">Status: {b.status}</p>
                </div>
                {b.status === 'requested' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'confirmed')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'rejected')}
                      className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-red-700"
                    >
                      Decline
                    </button>
                  </div>
                )}
                {b.status === 'confirmed' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'rescheduled')}
                      className="min-h-[38px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-[#172C35]"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => updateBookingStatus(b.id, 'completed')}
                      className="min-h-[38px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold"
                    >
                      Complete
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'promote' && (() => {
        const activeVendorProducts = myProducts.filter((p) => p.status === 'active');
        const resolvedProduct =
          activeVendorProducts.find((p) => p.id === promoProductId) ??
          (renewingPromoId
            ? myProducts.find((p) => p.id === promotions.find((x) => x.id === renewingPromoId)?.productId)
            : undefined) ??
          activeVendorProducts[0];
        const selectedPlan = getPromotionPlanById(promoPlanId) ?? PROMOTION_PLANS[0];
        const myPromotions = promotions.filter((p) => p.storeId === myStore.id || p.vendorUid === profile?.uid);
        const totalImpressions = myPromotions.reduce((acc, p) => acc + (p.impressionsCount || 0), 0);
        const totalProductViews = myPromotions.reduce((acc, p) => acc + (p.productViewsCount || 0), 0);
        const totalAdSales = myPromotions.reduce((acc, p) => acc + (p.salesCount || 0), 0);
        const totalAdRevenueKobo = myPromotions.reduce((acc, p) => acc + (p.salesRevenueKobo || 0), 0);

        const handleStartPromoFlw = async (targetProduct: Product | undefined, renewId: string | null) => {
          if (!targetProduct) {
            setPromoError('Select an active product to promote first.');
            return;
          }
          const email = accountEmail.trim();
          if (!email) {
            setPromoError('A valid email address on your account is required for Flutterwave checkout.');
            return;
          }
          setGeneratingPromoFlw(true);
          setPromoError(null);
          setPromoFlwNote(null);
          setPromoFlwVerified(null);
          try {
            const res = await initiatePromotionFlutterwavePayment({
              storeId: myStore.id,
              storeName: myStore.name,
              productId: targetProduct.id,
              productTitle: targetProduct.title,
              planId: selectedPlan.id,
              customerEmail: email,
              customerName: promoPayerName.trim() || myStore.name,
              customerPhone: myApplication?.contactPhone || myStore.whatsappPhone || '',
              redirectUrl: `${window.location.origin}/sell?tab=promote`,
            });
            setFlwConfigured(res.configured);
            if (res.error) {
              setPromoError(res.error);
              return;
            }
            if (res.reference) {
              setPromoFlwTxRef(res.reference);
              setPromoPayRef(res.reference);
            }
            try {
              window.sessionStorage.setItem(
                'yp_promo_flw_draft',
                JSON.stringify({
                  renewPromoId: renewId || undefined,
                  productId: targetProduct.id,
                  productTitle: targetProduct.title,
                  planId: selectedPlan.id,
                  txRef: res.reference,
                })
              );
            } catch {
              // ignore
            }
            if (!res.configured) {
              setPromoFlwUrl(null);
              setPromoFlwNote(res.message);
              return;
            }
            if (res.paymentUrl) {
              setPromoFlwUrl(res.paymentUrl);
              setPromoFlwNote(
                `Checkout link ready for ${selectedPlan.name} (${formatNaira(selectedPlan.budgetKobo)}). Pay on Flutterwave, then click "Verify payment" below.`
              );
            }
          } finally {
            setGeneratingPromoFlw(false);
          }
        };

        const handleVerifyPromoFlw = async (targetProductId?: string) => {
          const refToCheck = (promoFlwTxRef || promoPayRef).trim();
          if (refToCheck.length < 4) {
            setPromoError('Start Flutterwave checkout or enter your tx_ref first.');
            return;
          }
          setVerifyingPromoFlw(true);
          setPromoError(null);
          try {
            const res = await verifyFlutterwavePayment({
              txRef: refToCheck,
              storeId: myStore.id,
              purpose: 'product_promotion',
              planId: selectedPlan.id,
              productId: targetProductId,
            });
            setFlwConfigured(res.configured);
            setPromoFlwVerified(res);
            if (res.reference) {
              setPromoFlwTxRef(res.reference);
              setPromoPayRef(res.reference);
            }
            if (res.payerName && !promoPayerName.trim()) {
              setPromoPayerName(res.payerName);
            }
            if (res.verified) {
              setPromoFlwNote(null);
              pushToast(
                'Payment verified',
                `Flutterwave confirmed ${formatNaira(selectedPlan.budgetKobo)}. Submit below for admin approval.`,
                'success'
              );
            } else {
              setPromoFlwNote(res.message);
            }
          } finally {
            setVerifyingPromoFlw(false);
          }
        };

        const handleSubmitPromotionForm = async (e: React.FormEvent) => {
          e.preventDefault();
          setPromoError(null);
          const targetProduct = resolvedProduct;
          if (!targetProduct) {
            setPromoError('Publish an active product first before starting a promotion.');
            return;
          }
          const cleanRef = promoPayRef.trim();
          if (cleanRef.length < 4) {
            setPromoError('Start Flutterwave checkout and complete payment first.');
            return;
          }

          if (flwConfigured === false) {
            setPromoError(
              'Flutterwave payments are not configured on the server yet. Please contact YardPlug Support.'
            );
            return;
          }

          let verifiedTransactionId = promoFlwVerified?.transactionId;
          const alreadyVerified =
            promoFlwVerified?.verified &&
            (!promoFlwVerified.reference || promoFlwVerified.reference === cleanRef);
          if (!alreadyVerified) {
            setSubmittingPromo(true);
            try {
              const check = await verifyFlutterwavePayment({
                txRef: cleanRef,
                storeId: myStore.id,
                purpose: 'product_promotion',
                planId: selectedPlan.id,
                productId: targetProduct.id,
              });
              setFlwConfigured(check.configured);
              setPromoFlwVerified(check);
              if (!check.configured) {
                setPromoError(
                  'Flutterwave payments are not configured on the server yet. Please contact YardPlug Support.'
                );
                return;
              }
              if (!check.verified) {
                setPromoFlwNote(check.message);
                setPromoError(
                  check.message || `Complete your ${formatNaira(selectedPlan.budgetKobo)} Flutterwave payment first.`
                );
                return;
              }
              verifiedTransactionId = check.transactionId;
            } finally {
              setSubmittingPromo(false);
            }
          }

          setSubmittingPromo(true);
          try {
            const payload = {
              planId: selectedPlan.id,
              paymentMethod: 'flutterwave' as const,
              paymentStatus: 'paid' as const,
              paymentReference: cleanRef,
              flwTransactionId: verifiedTransactionId,
              payerName: promoPayerName.trim() || undefined,
            };

            const ok = renewingPromoId
              ? await renewPromotion(renewingPromoId, payload)
              : await submitPromotion({
                  ...payload,
                  productId: targetProduct.id,
                  listingTitle: (promoTitle.trim() || targetProduct.title).slice(0, 120),
                  budgetKobo: selectedPlan.budgetKobo,
                  durationDays: selectedPlan.durationDays,
                });

            if (ok) {
              setRenewingPromoId(null);
              setPromoPayRef('');
              setPromoFlwUrl(null);
              setPromoFlwTxRef('');
              setPromoFlwNote(null);
              setPromoFlwVerified(null);
              try {
                window.sessionStorage.removeItem('yp_promo_flw_draft');
              } catch {
                // ignore
              }
            }
          } finally {
            setSubmittingPromo(false);
          }
        };

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={(e) => void handleSubmitPromotionForm(e)}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#2457D6]" />
                    {renewingPromoId ? 'Renew Promotion' : 'Promote a Product'}
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Minimum plan is <strong>₦500 for 3 days</strong>. Once approved by admin, your product goes live at the top of <strong>Featured Products</strong> with a <strong>Promoted</strong> badge until its duration ends.
                  </p>
                </div>
                {renewingPromoId && (
                  <button
                    type="button"
                    onClick={() => {
                      setRenewingPromoId(null);
                      setPromoFlwVerified(null);
                      setPromoFlwUrl(null);
                      setPromoPayRef('');
                      setPromoError(null);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-[#172C35] whitespace-nowrap shrink-0"
                  >
                    Cancel renew
                  </button>
                )}
              </div>

              {promoError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{promoError}</span>
                </div>
              )}

              {activeVendorProducts.length === 0 && !renewingPromoId ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                  <p className="font-semibold">No active products to promote yet</p>
                  <p>Publish at least one active product first before purchasing a promotion plan.</p>
                  <button
                    type="button"
                    onClick={() => setTab('products')}
                    className="min-h-[34px] px-3 rounded-lg bg-[#172C35] text-white text-xs font-semibold"
                  >
                    Go to Products
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="promo-product-select" className="block text-xs font-medium text-slate-600 mb-1">
                      Product to boost
                    </label>
                    <select
                      id="promo-product-select"
                      disabled={Boolean(renewingPromoId)}
                      value={resolvedProduct?.id || ''}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const found = activeVendorProducts.find((p) => p.id === nextId);
                        setPromoProductId(nextId);
                        if (found) setPromoTitle(found.title);
                        setPromoFlwVerified(null);
                        setPromoFlwUrl(null);
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white disabled:bg-slate-50"
                    >
                      {resolvedProduct && !activeVendorProducts.some((p) => p.id === resolvedProduct.id) && (
                        <option value={resolvedProduct.id}>
                          {resolvedProduct.title} ({formatNaira(resolvedProduct.priceKobo)})
                        </option>
                      )}
                      {activeVendorProducts.map((p) => (
                        <option key={`promo-p-${p.id}`} value={p.id}>
                          {p.title} ({formatNaira(p.priceKobo)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-600 mb-2">Choose promotion plan</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {PROMOTION_PLANS.map((plan) => {
                        const activePlan = selectedPlan.id === plan.id;
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            onClick={() => {
                              setPromoPlanId(plan.id);
                              setPromoFlwVerified(null);
                              setPromoFlwUrl(null);
                            }}
                            className={`text-left rounded-xl border p-3 transition-colors ${
                              activePlan
                                ? 'border-[#2457D6] bg-blue-50/70'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-xs font-bold text-[#172C35]">{plan.name}</span>
                              {plan.badge && (
                                <span className="text-[10px] font-bold uppercase text-[#2457D6]">
                                  {plan.badge}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-base font-extrabold text-[#172C35] tabular-nums">
                              {formatNaira(plan.budgetKobo)}
                            </p>
                            <p className="text-[11px] font-medium text-slate-600 tabular-nums">
                              {plan.durationDays} days live
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#172C35] inline-flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-[#2457D6]" />
                        Flutterwave Checkout · {selectedPlan.name} ({selectedPlan.durationDays} days)
                      </span>
                      <span className="font-extrabold text-[#2457D6] tabular-nums">
                        {formatNaira(selectedPlan.budgetKobo)}
                      </span>
                    </div>

                    {promoFlwVerified?.verified ? (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 space-y-1">
                        <p className="font-bold inline-flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                          Flutterwave payment confirmed ({formatNaira((promoFlwVerified.amountNgn || selectedPlan.budgetNgn) * 100)})
                        </p>
                        <p className="text-[11px] tabular-nums">Ref: {promoPayRef}</p>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={generatingPromoFlw}
                            onClick={() => void handleStartPromoFlw(resolvedProduct, renewingPromoId)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3] disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            {generatingPromoFlw
                              ? 'Starting checkout...'
                              : `Pay ${formatNaira(selectedPlan.budgetKobo)} on Flutterwave`}
                          </button>
                          {promoFlwUrl && (
                            <a
                              href={promoFlwUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[38px] px-3.5 rounded-xl bg-[#B8E34A] text-[#172C35] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              Open checkout <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                        {promoFlwNote && (
                          <p className="text-[11px] text-slate-600 leading-relaxed">{promoFlwNote}</p>
                        )}
                        <div className="flex gap-2 items-center">
                          <input
                            value={promoPayRef}
                            onChange={(e) => {
                              setPromoPayRef(e.target.value);
                              setPromoFlwTxRef(e.target.value);
                            }}
                            placeholder="Flutterwave reference (tx_ref)"
                            className="flex-1 min-w-0 min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={verifyingPromoFlw}
                            onClick={() => void handleVerifyPromoFlw(resolvedProduct?.id)}
                            className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#172C35] hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            {verifyingPromoFlw ? 'Checking...' : "I've paid · Verify"}
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submittingPromo || verifyingPromoFlw}
                    className="w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] disabled:opacity-60"
                  >
                    {submittingPromo
                      ? 'Submitting...'
                      : renewingPromoId
                        ? `Renew ${selectedPlan.name} (${formatNaira(selectedPlan.budgetKobo)})`
                        : `Submit ${selectedPlan.name} (${formatNaira(selectedPlan.budgetKobo)})`}
                  </button>
                </>
              )}
            </form>

            <div className="lg:col-span-7 space-y-4">
              {/* Real Campaign Performance Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Ad views</p>
                  <p className="mt-1 text-lg font-extrabold text-[#172C35] tabular-nums">
                    {totalImpressions.toLocaleString('en-NG')}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Product opens</p>
                  <p className="mt-1 text-lg font-extrabold text-[#172C35] tabular-nums">
                    {totalProductViews.toLocaleString('en-NG')}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Sales made</p>
                  <p className="mt-1 text-lg font-extrabold text-[#2457D6] tabular-nums">
                    {totalAdSales.toLocaleString('en-NG')}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <p className="text-[11px] font-medium text-slate-500">Sales revenue</p>
                  <p className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
                    {formatNaira(totalAdRevenueKobo)}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {myPromotions.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">
                    No promotion campaigns yet. Pick a plan starting from ₦500 (3 days) to boost a product to the top of Featured Products.
                  </p>
                ) : (
                  myPromotions.map((promo) => {
                    const effectiveStatus = getEffectivePromotionStatus(promo);
                    const daysLeft = getPromotionDaysRemaining(promo.expiresAt);
                    const plan = getPromotionPlanById(promo.planId);
                    const linkedProduct = promo.productId
                      ? myProducts.find((prod) => prod.id === promo.productId)
                      : undefined;
                    const canRenew = effectiveStatus === 'ended' || effectiveStatus === 'rejected';
                    const canDelete = effectiveStatus === 'ended' || effectiveStatus === 'rejected';
                    const unitPriceKobo = linkedProduct?.priceKobo ?? 0;

                    return (
                      <div key={promo.id} className="p-4 sm:p-5 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#172C35] truncate">{promo.listingTitle}</p>
                            <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                              {plan ? `${plan.name} · ` : ''}
                              {formatNaira(promo.budgetKobo)} · {promo.durationDays} days
                              {promo.renewalCount ? ` · Renewed ×${promo.renewalCount}` : ''}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              Flutterwave / Card
                              {promo.paymentReference ? ` · Ref: ${promo.paymentReference}` : ''}
                              {promo.expiresAt && effectiveStatus === 'active'
                                ? ` · Live until ${formatDateUTC(promo.expiresAt)} (${daysLeft}d left)`
                                : promo.expiresAt && effectiveStatus === 'ended'
                                  ? ` · Ended ${formatDateUTC(promo.endedAt || promo.expiresAt)}`
                                  : ''}
                            </p>
                          </div>

                          <span
                            className={`self-start px-2.5 py-1 rounded-md text-[11px] font-bold capitalize whitespace-nowrap shrink-0 ${
                              effectiveStatus === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : effectiveStatus === 'pending'
                                  ? 'bg-amber-100 text-amber-800'
                                  : effectiveStatus === 'rejected'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {effectiveStatus === 'active'
                              ? 'Live'
                              : effectiveStatus === 'pending'
                                ? 'Pending review'
                                : effectiveStatus}
                          </span>
                        </div>

                        {promo.rejectionReason && (
                          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                            Note: {promo.rejectionReason}
                          </p>
                        )}

                        <div className="grid grid-cols-4 gap-2 rounded-xl bg-[#F5F7FA] p-2.5 text-center">
                          <div>
                            <p className="text-[10px] font-medium text-slate-500">Ad views</p>
                            <p className="text-xs sm:text-sm font-bold text-[#172C35] tabular-nums">
                              {(promo.impressionsCount || 0).toLocaleString('en-NG')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-medium text-slate-500">Product opens</p>
                            <p className="text-xs sm:text-sm font-bold text-[#172C35] tabular-nums">
                              {(promo.productViewsCount || 0).toLocaleString('en-NG')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-medium text-slate-500">Sales</p>
                            <p className="text-xs sm:text-sm font-bold text-[#2457D6] tabular-nums">
                              {(promo.salesCount || 0).toLocaleString('en-NG')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] font-medium text-slate-500">Revenue</p>
                            <p className="text-xs sm:text-sm font-bold text-emerald-700 tabular-nums">
                              {formatNaira(promo.salesRevenueKobo || 0)}
                            </p>
                          </div>
                        </div>

                        {(effectiveStatus === 'active' || canRenew || canDelete) && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {(effectiveStatus === 'active' || effectiveStatus === 'ended') && linkedProduct && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLoggingSalePromoId(loggingSalePromoId === promo.id ? null : promo.id);
                                    setLogSaleQty('1');
                                  }}
                                  className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-[#172C35] hover:bg-slate-50 whitespace-nowrap shrink-0"
                                >
                                  + Log WhatsApp / direct sale
                                </button>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {canRenew && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenewingPromoId(promo.id);
                                    if (promo.productId) setPromoProductId(promo.productId);
                                    setPromoTitle(promo.listingTitle);
                                    if (promo.planId && getPromotionPlanById(promo.planId)) {
                                      setPromoPlanId(promo.planId);
                                    }
                                    setPromoPayRef('');
                                    setPromoFlwVerified(null);
                                    setPromoFlwUrl(null);
                                    setPromoError(null);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="min-h-[34px] px-3 rounded-lg bg-[#2457D6] text-white text-xs font-semibold hover:bg-[#1B46B3] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" /> Renew / Reactivate
                                </button>
                              )}

                              {canDelete && (
                                confirmDeletePromoId === promo.id ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={deletingPromoId === promo.id}
                                      onClick={async () => {
                                        setDeletingPromoId(promo.id);
                                        try {
                                          await deletePromotion(promo.id);
                                          if (renewingPromoId === promo.id) setRenewingPromoId(null);
                                        } finally {
                                          setDeletingPromoId(null);
                                          setConfirmDeletePromoId(null);
                                        }
                                      }}
                                      className="min-h-[34px] px-3 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 whitespace-nowrap shrink-0"
                                    >
                                      {deletingPromoId === promo.id ? 'Deleting...' : 'Confirm delete'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePromoId(null)}
                                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeletePromoId(promo.id)}
                                    className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" /> Delete
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        )}

                        {loggingSalePromoId === promo.id && linkedProduct && (
                          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-medium text-slate-700">Units sold via WhatsApp/Chat:</span>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={logSaleQty}
                              onChange={(e) => setLogSaleQty(e.target.value)}
                              className="w-16 min-h-[34px] px-2 rounded-lg border border-slate-200 bg-white text-xs tabular-nums"
                            />
                            <span className="text-slate-500 tabular-nums">
                              = {formatNaira(Math.max(1, Math.min(50, Number(logSaleQty) || 1)) * unitPriceKobo)}
                            </span>
                            <button
                              type="button"
                              disabled={savingDirectSale}
                              onClick={async () => {
                                const qty = Math.max(1, Math.min(50, Math.round(Number(logSaleQty) || 1)));
                                setSavingDirectSale(true);
                                try {
                                  const ok = await logPromotionDirectSale(promo.id, qty, qty * unitPriceKobo);
                                  if (ok) setLoggingSalePromoId(null);
                                } finally {
                                  setSavingDirectSale(false);
                                }
                              }}
                              className="min-h-[34px] px-3 rounded-lg bg-[#172C35] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                              {savingDirectSale ? 'Saving...' : 'Save sale'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {tab === 'bluetick' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {myStore.verified ? (
            <div className="lg:col-span-7 bg-white border border-[#1D9BF0]/30 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <VerifiedBlueTick showLabel size="md" />
                {myStore.verifiedPaidAt && (
                  <span className="text-xs text-slate-500">
                    Activated {formatDateUTC(myStore.verifiedPaidAt)}
                  </span>
                )}
              </div>
              <h2 className="text-xl font-extrabold text-[#172C35]">
                {myStore.name} is a Blue Tick Verified Seller
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Your store now displays the official Blue Tick across Featured Stores, product and service cards, and all listing detail pages so buyers know your business is verified on YardPlug.
              </p>
            </div>
          ) : pendingBlueTickReq ? (
            <div className="lg:col-span-7 bg-white border border-amber-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-amber-800">
                <Clock className="w-5 h-5" />
                <span className="text-xs font-bold uppercase tracking-wider">Payment pending confirmation</span>
              </div>
              <h2 className="text-xl font-extrabold text-[#172C35]">
                {formatNaira(pendingBlueTickReq.amountKobo)} Blue Tick payment submitted
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                An admin will verify your payment reference and activate your Blue Tick Verified Seller badge automatically.
              </p>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1.5">
                <p>
                  <span className="text-slate-500">Method:</span>{' '}
                  <span className="font-semibold text-[#172C35]">
                    Flutterwave / Card
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">Reference:</span>{' '}
                  <span className="font-mono font-semibold text-[#172C35]">{pendingBlueTickReq.paymentReference}</span>
                </p>
                {pendingBlueTickReq.payerName && (
                  <p>
                    <span className="text-slate-500">Payer name:</span>{' '}
                    <span className="font-semibold text-[#172C35]">{pendingBlueTickReq.payerName}</span>
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Submitted:</span>{' '}
                  <span className="font-semibold text-[#172C35]">{formatDateUTC(pendingBlueTickReq.createdAt)}</span>
                </p>
              </div>
              {pendingBlueTickReq.proofImageUrl && (
                <div>
                  <p className="text-xs font-medium text-slate-600 mb-1.5">Uploaded receipt</p>
                  <img
                    src={pendingBlueTickReq.proofImageUrl}
                    alt="Payment receipt"
                    className="h-36 w-auto rounded-xl border border-slate-200 object-cover"
                  />
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={handleSubmitBlueTick}
              className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <BadgeCheck className="w-5 h-5 text-[#1D9BF0]" />
                    <h2 className="text-lg font-extrabold text-[#172C35]">
                      Blue Tick Verified Seller
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                    Stand out to campus &amp; local buyers with the official Blue Tick beside your store name on listings and search results.
                  </p>
                </div>
                <div className="rounded-xl bg-[#1D9BF0]/10 border border-[#1D9BF0]/30 px-3.5 py-2 text-right shrink-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#0B66C3]">One-time fee</p>
                  <p className="text-lg font-extrabold text-[#172C35] tabular-nums">
                    {formatNaira(BLUE_TICK_FEE_KOBO)}
                  </p>
                </div>
              </div>

              {latestRejectedBlueTick && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 space-y-0.5">
                  <p className="font-bold">Previous payment not confirmed</p>
                  <p>{latestRejectedBlueTick.rejectionReason || 'Please submit a valid payment reference or receipt.'}</p>
                </div>
              )}

              {blueTickError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
                  {blueTickError}
                </div>
              )}

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-600 space-y-3">
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="space-y-0.5">
                    <p className="font-bold text-[#172C35]">Pay {formatNaira(BLUE_TICK_FEE_KOBO)} securely via Flutterwave</p>
                    <p className="text-slate-600">
                      Supports Nigerian debit cards, USSD, and OPay via Flutterwave Standard checkout.
                    </p>
                  </div>
                    {flwConfigured === true && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                        <CheckCircle2 className="w-3 h-3" />
                        Live
                      </span>
                    )}
                    {flwConfigured === false && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        <Clock className="w-3 h-3" />
                        Setup required
                      </span>
                    )}
                  </div>

                  {flwVerifiedResult?.verified ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900 space-y-1">
                      <p className="font-bold inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Payment confirmed by Flutterwave
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        {formatNaira((flwVerifiedResult.amountNgn || 1000) * 100)} received · Ref:{' '}
                        <span className="font-mono font-semibold">{flwVerifiedResult.reference}</span>
                        {flwVerifiedResult.transactionId ? ` · Tx ID: ${flwVerifiedResult.transactionId}` : ''}
                      </p>
                      <p className="text-[11px] text-emerald-800">
                        Complete your identity details below and submit your application for manual admin review.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleStartFlutterwaveCheckout()}
                          disabled={generatingFlwRef || verifyingFlw}
                          className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3] disabled:opacity-60 inline-flex items-center gap-1.5"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          {generatingFlwRef
                            ? 'Connecting to Flutterwave…'
                            : flwPaymentUrl
                            ? `Restart ${formatNaira(BLUE_TICK_FEE_KOBO)} checkout`
                            : `Pay ${formatNaira(BLUE_TICK_FEE_KOBO)} with Flutterwave`}
                        </button>

                        {flwPaymentUrl && (
                          <a
                            href={flwPaymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] px-4 rounded-xl bg-[#F5A623] text-[#172C35] text-xs font-bold hover:bg-[#E09515] inline-flex items-center gap-1.5"
                          >
                            Open Flutterwave Checkout
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}

                        {(flwTxRef || blueTickRef.trim().length >= 4) && flwConfigured !== false && (
                          <button
                            type="button"
                            onClick={() => void handleVerifyFlutterwave()}
                            disabled={verifyingFlw || generatingFlwRef}
                            className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 bg-white text-[#172C35] text-xs font-semibold hover:bg-slate-100 disabled:opacity-60 inline-flex items-center gap-1.5"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${verifyingFlw ? 'animate-spin' : ''}`} />
                            {verifyingFlw ? 'Verifying…' : "I've paid — Verify payment"}
                          </button>
                        )}
                      </div>

                      {flwStatusNote && (
                        <div
                          className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
                            flwConfigured === false
                              ? 'border-amber-200 bg-amber-50 text-amber-900'
                              : 'border-blue-200 bg-blue-50 text-blue-900'
                          }`}
                        >
                          {flwStatusNote}
                        </div>
                      )}
                    </>
                  )}
                </div>

              <div className="rounded-xl bg-blue-50/70 border border-blue-200/80 p-3 text-xs text-blue-950 space-y-1">
                <p className="font-bold">Important Review Policy</p>
                <p className="leading-relaxed text-blue-900">
                  Basic vendor registration and store approval are <strong>free</strong>. The optional <strong>{formatNaira(BLUE_TICK_FEE_KOBO)} YardPlug Verified</strong> fee covers manual identity and store review — payment does not guarantee automatic approval. CAC registration is <strong>optional</strong> for student entrepreneurs.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bt-fullname" className="block text-xs font-medium text-slate-600 mb-1">
                    Legal full name
                  </label>
                  <input
                    id="bt-fullname"
                    maxLength={100}
                    value={btFullName}
                    onChange={(e) => setBtFullName(e.target.value)}
                    placeholder="As shown on your ID"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="bt-idtype" className="block text-xs font-medium text-slate-600 mb-1">
                    ID document type
                  </label>
                  <select
                    id="bt-idtype"
                    value={btIdType}
                    onChange={(e) => setBtIdType(e.target.value as typeof btIdType)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="student_id">Student ID Card</option>
                    <option value="national_id">National ID (NIN Slip)</option>
                    <option value="voters_card">Voter's Card</option>
                    <option value="drivers_license">Driver's License</option>
                    <option value="passport">International Passport</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bt-idnum" className="block text-xs font-medium text-slate-600 mb-1">
                    ID number (kept private)
                  </label>
                  <input
                    id="bt-idnum"
                    maxLength={64}
                    value={btIdNumber}
                    onChange={(e) => setBtIdNumber(e.target.value)}
                    placeholder="ID / Matric reference"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="bt-cac" className="block text-xs font-medium text-slate-600 mb-1">
                    CAC number (optional)
                  </label>
                  <input
                    id="bt-cac"
                    maxLength={40}
                    value={btCacNumber}
                    onChange={(e) => setBtCacNumber(e.target.value)}
                    placeholder="Optional for student sellers"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <label className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5 text-[#2457D6]" />
                  {btIdDocUrl ? 'Replace ID image' : 'Upload ID image'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        setBtIdDocUrl(await compressListingImage(file));
                      } catch (err) {
                        setBlueTickError(err instanceof Error ? err.message : 'Could not load ID image.');
                      }
                    }}
                  />
                </label>
                <label className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5 text-[#2457D6]" />
                  {btBizProofUrl ? 'Replace store proof' : 'Upload business/store proof (optional)'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        setBtBizProofUrl(await compressListingImage(file));
                      } catch (err) {
                        setBlueTickError(err instanceof Error ? err.message : 'Could not load proof image.');
                      }
                    }}
                  />
                </label>
              </div>
              {(btIdDocUrl || btBizProofUrl) && (
                <div className="flex flex-wrap gap-3">
                  {btIdDocUrl && (
                    <img src={btIdDocUrl} alt="ID preview" className="h-20 w-auto rounded-lg border border-slate-200 object-cover" />
                  )}
                  {btBizProofUrl && (
                    <img src={btBizProofUrl} alt="Business proof preview" className="h-20 w-auto rounded-lg border border-slate-200 object-cover" />
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bt-payer" className="block text-xs font-medium text-slate-600 mb-1">
                    Payer / account name (optional)
                  </label>
                  <input
                    id="bt-payer"
                    maxLength={100}
                    value={blueTickPayer}
                    onChange={(e) => setBlueTickPayer(e.target.value)}
                    placeholder="e.g., Seyi Adeyemi"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="bt-ref" className="block text-xs font-medium text-slate-600 mb-1">
                    Flutterwave payment reference
                  </label>
                  <input
                    id="bt-ref"
                    required
                    minLength={4}
                    maxLength={120}
                    value={blueTickRef}
                    onChange={(e) => setBlueTickRef(e.target.value)}
                    placeholder="Auto-filled after starting Flutterwave (YP-BT-...)"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                  <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                    Your unique Flutterwave tracking code (tx_ref), filled automatically when you start checkout.
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingBlueTick}
                className="w-full min-h-[46px] rounded-xl bg-[#1D9BF0] text-white text-sm font-bold hover:bg-[#1786D3] disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                <BadgeCheck className="w-4 h-4" />
                {submittingBlueTick
                  ? 'Submitting payment…'
                  : `Submit ${formatNaira(BLUE_TICK_FEE_KOBO)} verification payment`}
              </button>
            </form>
          )}

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#172C35]">What Verified Sellers get</h3>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#172C35] truncate">{myStore.name}</span>
              <VerifiedBlueTick showLabel size="sm" />
            </div>
            <ul className="space-y-2.5 text-xs text-slate-600">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1D9BF0] shrink-0 mt-0.5" />
                <span>Blue Tick icon beside your store name on every product &amp; service card.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1D9BF0] shrink-0 mt-0.5" />
                <span>Verified Seller badge shown on your Featured Store card and listing details pages.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1D9BF0] shrink-0 mt-0.5" />
                <span>Server-locked verification: only confirmed {formatNaira(BLUE_TICK_FEE_KOBO)} payments activate the badge.</span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setStoreSettingsError(null);
              const cleanName = storeName.trim();
              if (cleanName.length < 2) {
                setStoreSettingsError('Store name must be at least 2 characters.');
                return;
              }
              const cleanLogo = storeLogoUrl.trim();
              const cleanBanner = storeBannerUrl.trim();
              const imagePattern = /^(https?:\/\/.+|data:image\/(jpeg|png|webp);base64,.+)$/;
              if (cleanLogo && !imagePattern.test(cleanLogo)) {
                setStoreSettingsError('Store picture must be an uploaded JPG/PNG/WebP photo or a valid http(s) URL.');
                return;
              }
              if (cleanBanner && !imagePattern.test(cleanBanner)) {
                setStoreSettingsError('Cover banner must be an uploaded JPG/PNG/WebP photo or a valid http(s) URL.');
                return;
              }
              if (storeEnableWhatsApp && !isValidWhatsAppNumber(storeWhatsappPhone.trim())) {
                setStoreSettingsError(
                  'Enter a valid WhatsApp number (e.g., 0803 123 4567 or +2348031234567) before enabling WhatsApp contact.'
                );
                return;
              }
              setSavingStoreSettings(true);
              try {
                const ok = await updateStoreSettings({
                  name: cleanName,
                  category: storeCategory,
                  tagline: storeTagline.trim(),
                  description: storeDesc.trim(),
                  location: storeLoc,
                  address: storeAddress.trim(),
                  businessHours: storeHours.trim(),
                  contactPhone: storePhone.trim(),
                  whatsappPhone: storeWhatsappPhone.trim(),
                  enableWhatsAppContact: storeEnableWhatsApp,
                  contactEmail: storeEmail.trim(),
                  socialHandle: storeSocial.trim(),
                  logoUrl: cleanLogo,
                  bannerUrl: cleanBanner,
                });
                if (!ok) {
                  setStoreSettingsError('Could not save store settings. Check your inputs and try again.');
                }
              } finally {
                setSavingStoreSettings(false);
              }
            }}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#172C35]">Store profile &amp; settings</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customize your store picture, cover photo, bio, opening hours, and contact info shown to buyers.
                </p>
              </div>
              <Link
                to={`/stores/${myStore.id}`}
                className="text-xs font-semibold text-[#2457D6] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                Preview store
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            {storeSettingsError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{storeSettingsError}</span>
              </div>
            )}

            {/* Store Picture / Logo */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#172C35]">Store picture / logo</p>
                  <p className="text-[11px] text-slate-500">Shown on your store profile, Featured Stores, and listings.</p>
                </div>
                {storeLogoUrl && (
                  <button
                    type="button"
                    onClick={() => setStoreLogoUrl('')}
                    className="text-xs font-semibold text-rose-700 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-20 h-20 rounded-2xl bg-[#172C35] text-white font-extrabold text-xl flex items-center justify-center shrink-0 overflow-hidden border border-slate-200">
                  {storeLogoUrl ? (
                    <img src={storeLogoUrl} alt="Store preview" className="w-full h-full object-cover" />
                  ) : (
                    (storeName || myStore.name).slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <label className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-[#2457D6]" />
                    {storeLogoUrl ? 'Change store picture' : 'Upload store picture'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setStoreSettingsError(null);
                        try {
                          const dataUrl = await compressListingImage(file);
                          setStoreLogoUrl(dataUrl);
                        } catch (err) {
                          setStoreSettingsError(err instanceof Error ? err.message : 'Could not load store picture.');
                        }
                      }}
                    />
                  </label>
                  <input
                    type="url"
                    value={storeLogoUrl.startsWith('data:') ? '' : storeLogoUrl}
                    onChange={(e) => setStoreLogoUrl(e.target.value)}
                    placeholder="Or paste an image URL (https://...)"
                    className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Cover Banner */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#172C35]">Store cover banner (optional)</p>
                  <p className="text-[11px] text-slate-500">Wide header photo shown at the top of your public store page.</p>
                </div>
                {storeBannerUrl && (
                  <button
                    type="button"
                    onClick={() => setStoreBannerUrl('')}
                    className="text-xs font-semibold text-rose-700 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
              {storeBannerUrl && (
                <div className="h-28 w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img src={storeBannerUrl} alt="Banner preview" className="w-full h-full object-cover" />
                </div>
              )}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                  <ImageIcon className="w-3.5 h-3.5 text-[#2457D6]" />
                  {storeBannerUrl ? 'Replace banner photo' : 'Upload banner photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setStoreSettingsError(null);
                      try {
                        const dataUrl = await compressListingImage(file);
                        setStoreBannerUrl(dataUrl);
                      } catch (err) {
                        setStoreSettingsError(err instanceof Error ? err.message : 'Could not load cover banner.');
                      }
                    }}
                  />
                </label>
                <input
                  type="url"
                  value={storeBannerUrl.startsWith('data:') ? '' : storeBannerUrl}
                  onChange={(e) => setStoreBannerUrl(e.target.value)}
                  placeholder="Or paste cover image URL (https://...)"
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-name">
                  Store name
                </label>
                <input
                  id="st-name"
                  required
                  minLength={2}
                  maxLength={100}
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-cat">
                  Primary category
                </label>
                <select
                  id="st-cat"
                  value={storeCategory}
                  onChange={(e) => setStoreCategory(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                  {!categories.some((c) => c.name === storeCategory) && storeCategory && (
                    <option value={storeCategory}>{storeCategory}</option>
                  )}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-tagline">
                Short tagline / headline
              </label>
              <input
                id="st-tagline"
                maxLength={120}
                value={storeTagline}
                onChange={(e) => setStoreTagline(e.target.value)}
                placeholder="e.g., Fresh campus meals & same-day hostel delivery"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-desc">
                About your store
              </label>
              <textarea
                id="st-desc"
                rows={3}
                maxLength={600}
                value={storeDesc}
                onChange={(e) => setStoreDesc(e.target.value)}
                placeholder="Tell buyers what you sell, your specialties, and pickup or delivery details."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-loc">
                Operating location
              </label>
              <select
                id="st-loc"
                value={storeLoc}
                onChange={(e) => setStoreLoc(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {NIGERIA_LOCATIONS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>

            <BusinessHoursPicker value={storeHours} onChange={setStoreHours} />

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-address">
                Shop / pickup address
              </label>
              <input
                id="st-address"
                maxLength={240}
                value={storeAddress}
                onChange={(e) => setStoreAddress(e.target.value)}
                placeholder="e.g., Shop 4, Beside FUOYE Gate, Oye-Ekiti"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-phone">
                  Store phone (private unless WhatsApp enabled)
                </label>
                <input
                  id="st-phone"
                  maxLength={32}
                  value={storePhone}
                  onChange={(e) => setStorePhone(e.target.value)}
                  placeholder="e.g., 0803 123 4567"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-email">
                  Public business email
                </label>
                <input
                  id="st-email"
                  type="email"
                  maxLength={160}
                  value={storeEmail}
                  onChange={(e) => setStoreEmail(e.target.value)}
                  placeholder="e.g., orders@mystore.ng"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-[#172C35]">WhatsApp Direct Contact</p>
                  <p className="text-[11px] text-slate-600">
                    When disabled, your phone number stays hidden from public store and listing pages.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#172C35] cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={storeEnableWhatsApp}
                    onChange={(e) => setStoreEnableWhatsApp(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  Enable
                </label>
              </div>
              {storeEnableWhatsApp && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-slate-700" htmlFor="st-wa">
                      Your WhatsApp number (buyers use this to contact you)
                    </label>
                    {storePhone.trim() && storePhone.trim() !== storeWhatsappPhone.trim() && (
                      <button
                        type="button"
                        onClick={() => setStoreWhatsappPhone(storePhone.trim())}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline shrink-0"
                      >
                        Use store phone
                      </button>
                    )}
                  </div>
                  <input
                    id="st-wa"
                    type="tel"
                    maxLength={32}
                    required
                    value={storeWhatsappPhone}
                    onChange={(e) => setStoreWhatsappPhone(e.target.value)}
                    placeholder="e.g., 0803 123 4567 or +2348031234567"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-emerald-200 bg-white text-sm"
                  />
                  <p className="text-[11px] text-slate-600">
                    When enabled, a <strong>Buy on WhatsApp</strong> button appears on your products, services, cart, and store page using this number.
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="st-social">
                Instagram / Social handle or website
              </label>
              <input
                id="st-social"
                maxLength={120}
                value={storeSocial}
                onChange={(e) => setStoreSocial(e.target.value)}
                placeholder="e.g., @yourstore_ng or https://instagram.com/..."
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={savingStoreSettings}
              className="min-h-[44px] px-6 rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] disabled:opacity-60 inline-flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              {savingStoreSettings ? 'Saving settings…' : 'Save store settings'}
            </button>
          </form>

          {/* Live Buyer Preview */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 text-xs font-bold uppercase tracking-wide text-slate-500">
              Buyer Storefront Preview
            </div>
            {storeBannerUrl ? (
              <div className="h-28 w-full bg-slate-100 overflow-hidden">
                <img src={storeBannerUrl} alt="Store banner preview" className="w-full h-full object-cover" />
              </div>
            ) : (
              <div className="h-16 w-full bg-gradient-to-r from-[#172C35] to-[#2457D6]" />
            )}
            <div className="p-5 space-y-3">
              <div className="flex items-start gap-3.5 -mt-10">
                <div className="w-16 h-16 rounded-2xl bg-[#172C35] text-white font-extrabold text-lg flex items-center justify-center shrink-0 overflow-hidden border-4 border-white shadow-sm">
                  {storeLogoUrl ? (
                    <img src={storeLogoUrl} alt={storeName || myStore.name} className="w-full h-full object-cover" />
                  ) : (
                    (storeName || myStore.name).slice(0, 2).toUpperCase()
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-extrabold text-[#172C35]">{storeName || myStore.name}</h3>
                  {myStore.verified && <VerifiedBlueTick showLabel size="md" />}
                </div>
                {storeTagline.trim() && (
                  <p className="text-xs font-semibold text-[#2457D6]">{storeTagline.trim()}</p>
                )}
                <p className="text-xs text-slate-500">
                  {storeCategory} · {storeLoc}
                </p>
              </div>
              {storeDesc.trim() && (
                <p className="text-xs text-slate-600 leading-relaxed">{storeDesc.trim()}</p>
              )}
              <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                {storeAddress.trim() && (
                  <p className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#2457D6] shrink-0" />
                    <span>{storeAddress.trim()}</span>
                  </p>
                )}
                {storeHours.trim() && (
                  <p className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#2457D6] shrink-0" />
                    <span>{storeHours.trim()}</span>
                  </p>
                )}
                {storePhone.trim() && (
                  <p className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-[#2457D6] shrink-0" />
                    <span>{storePhone.trim()}</span>
                  </p>
                )}
                {storeEmail.trim() && (
                  <p className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-[#2457D6] shrink-0" />
                    <span>{storeEmail.trim()}</span>
                  </p>
                )}
                {storeSocial.trim() && (
                  <p className="flex items-center gap-2">
                    <Globe className="w-3.5 h-3.5 text-[#2457D6] shrink-0" />
                    <span>{storeSocial.trim()}</span>
                  </p>
                )}
              </div>
              {storeEnableWhatsApp && isValidWhatsAppNumber(storeWhatsappPhone.trim()) && (
                <div className="pt-2">
                  <div className="w-full min-h-[40px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5">
                    <MessageSquare className="w-3.5 h-3.5" />
                    Buy on WhatsApp ({storeWhatsappPhone.trim()})
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
