import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Ban,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  Headphones,
  History,
  Image as ImageIcon,
  Lock,
  Megaphone,
  RotateCcw,
  Search,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useMarketplace } from '../../app/MarketplaceContext';
import { AuthCheckingState } from '../../components/AuthCheckingState';
import { SupportChatPanel } from '../../components/SupportChatPanel';
import { VerificationBadge, VerifiedBlueTick } from '../../components/VerificationBadge';
import { DEFAULT_LISTING_PACKAGES } from '../../constants/listingPackages';
import {
  getEffectivePromotionStatus,
  getPromotionDaysRemaining,
  getPromotionPlanById,
} from '../../constants/promotionPlans';
import { db } from '../../lib/firebase';
import { verifyFlutterwavePayment, type FlutterwaveVerifyResult } from '../../services/payments';
import { formatFileSize, getProtectedEvidenceUrl } from '../../services/vendorEvidence';
import {
  Booking,
  CampaignAudience,
  Order,
  Product,
  Report,
  Service,
  Store,
  VendorApplication,
  VendorApplicationStatus,
  VendorInternalNote,
} from '../../types/marketplace';
import { BLUE_TICK_FEE_KOBO, NIGERIA_LOCATIONS, formatDateUTC, formatNaira, nairaToKobo } from '../../utils/format';
import { formatRelativeTime } from '../../utils/time';

type AdminTab =
  | 'analytics'
  | 'vendors'
  | 'support'
  | 'bluetick'
  | 'promotions'
  | 'packages'
  | 'waitlist'
  | 'campaigns'
  | 'listings'
  | 'reports'
  | 'logs';
const VALID_ADMIN_TABS: AdminTab[] = [
  'analytics',
  'vendors',
  'support',
  'bluetick',
  'promotions',
  'packages',
  'waitlist',
  'campaigns',
  'listings',
  'reports',
  'logs',
];
type DateFilter = 'all' | 'today' | '7d' | '30d';

export const AdminPage: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    isDemoMode,
    isAdmin,
    vendorApplications,
    auditLogs,
    promotions,
    verificationRequests,
    reviewBlueTickPayment,
    campaigns,
    deliveryLogs,
    notificationJobs,
    startReviewVendorApplication,
    requestMoreInfoVendorApplication,
    approveVendorApplication,
    rejectVendorApplication,
    suspendVendor,
    restoreVendor,
    addVendorInternalNote,
    moderateListing,
    toggleListingSponsored,
    listingPackages,
    listingPackagePurchases,
    saveListingPackage,
    deleteListingPackage,
    checkoutWaitlist,
    resolveReport,
    updatePromotionStatus,
    deletePromotion,
    createNotificationCampaign,
    cancelNotificationCampaign,
    previewNotificationCampaign,
    supportThreads,
    supportThreadsLoading,
    adminSupportUnreadCount,
    pushToast,
  } = useMarketplace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab') as AdminTab | null;
  const [tab, setTab] = useState<AdminTab>(
    initialTabParam && VALID_ADMIN_TABS.includes(initialTabParam) ? initialTabParam : 'analytics'
  );
  const [supportSearch, setSupportSearch] = useState('');
  const [supportFilter, setSupportFilter] = useState<'all' | 'open' | 'unread' | 'resolved'>('all');
  const [selectedSupportId, setSelectedSupportId] = useState<string | null>(null);
  const [mobileShowSupportThread, setMobileShowSupportThread] = useState(false);

  useEffect(() => {
    const param = searchParams.get('tab') as AdminTab | null;
    if (param && VALID_ADMIN_TABS.includes(param) && param !== tab) {
      setTab(param);
    }
  }, [searchParams, tab]);

  const selectTab = (next: AdminTab) => {
    setTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'analytics') {
      nextParams.delete('tab');
    } else {
      nextParams.set('tab', next);
    }
    setSearchParams(nextParams, { replace: true });
  };
  const [campTitle, setCampTitle] = useState('');
  const [campMessage, setCampMessage] = useState('');
  const [campAudience, setCampAudience] = useState<CampaignAudience>('all_users');
  const [campTarget, setCampTarget] = useState('');
  const [campActionUrl, setCampActionUrl] = useState('/explore');
  const [campScheduledAt, setCampScheduledAt] = useState('');
  const [rejectNote, setRejectNote] = useState('');
  const [blueTickDeclineNote, setBlueTickDeclineNote] = useState('');
  const [blueTickAdminNote, setBlueTickAdminNote] = useState('');
  const [flwChecks, setFlwChecks] = useState<Record<string, FlutterwaveVerifyResult>>({});
  const [checkingFlwId, setCheckingFlwId] = useState<string | null>(null);
  const [confirmDeletePromoId, setConfirmDeletePromoId] = useState<string | null>(null);
  const [pkgName, setPkgName] = useState('');
  const [pkgDesc, setPkgDesc] = useState('');
  const [pkgPriceNaira, setPkgPriceNaira] = useState('2500');
  const [pkgLimit, setPkgLimit] = useState('25');
  const [pkgDays, setPkgDays] = useState('30');
  const [pkgSort, setPkgSort] = useState('1');
  const [pkgAvailable, setPkgAvailable] = useState(true);
  const [editingPkgId, setEditingPkgId] = useState<string | null>(null);

  // Vendor applications filters & inspection modal
  const [appSearch, setAppSearch] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState<'all' | VendorApplicationStatus>('all');
  const [appCategoryFilter, setAppCategoryFilter] = useState<string>('all');
  const [appDateFilter, setAppDateFilter] = useState<DateFilter>('all');
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [internalNoteText, setInternalNoteText] = useState('');
  const [internalNotes, setInternalNotes] = useState<VendorInternalNote[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [evidenceUrls, setEvidenceUrls] = useState<Record<string, string>>({});
  const [loadingEvidencePath, setLoadingEvidencePath] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Live Firestore-only records (never mixed with starter/seed catalog items)
  const [realStores, setRealStores] = useState<Store[]>([]);
  const [realProducts, setRealProducts] = useState<Product[]>([]);
  const [realServices, setRealServices] = useState<Service[]>([]);
  const [realOrders, setRealOrders] = useState<Order[]>([]);
  const [realBookings, setRealBookings] = useState<Booking[]>([]);
  const [realReports, setRealReports] = useState<Report[]>([]);
  const [statsLoaded, setStatsLoaded] = useState(false);

  useEffect(() => {
    if (!isAdmin || !firebaseUser || isDemoMode) {
      setRealStores([]);
      setRealProducts([]);
      setRealServices([]);
      setRealOrders([]);
      setRealBookings([]);
      setRealReports([]);
      setStatsLoaded(false);
      return;
    }

    let resolved = 0;
    const markLoaded = () => {
      resolved += 1;
      if (resolved >= 6) setStatsLoaded(true);
    };

    const unsubs = [
      onSnapshot(
        query(collection(db, 'stores'), limit(200)),
        (snap) => {
          setRealStores(snap.docs.map((d) => ({ ...(d.data() as Store), id: d.id })));
          markLoaded();
        },
        (err) => {
          console.warn('Admin stores listener error:', err);
          markLoaded();
        }
      ),
      onSnapshot(
        query(collection(db, 'products'), limit(200)),
        (snap) => {
          setRealProducts(snap.docs.map((d) => ({ ...(d.data() as Product), id: d.id })));
          markLoaded();
        },
        (err) => {
          console.warn('Admin products listener error:', err);
          markLoaded();
        }
      ),
      onSnapshot(
        query(collection(db, 'services'), limit(200)),
        (snap) => {
          setRealServices(snap.docs.map((d) => ({ ...(d.data() as Service), id: d.id })));
          markLoaded();
        },
        (err) => {
          console.warn('Admin services listener error:', err);
          markLoaded();
        }
      ),
      onSnapshot(
        query(collection(db, 'orders'), limit(200)),
        (snap) => {
          setRealOrders(snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id })));
          markLoaded();
        },
        (err) => {
          console.warn('Admin orders listener error:', err);
          markLoaded();
        }
      ),
      onSnapshot(
        query(collection(db, 'bookings'), limit(200)),
        (snap) => {
          setRealBookings(snap.docs.map((d) => ({ ...(d.data() as Booking), id: d.id })));
          markLoaded();
        },
        (err) => {
          console.warn('Admin bookings listener error:', err);
          markLoaded();
        }
      ),
      onSnapshot(
        query(collection(db, 'reports'), limit(100)),
        (snap) => {
          setRealReports(snap.docs.map((d) => ({ ...(d.data() as Report), id: d.id })));
          markLoaded();
        },
        (err) => {
          console.warn('Admin reports listener error:', err);
          markLoaded();
        }
      ),
    ];

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [firebaseUser, isAdmin, isDemoMode]);

  // Live listener for strictly private internal admin notes on the currently inspected application
  useEffect(() => {
    if (!isAdmin || !selectedAppId || !firebaseUser || isDemoMode) {
      setInternalNotes([]);
      setLoadingNotes(false);
      return;
    }
    setLoadingNotes(true);
    const notesRef = collection(db, 'vendorApplications', selectedAppId, 'adminNotes');
    const unsub = onSnapshot(
      query(notesRef, orderBy('createdAt', 'desc'), limit(50)),
      (snap) => {
        setInternalNotes(
          snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            const rawTs = data.createdAt as { toDate?: () => Date } | string | undefined;
            const createdAt =
              rawTs && typeof rawTs === 'object' && typeof rawTs.toDate === 'function'
                ? rawTs.toDate().toISOString()
                : typeof rawTs === 'string'
                  ? rawTs
                  : new Date().toISOString();
            return {
              id: d.id,
              authorUid: String(data.authorUid || ''),
              authorEmail: data.authorEmail ? String(data.authorEmail) : undefined,
              text: String(data.text || ''),
              createdAt,
            };
          })
        );
        setLoadingNotes(false);
      },
      (err) => {
        console.warn('Admin internal notes listener error:', err);
        setLoadingNotes(false);
      }
    );
    return () => unsub();
  }, [firebaseUser, isAdmin, isDemoMode, selectedAppId]);

  const selectedApp: VendorApplication | null = useMemo(
    () => vendorApplications.find((a) => a.id === selectedAppId) ?? null,
    [selectedAppId, vendorApplications]
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    vendorApplications.forEach((a) => {
      if (a.category) set.add(a.category);
    });
    return Array.from(set).sort();
  }, [vendorApplications]);

  const filteredApplications = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    const nowMs = Date.now();
    return vendorApplications.filter((app) => {
      if (appStatusFilter !== 'all' && app.status !== appStatusFilter) return false;
      if (appCategoryFilter !== 'all' && app.category !== appCategoryFilter) return false;
      if (appDateFilter !== 'all') {
        const ts = Date.parse(app.submittedAt || app.createdAt);
        if (!Number.isNaN(ts)) {
          const ageMs = nowMs - ts;
          if (appDateFilter === 'today' && ageMs > 24 * 60 * 60 * 1000) return false;
          if (appDateFilter === '7d' && ageMs > 7 * 24 * 60 * 60 * 1000) return false;
          if (appDateFilter === '30d' && ageMs > 30 * 24 * 60 * 60 * 1000) return false;
        }
      }
      if (q) {
        const haystack = [
          app.businessName,
          app.fullName,
          app.contactEmail,
          app.contactPhone,
          app.location,
          app.category,
          app.cacNumber,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [appCategoryFilter, appDateFilter, appSearch, appStatusFilter, vendorApplications]);

  const appCounts = useMemo(() => {
    const counts = {
      pending: 0,
      under_review: 0,
      more_info_required: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
    };
    vendorApplications.forEach((a) => {
      if (a.status in counts) {
        counts[a.status as keyof typeof counts] += 1;
      }
    });
    return counts;
  }, [vendorApplications]);

  const selectedAppAuditHistory = useMemo(() => {
    if (!selectedApp) return [];
    const target = `vendorApplications/${selectedApp.id}`;
    return auditLogs.filter((l) => l.targetPath === target);
  }, [auditLogs, selectedApp]);

  const filteredSupportThreads = useMemo(() => {
    const q = supportSearch.trim().toLowerCase();
    return supportThreads.filter((t) => {
      if (supportFilter === 'open' && t.status !== 'open') return false;
      if (supportFilter === 'resolved' && t.status !== 'resolved') return false;
      if (supportFilter === 'unread' && (t.adminUnreadCount || 0) <= 0) return false;
      if (q) {
        const hay = [t.userName, t.userEmail, t.storeName, t.subject, t.lastMessageText]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [supportFilter, supportSearch, supportThreads]);

  useEffect(() => {
    if (!selectedSupportId && filteredSupportThreads.length > 0) {
      setSelectedSupportId(filteredSupportThreads[0].id);
    } else if (
      selectedSupportId &&
      !supportThreads.some((t) => t.id === selectedSupportId)
    ) {
      setSelectedSupportId(filteredSupportThreads[0]?.id ?? null);
    }
  }, [filteredSupportThreads, selectedSupportId, supportThreads]);

  const selectedSupportThread = useMemo(
    () => supportThreads.find((t) => t.id === selectedSupportId) ?? null,
    [selectedSupportId, supportThreads]
  );

  const handleOpenEvidence = async (path: string) => {
    if (evidenceUrls[path]) return;
    setLoadingEvidencePath(path);
    try {
      const url = await getProtectedEvidenceUrl(path);
      setEvidenceUrls((prev) => ({ ...prev, [path]: url }));
    } catch (err) {
      pushToast(
        'Could not load file',
        err instanceof Error
          ? err.message
          : 'Confirm Firebase Storage rules are deployed and you have admin access.',
        'error'
      );
    } finally {
      setLoadingEvidencePath(null);
    }
  };

  const runDecision = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
      setDecisionNote('');
    } finally {
      setBusyAction(null);
    }
  };

  if (!authReady) {
    return <AuthCheckingState label="Checking admin session…" />;
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 pt-12">
        <div className="bg-white border border-slate-200 rounded-3xl p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#F5F7FA] text-[#172C35] mx-auto flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#172C35]">Admin access required</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            This console is restricted to authorized administrators verified by Firestore security rules. Please sign in with an admin account to continue.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="w-full min-h-[46px] rounded-xl bg-[#172C35] text-white text-sm font-bold"
          >
            Go to sign in
          </button>
        </div>
      </div>
    );
  }

  const actionableCount = appCounts.pending + appCounts.under_review;
  const pendingBlueTickCount = verificationRequests.filter((r) => r.status === 'pending').length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-8 space-y-6 pb-12">
      <div>
        <p className="text-xs font-semibold text-[#2457D6]">Role-Based Admin Console</p>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#172C35]">YardPlug Oversight</h1>
      </div>

      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {(
          [
            ['analytics', 'Analytics'],
            ['vendors', `Applications (${actionableCount})`],
            [
              'support',
              adminSupportUnreadCount > 0
                ? `Support Chat (${adminSupportUnreadCount})`
                : 'Support Chat',
            ],
            ['bluetick', `Verified (${pendingBlueTickCount})`],
            ['promotions', `Promotions (${promotions.filter((p) => p.status === 'pending').length})`],
            ['packages', `Packages (${listingPackages.length})`],
            ['waitlist', `Waitlist (${checkoutWaitlist.length})`],
            ['campaigns', 'Campaigns'],
            ['listings', 'Listings'],
            ['reports', `Reports (${realReports.length})`],
            ['logs', 'Audit logs'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => selectTab(key)}
            className={`min-h-[40px] px-4 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 ${
              tab === key
                ? 'bg-[#172C35] text-white border-[#172C35]'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'analytics' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Approved stores</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {statsLoaded ? realStores.filter((s) => s.status === 'active').length : '—'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Pending vendor apps</p>
            <p className="mt-2 text-2xl font-extrabold text-[#2457D6] tabular-nums">
              {appCounts.pending}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Under review</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {appCounts.under_review}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Suspended vendors</p>
            <p className="mt-2 text-2xl font-extrabold text-rose-700 tabular-nums">
              {appCounts.suspended}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Active products</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {statsLoaded ? realProducts.filter((p) => p.status === 'active').length : '—'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Active services</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {statsLoaded ? realServices.filter((s) => s.status === 'active').length : '—'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Total orders</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {statsLoaded ? realOrders.length : '—'}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <p className="text-xs text-slate-500">Total bookings</p>
            <p className="mt-2 text-2xl font-extrabold text-[#172C35] tabular-nums">
              {statsLoaded ? realBookings.length : '—'}
            </p>
          </div>
        </div>
      )}

      {tab === 'vendors' && (
        <div className="space-y-4">
          {/* Status summary chips */}
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', `All (${vendorApplications.length})`],
                ['pending', `Pending (${appCounts.pending})`],
                ['under_review', `Under Review (${appCounts.under_review})`],
                ['more_info_required', `More Info (${appCounts.more_info_required})`],
                ['approved', `Approved (${appCounts.approved})`],
                ['rejected', `Rejected (${appCounts.rejected})`],
                ['suspended', `Suspended (${appCounts.suspended})`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setAppStatusFilter(value)}
                className={`min-h-[34px] px-3 rounded-full border text-xs font-semibold transition-colors ${
                  appStatusFilter === value
                    ? 'bg-[#2457D6] text-white border-[#2457D6]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Search & Filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={appSearch}
                onChange={(e) => setAppSearch(e.target.value)}
                placeholder="Search store, applicant, email, phone, location, CAC..."
                className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-3">
              <select
                value={appCategoryFilter}
                onChange={(e) => setAppCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="all">All categories</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <select
                value={appDateFilter}
                onChange={(e) => setAppDateFilter(e.target.value as DateFilter)}
                aria-label="Filter by date"
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="all">All dates</option>
                <option value="today">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </div>
          </div>

          {/* Application Rows */}
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {filteredApplications.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">
                No vendor applications match your filters.
              </p>
            ) : (
              filteredApplications.map((app) => (
                <div
                  key={app.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[#172C35]">{app.businessName || 'Untitled draft'}</p>
                      <VerificationBadge status={app.status} />
                      {app.vendorType && (
                        <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                          {app.vendorType === 'registered_business' ? 'Registered Business' : 'Individual'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-2">{app.description || 'No description yet.'}</p>
                    <p className="text-xs text-slate-500">
                      {app.fullName ? `${app.fullName} · ` : ''}
                      {app.category || 'Uncategorized'} · {app.location || '—'} ·{' '}
                      {app.contactPhone} (unverified) · {formatDateUTC(app.submittedAt || app.createdAt)}
                      {app.evidenceFiles?.length ? ` · ${app.evidenceFiles.length} file(s)` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAppId(app.id);
                        setDecisionNote('');
                        setInternalNoteText('');
                      }}
                      className="min-h-[38px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold hover:bg-[#102027] inline-flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'bluetick' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bt-decline-note" className="block text-xs font-medium text-slate-600 mb-1">
                Decline reason (shown to seller if not approved)
              </label>
              <input
                id="bt-decline-note"
                value={blueTickDeclineNote}
                onChange={(e) => setBlueTickDeclineNote(e.target.value)}
                placeholder="e.g., ID blurry or payment reference not found"
                className="w-full min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label htmlFor="bt-admin-note" className="block text-xs font-medium text-slate-600 mb-1">
                Internal admin note (optional, private audit record)
              </label>
              <input
                id="bt-admin-note"
                value={blueTickAdminNote}
                onChange={(e) => setBlueTickAdminNote(e.target.value)}
                placeholder="e.g., Verified Student ID & Flutterwave payment matched"
                className="w-full min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {verificationRequests.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">
                No {formatNaira(BLUE_TICK_FEE_KOBO)} Blue Tick verification payment requests yet.
              </p>
            ) : (
              [...verificationRequests]
                .sort((a, b) => {
                  if (a.status === 'pending' && b.status !== 'pending') return -1;
                  if (a.status !== 'pending' && b.status === 'pending') return 1;
                  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
                })
                .map((req) => (
                  <div key={req.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-[#172C35]">{req.storeName}</p>
                        {req.status === 'approved' ? (
                          <VerifiedBlueTick showLabel size="xs" />
                        ) : (
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border capitalize ${
                              req.status === 'pending'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-rose-200 bg-rose-50 text-rose-800'
                            }`}
                          >
                            {req.status}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {formatNaira(req.amountKobo)} · Flutterwave / Card · Ref:{' '}
                        <span className="font-mono font-semibold text-[#172C35]">{req.paymentReference}</span>
                        {req.payerName ? ` · Payer: ${req.payerName}` : ''}
                      </p>
                      {(req.fullName || req.idType || req.idNumber || req.cacNumber) && (
                        <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 inline-flex flex-wrap gap-x-3 gap-y-0.5">
                          {req.fullName && <span>Name: <strong>{req.fullName}</strong></span>}
                          {req.idType && <span>ID Type: <strong className="capitalize">{req.idType.replace('_', ' ')}</strong></span>}
                          {req.idNumber && <span>ID #: <strong className="font-mono">{req.idNumber}</strong></span>}
                          {req.cacNumber && <span>CAC: <strong className="font-mono">{req.cacNumber}</strong></span>}
                        </p>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Submitted {formatDateUTC(req.createdAt)}
                        {req.reviewedAt ? ` · Reviewed ${formatDateUTC(req.reviewedAt)}` : ''}
                      </p>
                      {req.adminNote && (
                        <p className="text-[11px] text-slate-600 italic">Internal note: {req.adminNote}</p>
                      )}
                      {req.rejectionReason && (
                        <p className="text-xs text-rose-700">Decline note: {req.rejectionReason}</p>
                      )}
                      {(req.proofImageUrl || req.idDocumentUrl || req.businessProofUrl) && (
                        <div className="pt-1 flex flex-wrap gap-3">
                          {req.idDocumentUrl && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-500 mb-0.5">ID Document</p>
                              <img
                                src={req.idDocumentUrl}
                                alt={`ID for ${req.storeName}`}
                                className="h-24 w-auto rounded-xl border border-slate-200 object-cover"
                              />
                            </div>
                          )}
                          {req.businessProofUrl && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-500 mb-0.5">Business Proof</p>
                              <img
                                src={req.businessProofUrl}
                                alt={`Business proof for ${req.storeName}`}
                                className="h-24 w-auto rounded-xl border border-slate-200 object-cover"
                              />
                            </div>
                          )}
                          {req.proofImageUrl && (
                            <div>
                              <p className="text-[10px] font-semibold text-slate-500 mb-0.5">Payment Receipt</p>
                              <img
                                src={req.proofImageUrl}
                                alt={`Receipt for ${req.storeName}`}
                                className="h-24 w-auto rounded-xl border border-slate-200 object-cover"
                              />
                            </div>
                          )}
                        </div>
                      )}
                      {flwChecks[req.id] && (
                        <p
                          className={`text-xs rounded-lg px-2.5 py-1.5 border inline-flex items-center gap-1.5 ${
                            flwChecks[req.id].verified
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : flwChecks[req.id].configured === false
                              ? 'border-amber-200 bg-amber-50 text-amber-900'
                              : 'border-rose-200 bg-rose-50 text-rose-800'
                          }`}
                        >
                          {flwChecks[req.id].verified ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>
                            {flwChecks[req.id].message}
                            {flwChecks[req.id].verified && flwChecks[req.id].transactionId
                              ? ` (Tx ID: ${flwChecks[req.id].transactionId})`
                              : ''}
                          </span>
                        </p>
                      )}
                    </div>

                    {req.status === 'pending' && (
                      <div className="flex flex-wrap gap-2 shrink-0">
                        {Boolean(req.paymentReference) && (
                          <button
                            type="button"
                            disabled={checkingFlwId === req.id || busyAction !== null}
                            onClick={async () => {
                              setCheckingFlwId(req.id);
                              try {
                                const result = await verifyFlutterwavePayment({
                                  txRef: req.paymentReference,
                                  storeId: req.storeId,
                                });
                                setFlwChecks((prev) => ({ ...prev, [req.id]: result }));
                              } finally {
                                setCheckingFlwId(null);
                              }
                            }}
                            className="min-h-[38px] px-3.5 rounded-xl border border-[#2457D6]/30 bg-[#2457D6]/5 text-[#2457D6] text-xs font-semibold hover:bg-[#2457D6]/10 disabled:opacity-60 inline-flex items-center gap-1.5"
                          >
                            <SearchCheck className="w-4 h-4" />
                            {checkingFlwId === req.id ? 'Checking…' : 'Check Flutterwave'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runDecision(`bt_approve_${req.id}`, async () => {
                              await reviewBlueTickPayment(
                                req.id,
                                'approved',
                                undefined,
                                blueTickAdminNote.trim() || undefined
                              );
                              setBlueTickAdminNote('');
                            })
                          }
                          className="min-h-[38px] px-4 rounded-xl bg-[#1D9BF0] text-white text-xs font-bold hover:bg-[#1786D3] disabled:opacity-60 inline-flex items-center gap-1.5"
                        >
                          <BadgeCheck className="w-4 h-4" />
                          {busyAction === `bt_approve_${req.id}`
                            ? 'Approving…'
                            : 'Approve & Grant Blue Tick'}
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void runDecision(`bt_reject_${req.id}`, async () => {
                              await reviewBlueTickPayment(
                                req.id,
                                'rejected',
                                blueTickDeclineNote.trim() || undefined,
                                blueTickAdminNote.trim() || undefined
                              );
                              setBlueTickDeclineNote('');
                              setBlueTickAdminNote('');
                            })
                          }
                          className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                        >
                          {busyAction === `bt_reject_${req.id}` ? 'Declining…' : 'Decline'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
            )}
          </div>
        </div>
      )}

      {tab === 'promotions' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <label htmlFor="promo-reject-note" className="block text-xs font-medium text-slate-600 mb-1">
              Optional rejection note (sent to vendor when declining a campaign)
            </label>
            <input
              id="promo-reject-note"
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="e.g., Clarify product image or pricing details before promoting"
              className="w-full min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {promotions.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">No YardPlug Promote requests yet.</p>
            ) : (
              [...promotions]
                .sort((a, b) => {
                  const sa = getEffectivePromotionStatus(a);
                  const sb = getEffectivePromotionStatus(b);
                  const rank = (s: string) =>
                    s === 'pending' || s === 'approved' ? 0 : s === 'active' ? 1 : 2;
                  const diff = rank(sa) - rank(sb);
                  if (diff !== 0) return diff;
                  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
                })
                .map((promo) => {
                  const effectiveStatus = getEffectivePromotionStatus(promo);
                  const daysLeft = getPromotionDaysRemaining(promo.expiresAt);
                  const plan = promo.planId ? getPromotionPlanById(promo.planId) : undefined;
                  const flwResult = flwChecks[promo.id];
                  const canCheckFlw = Boolean(
                    promo.paymentReference &&
                      (promo.paymentMethod === 'flutterwave' ||
                        promo.paymentReference.startsWith('YP-PR-'))
                  );

                  const statusPillClass =
                    effectiveStatus === 'active'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : effectiveStatus === 'pending' || effectiveStatus === 'approved'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : effectiveStatus === 'rejected'
                      ? 'border-rose-200 bg-rose-50 text-rose-800'
                      : 'border-slate-200 bg-slate-100 text-slate-700';

                  const statusLabel =
                    effectiveStatus === 'active'
                      ? 'Live'
                      : effectiveStatus === 'pending' || effectiveStatus === 'approved'
                      ? 'Pending review'
                      : effectiveStatus === 'rejected'
                      ? 'Rejected'
                      : 'Ended';

                  return (
                    <div key={promo.id} className="p-5 flex flex-col xl:flex-row xl:items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-[#172C35]">{promo.listingTitle}</p>
                          <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${statusPillClass}`}>
                            {statusLabel}
                          </span>
                          {plan && (
                            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-[#2457D6]/20 bg-[#2457D6]/5 text-[#2457D6]">
                              {plan.name}
                            </span>
                          )}
                          {(promo.renewalCount ?? 0) > 0 && (
                            <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                              Renewed {promo.renewalCount}×
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-slate-600 tabular-nums">
                          {promo.storeName} · <strong className="text-[#172C35]">{formatNaira(promo.budgetKobo)}</strong> ·{' '}
                          {promo.durationDays} days
                          {effectiveStatus === 'active' && promo.expiresAt
                            ? ` · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left (ends ${formatDateUTC(promo.expiresAt)})`
                            : ''}
                          {effectiveStatus === 'ended' && promo.expiresAt
                            ? ` · Ended ${formatDateUTC(promo.expiresAt)}`
                            : ''}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2">
                          <span className="inline-flex items-center gap-1 font-medium text-[#172C35]">
                            <CreditCard className="w-3.5 h-3.5 text-[#2457D6]" />
                            Flutterwave / Card
                          </span>
                          <span>
                            Payment:{' '}
                            <strong
                              className={
                                promo.paymentStatus === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                              }
                            >
                              {promo.paymentStatus === 'verified' ? 'Verified' : 'Pending confirmation'}
                            </strong>
                          </span>
                          {promo.paymentReference && (
                            <span>
                              Ref: <strong className="font-mono text-[#172C35]">{promo.paymentReference}</strong>
                            </span>
                          )}
                          {promo.payerName && (
                            <span>
                              Payer: <strong>{promo.payerName}</strong>
                            </span>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5 max-w-xl">
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-1.5">
                            <p className="text-[10px] font-medium text-slate-500">Ad views</p>
                            <p className="text-xs font-bold text-[#172C35] tabular-nums">
                              {(promo.impressionsCount ?? 0).toLocaleString()}
                            </p>
                          </div>
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-1.5">
                            <p className="text-[10px] font-medium text-slate-500">Product opens</p>
                            <p className="text-xs font-bold text-[#172C35] tabular-nums">
                              {(promo.productViewsCount ?? 0).toLocaleString()}
                            </p>
                          </div>
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-1.5">
                            <p className="text-[10px] font-medium text-slate-500">Sales made</p>
                            <p className="text-xs font-bold text-[#172C35] tabular-nums">
                              {(promo.salesCount ?? 0).toLocaleString()}
                            </p>
                          </div>
                          <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-3 py-1.5">
                            <p className="text-[10px] font-medium text-slate-500">Sales revenue</p>
                            <p className="text-xs font-bold text-[#172C35] tabular-nums">
                              {formatNaira(promo.salesRevenueKobo ?? 0)}
                            </p>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-500">
                          Submitted {formatDateUTC(promo.createdAt)}
                          {promo.startsAt ? ` · Live from ${formatDateUTC(promo.startsAt)}` : ''}
                          {promo.expiresAt ? ` until ${formatDateUTC(promo.expiresAt)}` : ''}
                        </p>

                        {promo.rejectionReason && (
                          <p className="text-xs text-rose-700">Note: {promo.rejectionReason}</p>
                        )}

                        {promo.proofImageUrl && (
                          <div className="pt-1">
                            <p className="text-[10px] font-semibold text-slate-500 mb-1">Payment Receipt</p>
                            <img
                              src={promo.proofImageUrl}
                              alt={`Payment receipt for ${promo.listingTitle}`}
                              className="h-24 w-auto rounded-xl border border-slate-200 object-cover"
                            />
                          </div>
                        )}

                        {flwResult && (
                          <p
                            className={`text-xs rounded-lg px-2.5 py-1.5 border inline-flex items-center gap-1.5 ${
                              flwResult.verified
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : flwResult.configured === false
                                ? 'border-amber-200 bg-amber-50 text-amber-900'
                                : 'border-rose-200 bg-rose-50 text-rose-800'
                            }`}
                          >
                            {flwResult.verified ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {flwResult.message}
                              {flwResult.verified && flwResult.amountNgn
                                ? ` · ₦${flwResult.amountNgn.toLocaleString()}`
                                : ''}
                              {flwResult.verified && flwResult.payerName
                                ? ` · ${flwResult.payerName}`
                                : ''}
                              {flwResult.verified && flwResult.transactionId
                                ? ` (Tx ID: ${flwResult.transactionId})`
                                : ''}
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0 items-center">
                        {(effectiveStatus === 'pending' || effectiveStatus === 'approved') && canCheckFlw && (
                          <button
                            type="button"
                            disabled={checkingFlwId === promo.id || busyAction !== null}
                            onClick={async () => {
                              if (!promo.paymentReference) return;
                              setCheckingFlwId(promo.id);
                              try {
                                const result = await verifyFlutterwavePayment({
                                  txRef: promo.paymentReference,
                                  storeId: promo.storeId,
                                  purpose: 'product_promotion',
                                  planId: promo.planId,
                                  productId: promo.productId,
                                });
                                setFlwChecks((prev) => ({ ...prev, [promo.id]: result }));
                              } finally {
                                setCheckingFlwId(null);
                              }
                            }}
                            className="min-h-[38px] px-3.5 rounded-xl border border-[#2457D6]/30 bg-[#2457D6]/5 text-[#2457D6] text-xs font-semibold hover:bg-[#2457D6]/10 disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                          >
                            <SearchCheck className="w-4 h-4" />
                            {checkingFlwId === promo.id ? 'Checking…' : 'Check Flutterwave'}
                          </button>
                        )}

                        {(effectiveStatus === 'pending' || effectiveStatus === 'approved') && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void runDecision(`promo_live_${promo.id}`, async () => {
                                  await updatePromotionStatus(promo.id, 'active');
                                })
                              }
                              className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold hover:bg-[#1E48B3] disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              {busyAction === `promo_live_${promo.id}` ? 'Going live…' : 'Approve & Go Live'}
                            </button>
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void runDecision(`promo_reject_${promo.id}`, async () => {
                                  await updatePromotionStatus(
                                    promo.id,
                                    'rejected',
                                    rejectNote.trim() || 'Did not meet campaign guidelines'
                                  );
                                  setRejectNote('');
                                })
                              }
                              className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60 whitespace-nowrap shrink-0"
                            >
                              Reject
                            </button>
                          </>
                        )}

                        {effectiveStatus === 'active' && (
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              void runDecision(`promo_end_${promo.id}`, async () => {
                                await updatePromotionStatus(promo.id, 'ended');
                              })
                            }
                            className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0"
                          >
                            {busyAction === `promo_end_${promo.id}` ? 'Ending…' : 'End live ad'}
                          </button>
                        )}

                        {(effectiveStatus === 'ended' || effectiveStatus === 'rejected') && (
                          confirmDeletePromoId === promo.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void runDecision(`promo_delete_${promo.id}`, async () => {
                                    await deletePromotion(promo.id);
                                    setConfirmDeletePromoId(null);
                                  })
                                }
                                className="min-h-[36px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-60 whitespace-nowrap shrink-0"
                              >
                                Confirm delete
                              </button>
                              <button
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => setConfirmDeletePromoId(null)}
                                className="min-h-[36px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap shrink-0"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePromoId(promo.id)}
                              className="min-h-[38px] px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      )}

      {tab === 'campaigns' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!campTitle.trim() || !campMessage.trim()) return;
                await createNotificationCampaign({
                  title: campTitle.trim(),
                  message: campMessage.trim(),
                  audience: campAudience,
                  targetValue: campAudience === 'location' || campAudience === 'category' ? campTarget.trim() : undefined,
                  actionUrl: campActionUrl.trim() || '/explore',
                  scheduledAt: campScheduledAt || undefined,
                });
                setCampTitle('');
                setCampMessage('');
                setCampScheduledAt('');
              }}
              className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
            >
              <h2 className="text-base font-bold text-[#172C35] inline-flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#2457D6]" /> Official announcement
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Draft or schedule announcements for dispatch by the Cloud Functions scheduler. Delivery counts appear only from real delivery logs.
              </p>
              <input
                required
                maxLength={120}
                value={campTitle}
                onChange={(e) => setCampTitle(e.target.value)}
                placeholder="Campaign title"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
              <textarea
                required
                rows={3}
                maxLength={300}
                value={campMessage}
                onChange={(e) => setCampMessage(e.target.value)}
                placeholder="Clear, concise announcement message..."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm"
              />
              <select
                value={campAudience}
                onChange={(e) => setCampAudience(e.target.value as CampaignAudience)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="all_users">All users</option>
                <option value="all_buyers">All buyers</option>
                <option value="all_sellers">All sellers</option>
                <option value="location">Specific location</option>
                <option value="category">Specific category</option>
              </select>
              {campAudience === 'location' && (
                <select
                  value={campTarget}
                  onChange={(e) => setCampTarget(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Select location</option>
                  {NIGERIA_LOCATIONS.map((loc) => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>
              )}
              {campAudience === 'category' && (
                <input
                  value={campTarget}
                  onChange={(e) => setCampTarget(e.target.value)}
                  placeholder="Category slug (e.g., fashion, beauty)"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              )}
              <input
                value={campActionUrl}
                onChange={(e) => setCampActionUrl(e.target.value)}
                placeholder="Action path (e.g., /explore)"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
              />
              <div>
                <label htmlFor="camp-sched" className="block text-xs font-medium text-slate-600 mb-1">
                  Schedule time (optional — leave blank to save draft)
                </label>
                <input
                  id="camp-sched"
                  type="datetime-local"
                  value={campScheduledAt}
                  onChange={(e) => setCampScheduledAt(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
              >
                {campScheduledAt ? 'Schedule campaign' : 'Save draft'}
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {campaigns.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No campaigns created yet.</p>
              ) : (
                campaigns.map((camp) => (
                  <div key={camp.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#172C35]">{camp.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{camp.message}</p>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Audience: {camp.audience}{camp.targetValue ? ` (${camp.targetValue})` : ''} · Status: {camp.status}
                        {camp.scheduledAt ? ` · Scheduled ${formatDateUTC(camp.scheduledAt)}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => previewNotificationCampaign(camp.id)}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold"
                      >
                        Preview
                      </button>
                      {(camp.status === 'draft' || camp.status === 'scheduled') && (
                        <button
                          type="button"
                          onClick={() => void cancelNotificationCampaign(camp.id)}
                          className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-700"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-[#172C35]">
                Delivery logs ({deliveryLogs.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {deliveryLogs.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">
                    Delivery logs populate automatically once Cloud Functions process live notification events.
                  </p>
                ) : (
                  deliveryLogs.map((log) => (
                    <div key={log.id} className="px-5 py-3 text-xs">
                      <p className="font-semibold text-[#172C35]">
                        {log.channel.toUpperCase()} · {log.status}
                      </p>
                      <p className="text-slate-500 truncate">{log.providerResponse || log.notificationId}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-100 text-sm font-bold text-[#172C35]">
                Scheduled &amp; failed jobs ({notificationJobs.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {notificationJobs.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500">
                    No scheduled abandoned-cart or booking-reminder jobs in queue.
                  </p>
                ) : (
                  notificationJobs.map((job) => (
                    <div key={job.id} className="px-5 py-3 text-xs">
                      <p className="font-semibold text-[#172C35]">
                        {job.type} · {job.status} (attempts: {job.attempts})
                      </p>
                      <p className="text-slate-500">
                        {job.lastError ? `Error: ${job.lastError}` : `Due ${formatDateUTC(job.scheduledAt)}`}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'listings' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {realProducts.length === 0 && realServices.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No published products or services yet.</p>
          ) : (
            <>
              {realProducts.map((p) => (
                <div key={p.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#172C35] truncate">{p.title}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Product · {p.vendorName} · {formatNaira(p.priceKobo)} · {p.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !p.isSponsored;
                        void toggleListingSponsored('product', p.id, next);
                        setRealProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, isSponsored: next } : x)));
                      }}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold ${
                        p.isSponsored
                          ? 'border-[#172C35] bg-[#172C35] text-white'
                          : 'border-slate-200 bg-white text-[#172C35]'
                      }`}
                    >
                      {p.isSponsored ? 'Sponsored ✓' : 'Mark Sponsored'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateListing('product', p.id, p.status === 'active' ? 'paused' : 'active')}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold"
                    >
                      {p.status === 'active' ? 'Pause' : 'Restore'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateListing('product', p.id, 'removed')}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
              {realServices.map((s) => (
                <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#172C35] truncate">{s.title}</p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Service · {s.providerName} · From {formatNaira(s.startingPriceKobo)} · {s.status}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !s.isSponsored;
                        void toggleListingSponsored('service', s.id, next);
                        setRealServices((prev) => prev.map((x) => (x.id === s.id ? { ...x, isSponsored: next } : x)));
                      }}
                      className={`min-h-[36px] px-3 rounded-lg border text-xs font-semibold ${
                        s.isSponsored
                          ? 'border-[#172C35] bg-[#172C35] text-white'
                          : 'border-slate-200 bg-white text-[#172C35]'
                      }`}
                    >
                      {s.isSponsored ? 'Sponsored ✓' : 'Mark Sponsored'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateListing('service', s.id, s.status === 'active' ? 'paused' : 'active')}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold"
                    >
                      {s.status === 'active' ? 'Pause' : 'Restore'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void moderateListing('service', s.id, 'removed')}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'packages' && (
        <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await saveListingPackage({
                id: editingPkgId || `pkg_${Date.now()}`,
                name: pkgName,
                description: pkgDesc,
                priceKobo: nairaToKobo(Math.max(0, Number(pkgPriceNaira) || 0)),
                listingLimit: Math.max(1, Number(pkgLimit) || 10),
                durationDays: Math.max(1, Number(pkgDays) || 30),
                isAvailable: pkgAvailable,
                sortOrder: Math.max(0, Number(pkgSort) || 1),
              });
              if (ok) {
                setEditingPkgId(null);
                setPkgName('');
                setPkgDesc('');
                setPkgPriceNaira('2500');
                setPkgLimit('25');
                setPkgDays('30');
                setPkgSort(String(listingPackages.length + 1));
                setPkgAvailable(true);
              }
            }}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#172C35]">
                {editingPkgId ? 'Edit listing package' : 'Create listing package'}
              </h2>
              {editingPkgId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPkgId(null);
                    setPkgName('');
                    setPkgDesc('');
                  }}
                  className="text-xs font-semibold text-slate-500"
                >
                  Cancel
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Configure vendor listing packages dynamically in Firestore. Free stores include 5 active product listings; paid plans unlock higher caps via Flutterwave for each plan&apos;s duration.
            </p>
            <input
              required
              minLength={2}
              maxLength={100}
              value={pkgName}
              onChange={(e) => setPkgName(e.target.value)}
              placeholder="Package name (e.g., Campus Growth)"
              className="w-full min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <input
              maxLength={300}
              value={pkgDesc}
              onChange={(e) => setPkgDesc(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full min-h-[40px] px-3.5 rounded-xl border border-slate-200 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Price (₦)</label>
                <input
                  type="number"
                  min={0}
                  value={pkgPriceNaira}
                  onChange={(e) => setPkgPriceNaira(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Listing limit</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={pkgLimit}
                  onChange={(e) => setPkgLimit(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Duration (days)</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={pkgDays}
                  onChange={(e) => setPkgDays(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Sort order</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={pkgSort}
                  onChange={(e) => setPkgSort(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-sm tabular-nums"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172C35] cursor-pointer">
              <input
                type="checkbox"
                checked={pkgAvailable}
                onChange={(e) => setPkgAvailable(e.target.checked)}
                className="w-4 h-4 accent-[#2457D6]"
              />
              Available to vendors
            </label>
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3]"
            >
              {editingPkgId ? 'Update package' : 'Save package'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[#172C35]">Active listing plans</h3>
                  <p className="text-xs text-slate-500">
                    Recommended defaults (₦500 / ₦1,000 / ₦2,500) are shown to sellers unless customized here.
                  </p>
                </div>
                {DEFAULT_LISTING_PACKAGES.some((def) => {
                  const existing = listingPackages.find((p) => p.id === def.id);
                  return (
                    !existing ||
                    existing.priceKobo !== def.priceKobo ||
                    existing.listingLimit !== def.listingLimit ||
                    existing.durationDays !== def.durationDays
                  );
                }) && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runDecision('seed_default_packages', async () => {
                        for (const def of DEFAULT_LISTING_PACKAGES) {
                          const existing = listingPackages.find((p) => p.id === def.id);
                          if (
                            !existing ||
                            existing.priceKobo !== def.priceKobo ||
                            existing.listingLimit !== def.listingLimit ||
                            existing.durationDays !== def.durationDays
                          ) {
                            await saveListingPackage(def);
                          }
                        }
                      })
                    }
                    className="min-h-[34px] px-3 rounded-lg border border-[#2457D6]/30 bg-[#2457D6]/5 text-[#2457D6] text-xs font-semibold hover:bg-[#2457D6]/10"
                  >
                    {busyAction === 'seed_default_packages'
                      ? 'Saving plans…'
                      : 'Sync recommended ₦500 / ₦1,000 / ₦2,500'}
                  </button>
                )}
              </div>
              {listingPackages.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">
                  No custom Firestore listing packages yet — sellers automatically see the 3 recommended Starter (₦500), Growth (₦1,000), and Pro (₦2,500) plans.
                </p>
              ) : (
                listingPackages.map((pkg) => (
                  <div key={pkg.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#172C35]">
                        {pkg.name}{' '}
                        <span className="text-[#2457D6] tabular-nums">· {formatNaira(pkg.priceKobo)}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        Up to {pkg.listingLimit} listings · {pkg.durationDays} days ·{' '}
                        {pkg.isAvailable ? 'Active' : 'Hidden'}
                      </p>
                      {pkg.description && <p className="text-xs text-slate-600 mt-0.5">{pkg.description}</p>}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPkgId(pkg.id);
                          setPkgName(pkg.name);
                          setPkgDesc(pkg.description || '');
                          setPkgPriceNaira(String(Math.round(pkg.priceKobo / 100)));
                          setPkgLimit(String(pkg.listingLimit));
                          setPkgDays(String(pkg.durationDays));
                          setPkgSort(String(pkg.sortOrder));
                          setPkgAvailable(pkg.isAvailable);
                        }}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteListingPackage(pkg.id)}
                        className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-rose-700"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              <div className="p-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#172C35]">
                  Recent Package Upgrades ({listingPackagePurchases.length})
                </h3>
                <span className="text-xs font-bold text-[#2457D6] tabular-nums">
                  Revenue:{' '}
                  {formatNaira(
                    listingPackagePurchases.reduce((acc, p) => acc + (p.amountKobo || 0), 0)
                  )}
                </span>
              </div>
              {listingPackagePurchases.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No paid listing package upgrades yet.</p>
              ) : (
                listingPackagePurchases.map((purchase) => (
                  <div key={purchase.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-bold text-[#172C35]">
                        {purchase.storeName} ·{' '}
                        <span className="text-[#2457D6]">{purchase.packageName}</span>
                      </p>
                      <p className="text-slate-500">
                        {purchase.listingLimit} slots · Ref{' '}
                        <span className="font-mono text-[#172C35]">{purchase.paymentReference}</span>
                        {purchase.payerName ? ` · ${purchase.payerName}` : ''}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="font-bold text-emerald-700">{formatNaira(purchase.amountKobo)}</p>
                      <p className="text-[11px] text-slate-500">
                        Expires {formatDateUTC(purchase.expiresAt)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
        </div>
      )}

      {tab === 'waitlist' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          <div className="p-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#172C35]">
              Checkout Coming Soon Waitlist ({checkoutWaitlist.length})
            </h2>
            <span className="text-xs text-slate-500">Latest 100 signups</span>
          </div>
          {checkoutWaitlist.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No waitlist subscriptions yet.</p>
          ) : (
            checkoutWaitlist.map((entry) => (
              <div key={entry.id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-bold text-[#172C35]">{entry.email || entry.phone}</p>
                  {entry.phone && entry.email && <p className="text-slate-500">{entry.phone}</p>}
                </div>
                <div className="text-right text-slate-500">
                  <p className="capitalize">{entry.notifyPreferences.replace('_', ' ')}</p>
                  <p>{formatDateUTC(entry.createdAt)}</p>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'reports' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {realReports.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No open reports.</p>
          ) : (
            realReports.map((rep) => (
              <div key={rep.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#172C35]">
                    {rep.targetType} report ({rep.targetId})
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{rep.reason}</p>
                  <p className="text-xs text-slate-500 mt-1">Status: {rep.status}</p>
                </div>
                {rep.status !== 'resolved' && (
                  <button
                    type="button"
                    onClick={() => void resolveReport(rep.id, 'resolved')}
                    className="min-h-[36px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold"
                  >
                    Resolve
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No admin actions recorded yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-4">
                <p className="text-sm font-semibold text-[#172C35]">{log.action}</p>
                {log.note && <p className="text-xs text-slate-600 mt-0.5">{log.note}</p>}
                <p className="text-xs text-slate-500 mt-0.5">
                  {log.targetPath} · Admin {log.adminUid.slice(0, 8)}… · {formatDateUTC(log.createdAt)}
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Support Inbox List */}
          <div
            className={`lg:col-span-4 bg-white border border-slate-200 rounded-2xl overflow-hidden ${
              mobileShowSupportThread ? 'hidden lg:block' : 'block'
            }`}
          >
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-[#2457D6]" />
                  <h2 className="text-sm font-bold text-[#172C35]">
                    Support Inbox ({supportThreads.length})
                  </h2>
                </div>
                {adminSupportUnreadCount > 0 && (
                  <span className="min-w-[22px] h-5 px-1.5 rounded-full bg-[#B8E34A] text-[#172C35] text-[11px] font-bold inline-flex items-center justify-center tabular-nums">
                    {adminSupportUnreadCount} unread
                  </span>
                )}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={supportSearch}
                  onChange={(e) => setSupportSearch(e.target.value)}
                  placeholder="Search user, store, or message…"
                  className="w-full min-h-[38px] pl-9 pr-3 rounded-xl border border-slate-200 text-xs focus:border-[#2457D6] focus:outline-none"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {(
                  [
                    ['all', 'All'],
                    ['open', 'Open'],
                    ['unread', 'Unread'],
                    ['resolved', 'Resolved'],
                  ] as const
                ).map(([filterKey, label]) => (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setSupportFilter(filterKey)}
                    className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold border whitespace-nowrap shrink-0 ${
                      supportFilter === filterKey
                        ? 'bg-[#172C35] text-white border-[#172C35]'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
              {supportThreadsLoading ? (
                <p className="p-6 text-xs text-slate-500 text-center">Loading support messages…</p>
              ) : filteredSupportThreads.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 text-center">
                  {supportThreads.length === 0
                    ? 'No support messages from users yet.'
                    : 'No support threads match your current filter.'}
                </p>
              ) : (
                filteredSupportThreads.map((t) => {
                  const active = selectedSupportId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setSelectedSupportId(t.id);
                        setMobileShowSupportThread(true);
                      }}
                      className={`w-full p-4 text-left hover:bg-slate-50 transition-colors ${
                        active ? 'bg-[#2457D6]/5' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-bold text-[#172C35] truncate">{t.userName}</p>
                            {t.storeName && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 truncate max-w-[120px]">
                                {t.storeName}
                              </span>
                            )}
                          </div>
                          {t.subject && (
                            <p className="text-[11px] font-medium text-[#2457D6] truncate mt-0.5">
                              {t.subject}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-[10px] text-slate-400">
                            {formatRelativeTime(t.updatedAt)}
                          </span>
                          {t.adminUnreadCount > 0 ? (
                            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#2457D6] text-white text-[10px] font-bold inline-flex items-center justify-center tabular-nums">
                              {t.adminUnreadCount}
                            </span>
                          ) : (
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                t.status === 'resolved'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {t.status === 'resolved' ? 'Resolved' : 'Open'}
                            </span>
                          )}
                        </div>
                      </div>
                      {t.lastMessageText && (
                        <p className="mt-1.5 text-xs text-slate-600 truncate">
                          {t.lastSenderRole === 'admin' ? 'You: ' : ''}
                          {t.lastMessageText}
                        </p>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Selected Support Conversation */}
          <div
            className={`lg:col-span-8 space-y-2 ${
              mobileShowSupportThread ? 'block' : 'hidden lg:block'
            }`}
          >
            {selectedSupportThread ? (
              <>
                <button
                  type="button"
                  onClick={() => setMobileShowSupportThread(false)}
                  className="lg:hidden min-h-[36px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#172C35] inline-flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Back to Support Inbox
                </button>
                <SupportChatPanel
                  threadId={selectedSupportThread.id}
                  thread={selectedSupportThread}
                  viewerRole="admin"
                />
              </>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#F5F7FA] text-[#2457D6] mx-auto flex items-center justify-center">
                  <Headphones className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-[#172C35]">Select a support conversation</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  When buyers or vendors message YardPlug Admin from Contact Support, their chats appear here in real time.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Vendor Application Inspection Drawer / Modal */}
      {selectedApp && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${selectedApp.businessName}`}
        >
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl flex flex-col">
            <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-5 py-4 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-extrabold text-[#172C35] truncate">
                    {selectedApp.businessName || 'Untitled Application'}
                  </h2>
                  <VerificationBadge status={selectedApp.status} />
                </div>
                <p className="text-xs text-slate-500">
                  ID: {selectedApp.id} · Submitted {formatDateUTC(selectedApp.submittedAt || selectedApp.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAppId(null)}
                aria-label="Close inspection panel"
                className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-6 flex-1">
              {/* Submitted details */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Submitted information
                </h3>
                <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 text-xs">
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Applicant name</span>
                    <span className="font-semibold text-[#172C35] text-right">{selectedApp.fullName || 'Not provided'}</span>
                  </div>
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Email</span>
                    <span className="font-semibold text-[#172C35] text-right break-all">{selectedApp.contactEmail}</span>
                  </div>
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Phone (unverified)</span>
                    <span className="font-semibold text-[#172C35] text-right">{selectedApp.contactPhone}</span>
                  </div>
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Vendor type</span>
                    <span className="font-semibold text-[#172C35] text-right">
                      {selectedApp.vendorType === 'registered_business' ? 'Registered Business' : 'Individual / Student'}
                    </span>
                  </div>
                  <div className="p-3 flex justify-between gap-4">
                    <span className="text-slate-500">Category &amp; location</span>
                    <span className="font-semibold text-[#172C35] text-right">
                      {selectedApp.category} · {selectedApp.location}
                    </span>
                  </div>
                  {selectedApp.address && (
                    <div className="p-3 flex justify-between gap-4">
                      <span className="text-slate-500">Address / coverage</span>
                      <span className="font-semibold text-[#172C35] text-right">{selectedApp.address}</span>
                    </div>
                  )}
                  {selectedApp.cacNumber && (
                    <div className="p-3 flex justify-between gap-4">
                      <span className="text-slate-500">CAC number</span>
                      <span className="font-semibold text-[#172C35] text-right">{selectedApp.cacNumber}</span>
                    </div>
                  )}
                  <div className="p-3 space-y-1">
                    <span className="text-slate-500 block">Description</span>
                    <p className="text-[#172C35] leading-relaxed">{selectedApp.description}</p>
                  </div>
                  {selectedApp.offerings && (
                    <div className="p-3 space-y-1">
                      <span className="text-slate-500 block">Planned offerings</span>
                      <p className="text-[#172C35] leading-relaxed">{selectedApp.offerings}</p>
                    </div>
                  )}
                  {selectedApp.kycNote && (
                    <div className="p-3 space-y-1">
                      <span className="text-slate-500 block">Applicant note</span>
                      <p className="text-[#172C35] leading-relaxed">{selectedApp.kycNote}</p>
                    </div>
                  )}
                </div>
              </section>

              {/* Secure evidence files */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Protected evidence files ({selectedApp.evidenceFiles?.length || 0})
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                    <Lock className="w-3 h-3" /> Admin-only access
                  </span>
                </div>
                {!selectedApp.evidenceFiles?.length ? (
                  <p className="text-xs text-slate-500 rounded-2xl border border-slate-200 p-4">
                    No portfolio or evidence files attached to this application.
                  </p>
                ) : (
                  <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100">
                    {selectedApp.evidenceFiles.map((file) => {
                      const url = evidenceUrls[file.path];
                      const isPdf = file.contentType === 'application/pdf';
                      return (
                        <div key={file.path} className="p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                                {isPdf ? <FileText className="w-4 h-4" /> : <ImageIcon className="w-4 h-4" />}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#172C35] truncate">{file.name}</p>
                                <p className="text-[11px] text-slate-500">{formatFileSize(file.sizeBytes)}</p>
                              </div>
                            </div>
                            {url ? (
                              isPdf && url.startsWith('data:') ? (
                                <a
                                  href={url}
                                  download={file.name}
                                  className="min-h-[34px] px-3 rounded-lg bg-[#2457D6] text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                                >
                                  Download <ExternalLink className="w-3 h-3" />
                                </a>
                              ) : (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="min-h-[34px] px-3 rounded-lg bg-[#2457D6] text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                                >
                                  Open <ExternalLink className="w-3 h-3" />
                                </a>
                              )
                            ) : (
                              <button
                                type="button"
                                disabled={loadingEvidencePath === file.path}
                                onClick={() => void handleOpenEvidence(file.path)}
                                className="min-h-[34px] px-3 rounded-lg border border-slate-200 text-xs font-semibold text-[#172C35] hover:bg-slate-50 shrink-0 disabled:opacity-50"
                              >
                                {loadingEvidencePath === file.path ? 'Loading...' : 'Load preview'}
                              </button>
                            )}
                          </div>
                          {url && !isPdf && (
                            <img
                              src={url}
                              alt={file.name}
                              className="w-full max-h-64 object-contain rounded-xl border border-slate-200 bg-slate-50"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Review Decision Controls */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Verification decision
                </h3>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="Optional note for approve/restore; required explanation for Request More Info, Reject, or Suspend..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs focus:border-[#2457D6] focus:outline-none"
                />
                <div className="flex flex-wrap gap-2">
                  {['pending', 'more_info_required'].includes(selectedApp.status) && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runDecision('under_review', () => startReviewVendorApplication(selectedApp.id))
                      }
                      className="min-h-[38px] px-3.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <SearchCheck className="w-3.5 h-3.5" />
                      Mark Under Review
                    </button>
                  )}

                  {['pending', 'under_review', 'rejected'].includes(selectedApp.status) && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runDecision('more_info', () =>
                          requestMoreInfoVendorApplication(selectedApp.id, decisionNote)
                        )
                      }
                      className="min-h-[38px] px-3.5 rounded-xl border border-orange-200 bg-orange-50 text-orange-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <AlertCircle className="w-3.5 h-3.5" />
                      Request More Info
                    </button>
                  )}

                  {['pending', 'under_review', 'more_info_required', 'rejected'].includes(selectedApp.status) && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runDecision('approve', () =>
                          approveVendorApplication(selectedApp.id, decisionNote)
                        )
                      }
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve Vendor
                    </button>
                  )}

                  {['pending', 'under_review', 'more_info_required'].includes(selectedApp.status) && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runDecision('reject', () =>
                          rejectVendorApplication(
                            selectedApp.id,
                            decisionNote.trim() || 'Insufficient business details provided.'
                          )
                        )
                      }
                      className="min-h-[38px] px-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  )}

                  {selectedApp.status === 'approved' && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runDecision('suspend', () =>
                          suspendVendor(selectedApp.id, decisionNote)
                        )
                      }
                      className="min-h-[38px] px-4 rounded-xl bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Suspend Vendor
                    </button>
                  )}

                  {selectedApp.status === 'suspended' && (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void runDecision('restore', () =>
                          restoreVendor(selectedApp.id, decisionNote)
                        )
                      }
                      className="min-h-[38px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-bold hover:bg-[#1B46B3] inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore Vendor
                    </button>
                  )}
                </div>
              </section>

              {/* Strictly private internal admin notes */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Private internal review notes
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-700">
                    <Lock className="w-3 h-3" /> Hidden from applicant
                  </span>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!internalNoteText.trim()) return;
                    await addVendorInternalNote(selectedApp.id, internalNoteText);
                    setInternalNoteText('');
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={internalNoteText}
                    onChange={(e) => setInternalNoteText(e.target.value)}
                    maxLength={1000}
                    placeholder="Add internal review note..."
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs focus:border-[#2457D6] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!internalNoteText.trim()}
                    className="min-h-[40px] px-4 rounded-xl bg-[#172C35] text-white text-xs font-semibold disabled:opacity-40"
                  >
                    Save
                  </button>
                </form>
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 divide-y divide-slate-200/70">
                  {loadingNotes ? (
                    <p className="p-3 text-xs text-slate-500">Loading private notes...</p>
                  ) : internalNotes.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">No private notes yet.</p>
                  ) : (
                    internalNotes.map((n) => (
                      <div key={n.id} className="p-3 space-y-0.5">
                        <p className="text-xs text-[#172C35] leading-relaxed">{n.text}</p>
                        <p className="text-[11px] text-slate-500">
                          {n.authorEmail || n.authorUid} · {formatDateUTC(n.createdAt)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              {/* Decision history from immutable adminAuditLogs */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5" /> Decision history
                </h3>
                <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100">
                  {selectedAppAuditHistory.length === 0 ? (
                    <p className="p-3 text-xs text-slate-500">
                      No administrative actions recorded for this application yet.
                    </p>
                  ) : (
                    selectedAppAuditHistory.map((log) => (
                      <div key={log.id} className="p-3 space-y-0.5">
                        <p className="text-xs font-semibold text-[#172C35]">{log.action}</p>
                        {log.note && <p className="text-xs text-slate-600">{log.note}</p>}
                        <p className="text-[11px] text-slate-500">
                          Admin {log.adminUid.slice(0, 8)}… · {formatDateUTC(log.createdAt)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
