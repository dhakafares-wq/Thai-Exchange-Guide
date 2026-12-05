import {
  Activity,
  Award,
  BarChart3,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  Link2,
  Lock,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Ticket,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BranchPhoto } from '../components/BranchPhoto.tsx';
import { TactileButton } from '../components/TactileButton.tsx';
import { apiFetch } from '../lib/api.ts';
import { formatBytes, optimizeShopImageToWebp } from '../lib/image-optimizer.ts';
import { useTheme } from '../lib/theme.tsx';
import {
  buildGoogleMapsDirectionsUrl,
  formatBangkokDateTime,
  formatThb,
  getBangkokMonthString,
} from '../shared/fx.ts';
import { SUPPORTED_AREAS, SUPPORTED_CURRENCIES } from '../shared/types.ts';

type AdminTab =
  | 'overview'
  | 'shops'
  | 'rates'
  | 'coupons'
  | 'bookings'
  | 'affiliates'
  | 'sponsorships'
  | 'reports';

interface AdminBranch {
  id: string;
  slug: string;
  name: string;
  branchName: string;
  city: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  hoursText: string;
  phone: string;
  lineId: string;
  whatsappNumber: string;
  photoUrl: string;
  mapVerified: boolean;
  couponEnabled: boolean;
  bookingEnabled: boolean;
  visitFeeThb: number;
  feeRuleWithBooking: string;
  cashierPin: string;
  isPublished: boolean;
  updatedAt: string;
}

interface AdminQuote {
  id: string;
  providerType: 'bank' | 'shop';
  branchId: string | null;
  providerName: string;
  currency: string;
  rateThbPerUnit: number;
  fixedFeeSource: number;
  percentFee: number;
  fixedFeeThb: number;
  isActive: boolean;
  notes: string;
}

interface AdminOffer {
  id: string;
  providerName: string;
  slug: string;
  currency: string;
  transferRoute: string;
  rateThbPerUnit: number;
  fixedFeeSource: number;
  affiliateUrl: string;
  commissionValue: number;
  isActive: boolean;
}

interface AdminBooking {
  id: string;
  bookingRef: string;
  branchId: string;
  branchLabel: string;
  currency: string;
  amount: number;
  preferredVisitAtBkk: string;
  contactMethod: string;
  contactValue: string;
  status: string;
  confirmedRate: number | null;
  confirmedAmount: number | null;
  rateLockExpiresAt: string | null;
  createdAt: string;
  bookingSummaryText: string;
  whatsappUrl: string | null;
  lineUrl: string | null;
}

interface AdminOverview {
  previewMode: boolean;
  kpis: {
    activeShops: number;
    activeCoupons: number;
    totalRedemptions: number;
    pendingBookings: number;
    affiliateClicks: number;
    monthlyCommissionDueThb: number;
  };
  activity: Array<{
    id: string;
    type: string;
    title: string;
    subtitle: string;
    at: string;
  }>;
  branches: AdminBranch[];
  referenceRates: Array<{
    currency: string;
    rate_thb_per_unit: number;
    provider_name: string;
    fetched_at: string;
    is_stale: number;
  }>;
  quotes: AdminQuote[];
  offers: AdminOffer[];
  coupons: Array<{
    id: string;
    branchId: string;
    branchLabel: string;
    title: string;
    benefitText: string;
    minAmount: number;
    expiresAt: string;
    commissionThb: number;
    isActive: boolean;
    claimedCount: number;
    redeemedCount: number;
  }>;
  redemptions: Array<{
    id: string;
    code: string;
    branchLabel: string;
    benefitText: string;
    commissionThb: number;
    redeemedAt: string;
  }>;
  bookings: AdminBooking[];
  referrals: Array<{
    id: string;
    clickId: string;
    providerName: string;
    currency: string;
    amount: number;
    clickedAt: string;
    status: string;
    partnerReference: string | null;
    earnedCommissionThb: number;
  }>;
  sponsorships: Array<{
    id: string;
    branchId: string;
    branchLabel: string;
    placementArea: string;
    startDate: string;
    endDate: string;
    monthlyPriceThb: number;
    paymentStatus: string;
    isActive: boolean;
  }>;
}

interface MonthlyReportRow {
  partnerName: string;
  partnerType: string;
  branchId: string | null;
  couponsClaimed: number;
  couponsRedeemed: number;
  bookingsCount: number;
  completedVisits: number;
  affiliateClicks: number;
  confirmedConversions: number;
  sponsorshipChargesThb: number;
  commissionDueThb: number;
  amountPaidThb: number;
}

interface ToastItem {
  id: string;
  kind: 'success' | 'error';
  message: string;
}

interface BranchDraft {
  id: string | null;
  name: string;
  branchName: string;
  city: string;
  area: string;
  address: string;
  lat: string;
  lng: string;
  hoursText: string;
  phone: string;
  whatsappNumber: string;
  lineId: string;
  cashierPin: string;
  photoUrl: string;
  visitFeeThb: string;
  feeRuleWithBooking: 'one_physical_visit_fee' | 'stack_both';
  mapVerified: boolean;
  couponEnabled: boolean;
  bookingEnabled: boolean;
  isPublished: boolean;
}

const EMPTY_BRANCH_DRAFT: BranchDraft = {
  id: null,
  name: '',
  branchName: '',
  city: 'Bangkok',
  area: 'Bangkok',
  address: '',
  lat: '13.7367',
  lng: '100.5603',
  hoursText: 'Daily 09:00 – 20:00 ICT',
  phone: '',
  whatsappNumber: '',
  lineId: '',
  cashierPin: '',
  photoUrl: '',
  visitFeeThb: '150',
  feeRuleWithBooking: 'one_physical_visit_fee',
  mapVerified: true,
  couponEnabled: true,
  bookingEnabled: true,
  isPublished: true,
};

function previewSlug(name: string, branchName: string): string {
  const raw = `${name}-${branchName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return raw || 'new-branch-slug';
}

const NAV_ITEMS: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'shops', label: 'Shops & Branches', icon: Building2 },
  { id: 'rates', label: 'Rates Management', icon: RefreshCw },
  { id: 'coupons', label: 'Coupons & Redemptions', icon: Ticket },
  { id: 'bookings', label: 'Bookings', icon: CalendarClock },
  { id: 'affiliates', label: 'Online Affiliates', icon: Globe },
  { id: 'sponsorships', label: 'Sponsored Listings', icon: Award },
  { id: 'reports', label: 'Monthly Reports', icon: BarChart3 },
];

export function AdminDashboardPage() {
  const { theme, toggleTheme } = useTheme();

  // Auth state
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [canBootstrap, setCanBootstrap] = useState(false);
  const [hasEnvPassword, setHasEnvPassword] = useState(true);
  const [hasR2Upload, setHasR2Upload] = useState(true);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dashboard shell
  const [tab, setTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reportRows, setReportRows] = useState<MonthlyReportRow[]>([]);
  const [reportMonth, setReportMonth] = useState(() => getBangkokMonthString());
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Shops & Branch Drawer
  const [shopQuery, setShopQuery] = useState('');
  const [shopAreaFilter, setShopAreaFilter] = useState('All');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [branchDraft, setBranchDraft] = useState<BranchDraft>(EMPTY_BRANCH_DRAFT);
  const [savingBranch, setSavingBranch] = useState(false);
  const [uploadStats, setUploadStats] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Quotes inline edits + creation
  const [quoteEdits, setQuoteEdits] = useState<
    Record<string, { rate: string; fee: string; isActive: boolean }>
  >({});
  const [newQuote, setNewQuote] = useState({
    providerType: 'shop' as 'shop' | 'bank',
    branchId: '',
    providerName: '',
    currency: 'USD',
    rateThbPerUnit: '35.05',
    fixedFeeSource: '0',
  });

  // Coupons creation
  const [newCoupon, setNewCoupon] = useState({
    branchId: '',
    title: '',
    benefitText: '',
    commissionThb: '120',
    expiryDays: '30',
  });

  // Bookings filter + inline rate lock
  const [bookingFilter, setBookingFilter] = useState<'All' | 'Pending' | 'Confirmed' | 'Visited' | 'Cancelled'>('All');
  const [lockInputs, setLockInputs] = useState<Record<string, { rate: string; amount: string }>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Affiliates inline edits + creation + recon
  const [offerEdits, setOfferEdits] = useState<
    Record<string, { rate: string; fee: string; commission: string; url: string; isActive: boolean }>
  >({});
  const [newOffer, setNewOffer] = useState({
    providerName: '',
    currency: 'USD',
    transferRoute: 'bank_transfer',
    rateThbPerUnit: '35.15',
    fixedFeeSource: '1.50',
    commissionValue: '220',
    affiliateUrl: 'https://wise.com',
  });
  const [reconRefMap, setReconRefMap] = useState<Record<string, string>>({});
  const [reconCommMap, setReconCommMap] = useState<Record<string, string>>({});

  // Sponsorships creation
  const [newSponsor, setNewSponsor] = useState(() => ({
    branchId: '',
    placementArea: 'Bangkok',
    startDate: `${getBangkokMonthString()}-01`,
    endDate: `${getBangkokMonthString()}-28`,
    monthlyPriceThb: '4000',
    paymentStatus: 'paid' as 'paid' | 'pending',
  }));

  // Settlements
  const [settleForm, setSettleForm] = useState({
    partnerName: '',
    amountPaidThb: '',
    paymentReference: '',
    notes: '',
  });

  const pushToast = useCallback((kind: 'success' | 'error', message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const checkAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const status = await apiFetch<{
        hasEnvPassword: boolean;
        hasBootstrappedPassword: boolean;
        canBootstrap: boolean;
        hasR2Upload?: boolean;
        authenticated: boolean;
      }>('/api/admin/auth-status', { bearerToken: adminToken });
      setHasEnvPassword(status.hasEnvPassword);
      setCanBootstrap(status.canBootstrap);
      setHasR2Upload(Boolean(status.hasR2Upload));
      setAuthenticated(status.authenticated);
    } catch {
      setAuthenticated(false);
    } finally {
      setAuthLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  const loadDashboard = useCallback(
    async (monthOverride?: string) => {
      const targetMonth = monthOverride || reportMonth;
      try {
        const [ov, rep] = await Promise.all([
          apiFetch<AdminOverview>('/api/admin/overview', { bearerToken: adminToken }),
          apiFetch<{ month: string; rows: MonthlyReportRow[] }>(
            `/api/admin/reports/monthly?month=${encodeURIComponent(targetMonth)}`,
            { bearerToken: adminToken }
          ),
        ]);
        setOverview(ov);
        setReportRows(rep.rows);

        const qMap: Record<string, { rate: string; fee: string; isActive: boolean }> = {};
        for (const q of ov.quotes) {
          qMap[q.id] = {
            rate: String(q.rateThbPerUnit),
            fee: String(q.fixedFeeSource),
            isActive: q.isActive,
          };
        }
        setQuoteEdits(qMap);

        const oMap: Record<
          string,
          { rate: string; fee: string; commission: string; url: string; isActive: boolean }
        > = {};
        for (const o of ov.offers) {
          oMap[o.id] = {
            rate: String(o.rateThbPerUnit),
            fee: String(o.fixedFeeSource),
            commission: String(o.commissionValue),
            url: o.affiliateUrl,
            isActive: o.isActive,
          };
        }
        setOfferEdits(oMap);

        if (ov.branches.length > 0) {
          setNewCoupon((c) => (c.branchId ? c : { ...c, branchId: ov.branches[0].id }));
          setNewSponsor((s) => (s.branchId ? s : { ...s, branchId: ov.branches[0].id }));
          setNewQuote((q) => (q.branchId ? q : { ...q, branchId: ov.branches[0].id }));
        }
        if (rep.rows.length > 0) {
          setSettleForm((f) => (f.partnerName ? f : { ...f, partnerName: rep.rows[0].partnerName }));
        }
      } catch (err) {
        const status = (err as { status?: number })?.status;
        if (status === 401 || status === 403) {
          setAuthenticated(false);
          setOverview(null);
        } else {
          pushToast('error', err instanceof Error ? err.message : 'Failed to load dashboard data.');
        }
      }
    },
    [adminToken, reportMonth, pushToast]
  );

  useEffect(() => {
    if (authenticated) {
      loadDashboard();
    }
  }, [authenticated, loadDashboard]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const endpoint = canBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await apiFetch<{ ok: boolean; token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ password: passwordInput }),
      });
      setAdminToken(res.token);
      setPasswordInput('');
      setCanBootstrap(false);
      setAuthenticated(true);
      pushToast('success', canBootstrap ? 'Admin password configured & signed in.' : 'Signed in to Owner Console.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/admin/logout', { method: 'POST', bearerToken: adminToken });
    } catch {
      // ignore
    }
    setAdminToken(null);
    setAuthenticated(false);
    setOverview(null);
  }

  async function handleDbSync() {
    setBusyAction('db-sync');
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/admin/db-sync', {
        method: 'POST',
        bearerToken: adminToken,
      });
      pushToast('success', res.message || 'Database schema verified.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'DB sync failed.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSyncFx() {
    setBusyAction('fx-sync');
    try {
      const res = await apiFetch<{ staleReason?: string | null }>('/api/admin/reference-rates/refresh', {
        method: 'POST',
        bearerToken: adminToken,
      });
      if (res.staleReason) {
        pushToast('error', `FX fallback active: ${res.staleReason}`);
      } else {
        pushToast('success', 'ExchangeRate-API reference rates refreshed and cached.');
      }
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'FX sync failed.');
    } finally {
      setBusyAction(null);
    }
  }

  // ==================== BRANCH DRAWER & IMAGE UPLOAD ====================

  function openNewBranchDrawer() {
    setBranchDraft({ ...EMPTY_BRANCH_DRAFT });
    setUploadStats(null);
    setDrawerOpen(true);
  }

  function openEditBranchDrawer(b: AdminBranch) {
    setBranchDraft({
      id: b.id,
      name: b.name,
      branchName: b.branchName,
      city: b.city,
      area: b.area,
      address: b.address,
      lat: String(b.lat),
      lng: String(b.lng),
      hoursText: b.hoursText,
      phone: b.phone,
      whatsappNumber: b.whatsappNumber,
      lineId: b.lineId,
      cashierPin: b.cashierPin || '',
      photoUrl: b.photoUrl,
      visitFeeThb: String(b.visitFeeThb),
      feeRuleWithBooking:
        b.feeRuleWithBooking === 'stack_both' ? 'stack_both' : 'one_physical_visit_fee',
      mapVerified: b.mapVerified,
      couponEnabled: b.couponEnabled,
      bookingEnabled: b.bookingEnabled,
      isPublished: b.isPublished,
    });
    setUploadStats(null);
    setDrawerOpen(true);
  }

  async function processAndUploadFile(file: File) {
    setUploadingImage(true);
    setUploadStats('Compressing to < 70 KB WebP...');
    try {
      const optimized = await optimizeShopImageToWebp(file);
      setUploadStats(`${optimized.summary} (${optimized.width}×${optimized.height}px) — uploading...`);

      const formData = new FormData();
      formData.append('file', optimized.file);

      const res = await apiFetch<{
        ok: boolean;
        url: string;
        bytes: number;
      }>('/api/admin/upload', {
        method: 'POST',
        bearerToken: adminToken,
        body: formData,
      });

      setBranchDraft((prev) => ({ ...prev, photoUrl: res.url }));
      setUploadStats(`${optimized.summary} · Uploaded (${formatBytes(res.bytes)})`);
      pushToast('success', `Uploaded optimized WebP (${optimized.summary}).`);
    } catch (err) {
      setUploadStats(null);
      pushToast('error', err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSaveBranch(e: React.FormEvent) {
    e.preventDefault();
    setSavingBranch(true);
    try {
      const payload = {
        name: branchDraft.name,
        branchName: branchDraft.branchName,
        city: branchDraft.city,
        area: branchDraft.area,
        address: branchDraft.address,
        lat: Number(branchDraft.lat),
        lng: Number(branchDraft.lng),
        hoursText: branchDraft.hoursText,
        phone: branchDraft.phone,
        whatsappNumber: branchDraft.whatsappNumber,
        lineId: branchDraft.lineId,
        cashierPin: branchDraft.cashierPin,
        photoUrl: branchDraft.photoUrl,
        visitFeeThb: Number(branchDraft.visitFeeThb || 150),
        feeRuleWithBooking: branchDraft.feeRuleWithBooking,
        mapVerified: branchDraft.mapVerified,
        couponEnabled: branchDraft.couponEnabled,
        bookingEnabled: branchDraft.bookingEnabled,
        isPublished: branchDraft.isPublished,
      };

      if (branchDraft.id) {
        await apiFetch(`/api/admin/branches/${encodeURIComponent(branchDraft.id)}`, {
          method: 'PUT',
          bearerToken: adminToken,
          body: JSON.stringify(payload),
        });
        pushToast('success', `Updated ${branchDraft.name} — ${branchDraft.branchName}.`);
      } else {
        await apiFetch('/api/admin/branches', {
          method: 'POST',
          bearerToken: adminToken,
          body: JSON.stringify(payload),
        });
        pushToast('success', `Created ${branchDraft.name} — ${branchDraft.branchName}.`);
      }
      setDrawerOpen(false);
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not save branch.');
    } finally {
      setSavingBranch(false);
    }
  }

  async function handleDeleteBranch(b: AdminBranch) {
    try {
      await apiFetch(`/api/admin/branches/${encodeURIComponent(b.id)}`, {
        method: 'DELETE',
        bearerToken: adminToken,
      });
      pushToast('success', `Removed ${b.name} — ${b.branchName}.`);
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  async function handleToggleBranchPublish(b: AdminBranch) {
    try {
      await apiFetch(`/api/admin/branches/${encodeURIComponent(b.id)}`, {
        method: 'PUT',
        bearerToken: adminToken,
        body: JSON.stringify({ isPublished: !b.isPublished }),
      });
      pushToast('success', !b.isPublished ? 'Branch published.' : 'Branch moved to draft.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Status update failed.');
    }
  }

  // ==================== QUOTES ====================

  async function handleSaveQuoteRow(id: string) {
    const edit = quoteEdits[id];
    if (!edit) return;
    try {
      await apiFetch(`/api/admin/quotes/${encodeURIComponent(id)}`, {
        method: 'PUT',
        bearerToken: adminToken,
        body: JSON.stringify({
          rateThbPerUnit: Number(edit.rate),
          fixedFeeSource: Number(edit.fee || 0),
          isActive: edit.isActive,
        }),
      });
      pushToast('success', 'Cash quote updated.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update quote.');
    }
  }

  async function handleDeleteQuote(id: string) {
    try {
      await apiFetch(`/api/admin/quotes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        bearerToken: adminToken,
      });
      pushToast('success', 'Cash quote deleted.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to delete quote.');
    }
  }

  async function handleAddQuote(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/quotes', {
        method: 'POST',
        bearerToken: adminToken,
        body: JSON.stringify({
          providerType: newQuote.providerType,
          branchId: newQuote.providerType === 'shop' && newQuote.branchId ? newQuote.branchId : null,
          providerName: newQuote.providerName,
          currency: newQuote.currency,
          rateThbPerUnit: Number(newQuote.rateThbPerUnit),
          fixedFeeSource: Number(newQuote.fixedFeeSource || 0),
        }),
      });
      setNewQuote((q) => ({ ...q, providerName: '' }));
      pushToast('success', 'New cash quote added.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to add quote.');
    }
  }

  // ==================== COUPONS ====================

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    try {
      const days = Math.max(1, Number(newCoupon.expiryDays || 30));
      await apiFetch('/api/admin/coupons', {
        method: 'POST',
        bearerToken: adminToken,
        body: JSON.stringify({
          branchId: newCoupon.branchId,
          title: newCoupon.title,
          benefitText: newCoupon.benefitText,
          commissionThb: Number(newCoupon.commissionThb || 0),
          expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(),
        }),
      });
      setNewCoupon((c) => ({ ...c, title: '', benefitText: '' }));
      pushToast('success', 'Coupon campaign created.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to create coupon.');
    }
  }

  async function handleToggleCoupon(id: string, nextActive: boolean) {
    try {
      await apiFetch(`/api/admin/coupons/${encodeURIComponent(id)}`, {
        method: 'PUT',
        bearerToken: adminToken,
        body: JSON.stringify({ isActive: nextActive }),
      });
      pushToast('success', nextActive ? 'Coupon activated.' : 'Coupon paused.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update coupon.');
    }
  }

  // ==================== BOOKINGS ====================

  async function handleConfirmBooking(b: AdminBooking) {
    const input = lockInputs[b.id];
    const rate = Number(input?.rate);
    const amount = Number(input?.amount || b.amount);
    if (!Number.isFinite(rate) || rate <= 0) {
      pushToast('error', 'Enter a positive confirmed THB rate first.');
      return;
    }
    try {
      await apiFetch(`/api/admin/bookings/${encodeURIComponent(b.id)}/confirm`, {
        method: 'POST',
        bearerToken: adminToken,
        body: JSON.stringify({ confirmedRate: rate, confirmedAmount: amount }),
      });
      pushToast('success', `Rate locked at ฿${rate.toFixed(4)} for ${b.bookingRef}.`);
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to confirm booking.');
    }
  }

  async function handleBookingTransition(id: string, action: 'visit' | 'cancel') {
    try {
      await apiFetch(`/api/admin/bookings/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
        bearerToken: adminToken,
      });
      pushToast('success', action === 'visit' ? 'Marked visited & commission recorded.' : 'Booking cancelled.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Booking action failed.');
    }
  }

  async function copyBookingDetails(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      pushToast('success', 'Booking details copied to clipboard.');
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      pushToast('error', 'Clipboard access blocked.');
    }
  }

  // ==================== AFFILIATES ====================

  async function handleAddOffer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/offers', {
        method: 'POST',
        bearerToken: adminToken,
        body: JSON.stringify({
          providerName: newOffer.providerName,
          currency: newOffer.currency,
          transferRoute: newOffer.transferRoute,
          rateThbPerUnit: Number(newOffer.rateThbPerUnit),
          fixedFeeSource: Number(newOffer.fixedFeeSource || 0),
          commissionValue: Number(newOffer.commissionValue || 0),
          affiliateUrl: newOffer.affiliateUrl,
        }),
      });
      setNewOffer((o) => ({ ...o, providerName: '' }));
      pushToast('success', 'Online partner offer added.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to add offer.');
    }
  }

  async function handleSaveOfferRow(id: string) {
    const edit = offerEdits[id];
    if (!edit) return;
    try {
      await apiFetch(`/api/admin/offers/${encodeURIComponent(id)}`, {
        method: 'PUT',
        bearerToken: adminToken,
        body: JSON.stringify({
          rateThbPerUnit: Number(edit.rate),
          fixedFeeSource: Number(edit.fee || 0),
          commissionValue: Number(edit.commission || 0),
          affiliateUrl: edit.url,
          isActive: edit.isActive,
        }),
      });
      pushToast('success', 'Online offer updated.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update offer.');
    }
  }

  async function handleDeleteOffer(id: string) {
    try {
      await apiFetch(`/api/admin/offers/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        bearerToken: adminToken,
      });
      pushToast('success', 'Online offer deleted.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to delete offer.');
    }
  }

  async function handleReconcileReferral(id: string) {
    try {
      await apiFetch(`/api/admin/referrals/${encodeURIComponent(id)}/reconcile`, {
        method: 'POST',
        bearerToken: adminToken,
        body: JSON.stringify({
          partnerReference: reconRefMap[id] || '',
          earnedCommissionThb: Number(reconCommMap[id] || 200),
          status: 'converted',
        }),
      });
      pushToast('success', 'Referral conversion reconciled.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Reconciliation failed.');
    }
  }

  // ==================== SPONSORSHIPS ====================

  async function handleCreateSponsorship(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/sponsorships', {
        method: 'POST',
        bearerToken: adminToken,
        body: JSON.stringify({
          branchId: newSponsor.branchId,
          placementArea: newSponsor.placementArea,
          startDate: newSponsor.startDate,
          endDate: newSponsor.endDate,
          monthlyPriceThb: Number(newSponsor.monthlyPriceThb || 0),
          paymentStatus: newSponsor.paymentStatus,
        }),
      });
      pushToast('success', 'Featured listing sponsorship added.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to add sponsorship.');
    }
  }

  async function handleUpdateSponsorship(id: string, patch: { paymentStatus?: string; isActive?: boolean }) {
    try {
      await apiFetch(`/api/admin/sponsorships/${encodeURIComponent(id)}`, {
        method: 'PUT',
        bearerToken: adminToken,
        body: JSON.stringify(patch),
      });
      pushToast('success', 'Sponsorship updated.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Failed to update sponsorship.');
    }
  }

  async function handleDeleteSponsorship(id: string) {
    try {
      await apiFetch(`/api/admin/sponsorships/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        bearerToken: adminToken,
      });
      pushToast('success', 'Sponsorship removed.');
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  }

  // ==================== REPORTS & SETTLEMENTS ====================

  async function handleDownloadCsv() {
    try {
      const csv = await apiFetch<string>(
        `/api/admin/reports/monthly?month=${encodeURIComponent(reportMonth)}&format=csv`,
        { bearerToken: adminToken }
      );
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `thaiexchangeguide-report-${reportMonth}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('success', `Exported CSV for ${reportMonth}.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'CSV export failed.');
    }
  }

  async function handleRecordSettlement(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/settlements', {
        method: 'POST',
        bearerToken: adminToken,
        body: JSON.stringify({
          partnerName: settleForm.partnerName,
          periodMonthBkk: reportMonth,
          amountPaidThb: Number(settleForm.amountPaidThb),
          paymentReference: settleForm.paymentReference,
          notes: settleForm.notes,
        }),
      });
      setSettleForm((f) => ({ ...f, amountPaidThb: '', paymentReference: '', notes: '' }));
      pushToast('success', `Recorded settlement for ${settleForm.partnerName}.`);
      await loadDashboard();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Settlement failed.');
    }
  }

  // Filtered lists
  const filteredBranches = useMemo(() => {
    if (!overview) return [];
    const q = shopQuery.trim().toLowerCase();
    return overview.branches.filter((b) => {
      if (shopAreaFilter !== 'All' && b.area !== shopAreaFilter) return false;
      if (!q) return true;
      return `${b.name} ${b.branchName} ${b.area} ${b.address}`.toLowerCase().includes(q);
    });
  }, [overview, shopQuery, shopAreaFilter]);

  const filteredBookings = useMemo(() => {
    if (!overview) return [];
    if (bookingFilter === 'All') return overview.bookings;
    return overview.bookings.filter((b) => b.status === bookingFilter);
  }, [overview, bookingFilter]);

  // ==================== RENDER AUTH GATE ====================

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF8F1] dark:bg-[#0B1512] flex items-center justify-center p-6">
        <div className="w-full max-w-md h-48 rounded-2xl bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#FAF8F1] dark:bg-[#0B1512] text-[#172722] dark:text-[#F3EFE3] flex flex-col justify-between p-4 sm:p-6 transition-colors">
        <header className="max-w-md w-full mx-auto pt-4 flex items-center justify-between gap-3">
          <a href="/" className="font-bold text-lg text-[#06483B] dark:text-[#7AE4BF] tracking-tight">
            Thai Exchange Guide
          </a>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-[#06483B] dark:text-[#F3EFE3] cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#FFC653]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <a href="/" className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] hover:underline">
              Back to traveler site
            </a>
          </div>
        </header>

        <main className="max-w-md w-full mx-auto my-8 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-6 sm:p-8 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] flex items-center justify-center mb-4">
            <Lock className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-[#06483B] dark:text-[#7AE4BF]">
            {canBootstrap ? 'Set preview owner password' : 'Owner admin sign in'}
          </h1>
          <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0] mt-1.5">
            {canBootstrap
              ? 'ADMIN_PASSWORD is not set in local preview. Set an owner password once to unlock the control center.'
              : hasEnvPassword
                ? 'Enter your owner password to manage shops, rates, R2 photos, bookings, and monthly reports.'
                : 'Enter your owner password to unlock the control center.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1.5"
              >
                {canBootstrap ? 'Create owner password (min 6 chars)' : 'Owner password'}
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete={canBootstrap ? 'new-password' : 'current-password'}
                required
                minLength={canBootstrap ? 6 : 1}
                autoFocus
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[48px] px-4 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-base text-[#172722] dark:text-[#F3EFE3] focus:outline-none focus:ring-2 focus:ring-[#06483B] dark:focus:ring-[#7AE4BF]"
              />
            </div>

            {authError && (
              <p className="text-sm font-medium text-[#B42318] dark:text-[#FCA5A5]" role="alert">
                {authError}
              </p>
            )}

            <TactileButton type="submit" variant="primary" fullWidth disabled={authSubmitting}>
              {authSubmitting
                ? 'Verifying...'
                : canBootstrap
                  ? 'Save password & enter console'
                  : 'Sign in to Owner Console'}
            </TactileButton>
          </form>
        </main>

        <footer className="max-w-md w-full mx-auto pb-4 text-center text-xs text-[#4C5D57] dark:text-[#98AEA6]">
          Protected by cryptographic hash verification and HttpOnly HMAC-SHA256 session cookies.
        </footer>
      </div>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === tab)!;

  return (
    <div className="min-h-screen bg-[#FAF8F1] dark:bg-[#0B1512] text-[#172722] dark:text-[#F3EFE3] flex transition-colors">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#172722]/45 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Deep Jade Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-[#06483B] dark:bg-[#092922] text-[#FAF8F1] border-r border-transparent dark:border-[#1E3A32] flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-[#0B5E4E] dark:border-[#1E3A32] flex items-center justify-between">
          <div>
            <a href="/" className="font-bold text-base tracking-tight text-[#FAF8F1] block">
              Thai Exchange Guide
            </a>
            <span className="text-[11px] text-[#BBD6CD]">Owner Control Center</span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#FAF8F1] hover:bg-[#0B5E4E] cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Admin sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-left whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#FFC653] text-[#172722]'
                    : 'text-[#E3EFEA] hover:bg-[#0B5E4E] dark:hover:bg-[#134237]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#0B5E4E] dark:border-[#1E3A32] space-y-1.5">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-medium text-[#CBE0D8] hover:bg-[#0B5E4E] dark:hover:bg-[#134237]"
          >
            <span>Open traveler site</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <a
            href="/partner"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-medium text-[#CBE0D8] hover:bg-[#0B5E4E] dark:hover:bg-[#134237]"
          >
            <span>Cashier PIN portal</span>
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#FFC653] hover:bg-[#0B5E4E] dark:hover:bg-[#134237] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Glass Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-[#FAF8F1]/85 dark:bg-[#0B1512]/85 backdrop-blur-md border-b border-[#E2DCCB] dark:border-[#243D35] px-4 sm:px-6 flex items-center justify-between gap-3 transition-colors">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-[#06483B] dark:text-[#7AE4BF] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold text-[#06483B] dark:text-[#7AE4BF] truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-[#06483B] dark:text-[#F3EFE3] hover:bg-[#F1EDE0] dark:hover:bg-[#223B33] inline-flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[#FFC653]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={handleDbSync}
              disabled={busyAction === 'db-sync'}
              className="hidden sm:inline-flex items-center min-h-[38px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-xs font-semibold text-[#06483B] dark:text-[#F3EFE3] hover:bg-[#F1EDE0] dark:hover:bg-[#223B33] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'db-sync' ? 'Syncing DB...' : 'Initialize/Sync DB'}
            </button>
            <button
              type="button"
              onClick={handleSyncFx}
              disabled={busyAction === 'fx-sync'}
              className="min-h-[38px] px-3 rounded-xl bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] text-xs font-semibold hover:bg-[#095949] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${busyAction === 'fx-sync' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Sync FX Rates</span>
            </button>
          </div>
        </header>

        {/* Toast Notifications */}
        {toasts.length > 0 && (
          <div
            className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none"
            aria-live="polite"
          >
            {toasts.map((t) => (
              <div
                key={t.id}
                className={`pointer-events-auto rounded-xl border px-4 py-3 text-sm font-medium shadow-md flex items-center justify-between gap-3 ${
                  t.kind === 'success'
                    ? 'bg-white dark:bg-[#12211D] border-[#06483B]/30 dark:border-[#7AE4BF]/40 text-[#06483B] dark:text-[#7AE4BF]'
                    : 'bg-[#FFF5F5] dark:bg-[#2E1414] border-[#B42318]/40 dark:border-[#F87171]/40 text-[#B42318] dark:text-[#FCA5A5]'
                }`}
              >
                <span>{t.message}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                  className="text-xs opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Tab Workspaces */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {!overview ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-32 rounded-2xl bg-[#F1EDE0] dark:bg-[#182B25] animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {/* TAB 1: OVERVIEW */}
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
                    <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0]">Active shops</p>
                      <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF] tabular-nums">
                        {overview.kpis.activeShops}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                        of {overview.branches.length} total branches
                      </p>
                    </div>

                    <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0]">Coupons active / redeemed</p>
                      <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF] tabular-nums">
                        {overview.kpis.activeCoupons} / {overview.kpis.totalRedemptions}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">Verified cashier scans</p>
                    </div>

                    <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0]">Pending bookings</p>
                      <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF] tabular-nums">
                        {overview.kpis.pendingBookings}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">Awaiting rate lock</p>
                    </div>

                    <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0]">Affiliate clicks</p>
                      <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF] tabular-nums">
                        {overview.kpis.affiliateClicks}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">Online transfer outbound</p>
                    </div>

                    <div className="col-span-2 lg:col-span-1 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5">
                      <p className="text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0]">Commission due (month)</p>
                      <p className="mt-2 text-2xl sm:text-3xl font-bold text-[#06483B] dark:text-[#7AE4BF] tabular-nums">
                        {formatThb(overview.kpis.monthlyCommissionDueThb)}
                      </p>
                      <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">{reportMonth} (ICT)</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <section className="lg:col-span-7 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                      <div className="flex items-center justify-between gap-3 mb-4">
                        <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3] flex items-center gap-2">
                          <Activity className="w-4 h-4 text-[#06483B] dark:text-[#7AE4BF]" aria-hidden="true" />
                          <span>Recent platform activity</span>
                        </h2>
                        <button
                          type="button"
                          onClick={() => loadDashboard()}
                          className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] hover:underline cursor-pointer"
                        >
                          Refresh
                        </button>
                      </div>

                      {overview.activity.length === 0 ? (
                        <p className="text-sm text-[#4C5D57] dark:text-[#B5C7C0]">No recent bookings, redemptions, or clicks yet.</p>
                      ) : (
                        <div className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                          {overview.activity.map((item) => (
                            <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#172722] dark:text-[#F3EFE3] truncate">
                                  {item.title}
                                </p>
                                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] truncate mt-0.5">{item.subtitle}</p>
                              </div>
                              <span className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] tabular-nums whitespace-nowrap shrink-0">
                                {formatBangkokDateTime(item.at)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    <section className="lg:col-span-5 bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6 space-y-4">
                      <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">Quick actions</h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <TactileButton
                          type="button"
                          variant="primary"
                          onClick={() => {
                            setTab('shops');
                            openNewBranchDrawer();
                          }}
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>Add shop branch</span>
                        </TactileButton>
                        <TactileButton
                          type="button"
                          variant="secondary"
                          onClick={() => setTab('rates')}
                        >
                          <span>Update cash rates</span>
                        </TactileButton>
                        <TactileButton
                          type="button"
                          variant="outline"
                          onClick={() => setTab('bookings')}
                        >
                          <span>Review bookings ({overview.kpis.pendingBookings})</span>
                        </TactileButton>
                        <TactileButton
                          type="button"
                          variant="outline"
                          onClick={() => setTab('reports')}
                        >
                          <span>Monthly ledger</span>
                        </TactileButton>
                      </div>

                      <div className="pt-3 border-t border-[#E2DCCB] dark:border-[#243D35]">
                        <p className="text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-2">
                          ExchangeRate-API snapshot
                        </p>
                        <div className="grid grid-cols-5 gap-2">
                          {overview.referenceRates.map((r) => (
                            <div
                              key={r.currency}
                              className="p-2 rounded-xl bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#243D35] text-center"
                            >
                              <p className="text-[11px] font-bold text-[#06483B] dark:text-[#7AE4BF]">{r.currency}</p>
                              <p className="text-xs font-mono font-semibold text-[#172722] dark:text-[#F3EFE3] tabular-nums mt-0.5">
                                {Number(r.rate_thb_per_unit).toFixed(2)}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>
                  </div>
                </div>
              )}

              {/* TAB 2: SHOPS & BRANCHES */}
              {tab === 'shops' && (
                <div className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      <div className="relative flex-1 min-w-[200px] max-w-sm">
                        <Search
                          className="w-4 h-4 text-[#4C5D57] dark:text-[#B5C7C0] absolute left-3.5 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <input
                          type="search"
                          placeholder="Search shops, branches, areas..."
                          value={shopQuery}
                          onChange={(e) => setShopQuery(e.target.value)}
                          className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] placeholder:text-[#4C5D57]/70 dark:placeholder:text-[#B5C7C0]/60 text-sm"
                        />
                      </div>
                      <select
                        value={shopAreaFilter}
                        onChange={(e) => setShopAreaFilter(e.target.value)}
                        aria-label="Filter branches by area"
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-sm font-semibold text-[#06483B] dark:text-[#F3EFE3]"
                      >
                        <option value="All">All areas</option>
                        {SUPPORTED_AREAS.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                    </div>

                    <TactileButton type="button" variant="primary" onClick={openNewBranchDrawer}>
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Add branch</span>
                    </TactileButton>
                  </div>

                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0] bg-[#FAF8F1] dark:bg-[#182B25]">
                          <th className="py-3 px-4 font-semibold">Shop &amp; Branch</th>
                          <th className="py-3 px-4 font-semibold">Area</th>
                          <th className="py-3 px-4 font-semibold">Cashier PIN</th>
                          <th className="py-3 px-4 font-semibold">Visit Fee</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                        {filteredBranches.map((b) => (
                          <tr key={b.id} className="hover:bg-[#FAF8F1]/60 dark:hover:bg-[#182B25]/70">
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <div className="w-12 h-9 rounded-lg overflow-hidden shrink-0 border border-[#E2DCCB] dark:border-[#2D4B41]">
                                  <BranchPhoto
                                    src={b.photoUrl}
                                    alt={b.name}
                                    title={b.name}
                                    className="w-full h-full"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#172722] dark:text-[#F3EFE3]">
                                    {b.name} — {b.branchName}
                                  </p>
                                  <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] truncate max-w-xs">{b.address}</p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-[#4C5D57] dark:text-[#B5C7C0]">{b.area}</td>
                            <td className="py-3 px-4 font-mono text-xs tabular-nums">
                              {b.cashierPin ? (
                                <span className="text-[#06483B] dark:text-[#7AE4BF] font-semibold">
                                  •••• Configured
                                </span>
                              ) : (
                                <span className="text-[#B42318] dark:text-[#FCA5A5]">Unset</span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-[#172722] dark:text-[#F3EFE3]">
                              {formatThb(b.visitFeeThb)}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => handleToggleBranchPublish(b)}
                                className={`text-xs font-semibold underline cursor-pointer ${
                                  b.isPublished ? 'text-[#06483B] dark:text-[#7AE4BF]' : 'text-[#4C5D57] dark:text-[#B5C7C0]'
                                }`}
                              >
                                {b.isPublished ? 'Published' : 'Draft'}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => openEditBranchDrawer(b)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] hover:underline cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBranch(b)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#B42318] dark:text-[#FCA5A5] hover:underline cursor-pointer"
                                  aria-label={`Delete ${b.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                </div>
              )}

              {/* TAB 3: RATES MANAGEMENT */}
              {tab === 'rates' && (
                <div className="space-y-6">
                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">
                          ExchangeRate-API reference board (THB inverted)
                        </h2>
                        <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
                          Cached in Turso until the provider’s next update window.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleSyncFx}
                        className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] underline cursor-pointer"
                      >
                        Force sync now
                      </button>
                    </div>
                    <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
                      {overview.referenceRates.map((r) => (
                        <div key={r.currency} className="p-3.5 rounded-xl bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#243D35]">
                          <p className="font-bold text-sm text-[#06483B] dark:text-[#7AE4BF]">{r.currency}</p>
                          <p className="font-mono text-lg font-bold text-[#172722] dark:text-[#F3EFE3] tabular-nums mt-0.5">
                            ฿{Number(r.rate_thb_per_unit).toFixed(4)}
                          </p>
                          <p className="text-[11px] text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                            {r.is_stale ? 'Stale fallback' : 'Fresh'} · {formatBangkokDateTime(r.fetched_at)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">Add bank or shop cash quote</h2>
                    <form onSubmit={handleAddQuote} className="mt-3 grid grid-cols-1 sm:grid-cols-6 gap-3">
                      <input
                        required
                        placeholder="Provider display name"
                        value={newQuote.providerName}
                        onChange={(e) => setNewQuote({ ...newQuote, providerName: e.target.value })}
                        className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      />
                      <select
                        value={newQuote.providerType}
                        onChange={(e) =>
                          setNewQuote({ ...newQuote, providerType: e.target.value as 'shop' | 'bank' })
                        }
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      >
                        <option value="shop">Local shop</option>
                        <option value="bank">Bank counter</option>
                      </select>
                      <select
                        value={newQuote.branchId}
                        disabled={newQuote.providerType === 'bank'}
                        onChange={(e) => setNewQuote({ ...newQuote, branchId: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm disabled:opacity-50"
                      >
                        <option value="">No branch link</option>
                        {overview.branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} — {b.branchName}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newQuote.currency}
                        onChange={(e) => setNewQuote({ ...newQuote, currency: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm font-semibold"
                      >
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        type="number"
                        step="0.0001"
                        placeholder="Rate THB"
                        value={newQuote.rateThbPerUnit}
                        onChange={(e) => setNewQuote({ ...newQuote, rateThbPerUnit: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                      />
                      <div className="sm:col-span-6 flex items-center gap-3">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Fixed fee (source currency)"
                          value={newQuote.fixedFeeSource}
                          onChange={(e) => setNewQuote({ ...newQuote, fixedFeeSource: e.target.value })}
                          className="w-48 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                        />
                        <TactileButton type="submit" variant="primary">
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>Add cash quote</span>
                        </TactileButton>
                      </div>
                    </form>
                  </section>

                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-x-auto">
                    <div className="p-5 border-b border-[#E2DCCB] dark:border-[#243D35]">
                      <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">
                        Inline cash rates editor ({overview.quotes.length})
                      </h2>
                    </div>
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0] bg-[#FAF8F1] dark:bg-[#182B25]">
                          <th className="py-3 px-4 font-semibold">Provider</th>
                          <th className="py-3 px-4 font-semibold">Type</th>
                          <th className="py-3 px-4 font-semibold">Currency</th>
                          <th className="py-3 px-4 font-semibold">THB per 1 unit</th>
                          <th className="py-3 px-4 font-semibold">Fee (src)</th>
                          <th className="py-3 px-4 font-semibold">Active</th>
                          <th className="py-3 px-4 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                        {overview.quotes.map((q) => {
                          const edit = quoteEdits[q.id] || {
                            rate: String(q.rateThbPerUnit),
                            fee: String(q.fixedFeeSource),
                            isActive: q.isActive,
                          };
                          return (
                            <tr key={q.id}>
                              <td className="py-2.5 px-4 font-semibold text-[#172722] dark:text-[#F3EFE3]">
                                {q.providerName}
                              </td>
                              <td className="py-2.5 px-4 text-xs uppercase text-[#4C5D57] dark:text-[#B5C7C0]">
                                {q.providerType}
                              </td>
                              <td className="py-2.5 px-4 font-bold text-[#06483B] dark:text-[#7AE4BF]">{q.currency}</td>
                              <td className="py-2.5 px-4">
                                <input
                                  type="number"
                                  step="0.0001"
                                  value={edit.rate}
                                  onChange={(e) =>
                                    setQuoteEdits({
                                      ...quoteEdits,
                                      [q.id]: { ...edit, rate: e.target.value },
                                    })
                                  }
                                  className="w-28 min-h-[36px] px-2.5 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm tabular-nums"
                                />
                              </td>
                              <td className="py-2.5 px-4">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={edit.fee}
                                  onChange={(e) =>
                                    setQuoteEdits({
                                      ...quoteEdits,
                                      [q.id]: { ...edit, fee: e.target.value },
                                    })
                                  }
                                  className="w-20 min-h-[36px] px-2.5 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm tabular-nums"
                                />
                              </td>
                              <td className="py-2.5 px-4">
                                <input
                                  type="checkbox"
                                  checked={edit.isActive}
                                  onChange={(e) =>
                                    setQuoteEdits({
                                      ...quoteEdits,
                                      [q.id]: { ...edit, isActive: e.target.checked },
                                    })
                                  }
                                  className="w-4 h-4 accent-[#06483B]"
                                  aria-label={`Active status for ${q.providerName}`}
                                />
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveQuoteRow(q.id)}
                                    className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] underline cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteQuote(q.id)}
                                    className="text-xs font-semibold text-[#B42318] dark:text-[#FCA5A5] hover:underline cursor-pointer"
                                    aria-label={`Delete quote ${q.providerName}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </section>
                </div>
              )}

              {/* TAB 4: COUPONS & REDEMPTIONS */}
              {tab === 'coupons' && (
                <div className="space-y-6">
                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">Create branch coupon</h2>
                    <form onSubmit={handleCreateCoupon} className="mt-3 grid grid-cols-1 sm:grid-cols-5 gap-3">
                      <select
                        value={newCoupon.branchId}
                        onChange={(e) => setNewCoupon({ ...newCoupon, branchId: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      >
                        {overview.branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} — {b.branchName}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        placeholder="Campaign title"
                        value={newCoupon.title}
                        onChange={(e) => setNewCoupon({ ...newCoupon, title: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      />
                      <input
                        required
                        placeholder="Traveler benefit (e.g. +0.05 THB/USD)"
                        value={newCoupon.benefitText}
                        onChange={(e) => setNewCoupon({ ...newCoupon, benefitText: e.target.value })}
                        className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      />
                      <div className="flex gap-2">
                        <input
                          required
                          type="number"
                          placeholder="Fee THB"
                          value={newCoupon.commissionThb}
                          onChange={(e) => setNewCoupon({ ...newCoupon, commissionThb: e.target.value })}
                          className="w-24 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                        />
                        <TactileButton type="submit" variant="primary" className="flex-1">
                          Create
                        </TactileButton>
                      </div>
                    </form>
                  </section>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-x-auto">
                      <div className="p-5 border-b border-[#E2DCCB] dark:border-[#243D35]">
                        <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">
                          Campaigns ({overview.coupons.length})
                        </h2>
                      </div>
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0] bg-[#FAF8F1] dark:bg-[#182B25]">
                            <th className="py-2.5 px-4">Branch &amp; Benefit</th>
                            <th className="py-2.5 px-4">Claimed / Redeemed</th>
                            <th className="py-2.5 px-4">Fee</th>
                            <th className="py-2.5 px-4 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                          {overview.coupons.map((c) => (
                            <tr key={c.id}>
                              <td className="py-3 px-4">
                                <p className="font-semibold text-[#172722] dark:text-[#F3EFE3]">{c.branchLabel}</p>
                                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0]">{c.benefitText}</p>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums text-xs">
                                {c.claimedCount} / {c.redeemedCount}
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums">
                                {formatThb(c.commissionThb)}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleToggleCoupon(c.id, !c.isActive)}
                                  className={`text-xs font-semibold underline cursor-pointer ${
                                    c.isActive ? 'text-[#06483B] dark:text-[#7AE4BF]' : 'text-[#4C5D57] dark:text-[#B5C7C0]'
                                  }`}
                                >
                                  {c.isActive ? 'Active' : 'Paused'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>

                    <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-x-auto">
                      <div className="p-5 border-b border-[#E2DCCB] dark:border-[#243D35]">
                        <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">
                          Redemption audit log ({overview.redemptions.length})
                        </h2>
                      </div>
                      {overview.redemptions.length === 0 ? (
                        <p className="p-5 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">No coupons have been redeemed by cashiers yet.</p>
                      ) : (
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0] bg-[#FAF8F1] dark:bg-[#182B25]">
                              <th className="py-2.5 px-4">Code</th>
                              <th className="py-2.5 px-4">Branch</th>
                              <th className="py-2.5 px-4">Commission</th>
                              <th className="py-2.5 px-4 text-right">Redeemed (ICT)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                            {overview.redemptions.map((r) => (
                              <tr key={r.id}>
                                <td className="py-3 px-4 font-mono text-xs font-bold text-[#06483B] dark:text-[#7AE4BF]">
                                  {r.code}
                                </td>
                                <td className="py-3 px-4 text-xs text-[#172722] dark:text-[#F3EFE3]">{r.branchLabel}</td>
                                <td className="py-3 px-4 font-mono tabular-nums text-xs">
                                  {formatThb(r.commissionThb)}
                                </td>
                                <td className="py-3 px-4 text-xs text-[#4C5D57] dark:text-[#B5C7C0] text-right tabular-nums">
                                  {formatBangkokDateTime(r.redeemedAt)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {/* TAB 5: BOOKINGS */}
              {tab === 'bookings' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap gap-1.5 p-1 bg-[#F1EDE0] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#243D35] rounded-xl w-fit">
                    {(['All', 'Pending', 'Confirmed', 'Visited', 'Cancelled'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setBookingFilter(status)}
                        className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                          bookingFilter === status
                            ? 'bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1]'
                            : 'text-[#172722] dark:text-[#B5C7C0] hover:bg-white/70 dark:hover:bg-[#223B33]'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>

                  {filteredBookings.length === 0 ? (
                    <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-6 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">
                      No bookings match the selected status filter.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {filteredBookings.map((b) => {
                        const input = lockInputs[b.id] || {
                          rate: b.confirmedRate ? String(b.confirmedRate) : '',
                          amount: b.confirmedAmount ? String(b.confirmedAmount) : String(b.amount),
                        };
                        return (
                          <div
                            key={b.id}
                            className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 space-y-4"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2.5 flex-wrap">
                                  <span className="font-mono font-bold text-sm text-[#06483B] dark:text-[#7AE4BF]">
                                    {b.bookingRef}
                                  </span>
                                  <span className="text-xs font-bold uppercase tracking-wide text-[#06483B] dark:text-[#FFC653]">
                                    · {b.status}
                                  </span>
                                </div>
                                <p className="font-semibold text-base text-[#172722] dark:text-[#F3EFE3] mt-1">
                                  {b.branchLabel}
                                </p>
                                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5 tabular-nums">
                                  {b.amount.toLocaleString()} {b.currency} · Visit: {b.preferredVisitAtBkk} ·{' '}
                                  {b.contactMethod}: {b.contactValue}
                                </p>
                              </div>

                              {/* Zero-cost WhatsApp / LINE / Copy */}
                              <div className="flex flex-wrap items-center gap-2">
                                {b.whatsappUrl && (
                                  <a
                                    href={b.whatsappUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] text-xs font-semibold"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>WhatsApp</span>
                                  </a>
                                )}
                                {b.lineUrl && (
                                  <a
                                    href={b.lineUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#06483B]/30 dark:border-[#7AE4BF]/35 bg-[#FAF8F1] dark:bg-[#182B25] text-[#06483B] dark:text-[#7AE4BF] text-xs font-semibold"
                                  >
                                    <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>LINE</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => copyBookingDetails(b.id, b.bookingSummaryText)}
                                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-xs font-semibold text-[#172722] dark:text-[#F3EFE3] hover:bg-[#FAF8F1] dark:hover:bg-[#223B33] cursor-pointer"
                                >
                                  {copiedId === b.id ? (
                                    <Check className="w-3.5 h-3.5 text-[#06483B] dark:text-[#7AE4BF]" aria-hidden="true" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  <span>{copiedId === b.id ? 'Copied' : 'Copy details'}</span>
                                </button>
                              </div>
                            </div>

                            {(b.status === 'Pending' || b.status === 'Confirmed') && (
                              <div className="pt-3 border-t border-[#E2DCCB] dark:border-[#243D35] flex flex-wrap items-end gap-3">
                                <div>
                                  <label className="block text-[11px] font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                                    Confirmed rate (THB/{b.currency})
                                  </label>
                                  <input
                                    type="number"
                                    step="0.0001"
                                    placeholder="35.10"
                                    value={input.rate}
                                    onChange={(e) =>
                                      setLockInputs({
                                        ...lockInputs,
                                        [b.id]: { ...input, rate: e.target.value },
                                      })
                                    }
                                    className="w-36 min-h-[40px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                                    Reserved ({b.currency})
                                  </label>
                                  <input
                                    type="number"
                                    value={input.amount}
                                    onChange={(e) =>
                                      setLockInputs({
                                        ...lockInputs,
                                        [b.id]: { ...input, amount: e.target.value },
                                      })
                                    }
                                    className="w-32 min-h-[40px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                                  />
                                </div>
                                <TactileButton
                                  type="button"
                                  variant="secondary"
                                  className="min-h-[40px] px-4 py-2 text-xs"
                                  onClick={() => handleConfirmBooking(b)}
                                >
                                  Confirm &amp; Lock Rate
                                </TactileButton>
                                <TactileButton
                                  type="button"
                                  variant="primary"
                                  className="min-h-[40px] px-4 py-2 text-xs"
                                  onClick={() => handleBookingTransition(b.id, 'visit')}
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Mark Visited</span>
                                </TactileButton>
                                <button
                                  type="button"
                                  onClick={() => handleBookingTransition(b.id, 'cancel')}
                                  className="min-h-[40px] px-3 text-xs font-semibold text-[#B42318] dark:text-[#FCA5A5] hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 6: ONLINE AFFILIATES */}
              {tab === 'affiliates' && (
                <div className="space-y-6">
                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">Add online transfer offer</h2>
                    <form onSubmit={handleAddOffer} className="mt-3 grid grid-cols-1 sm:grid-cols-6 gap-3">
                      <input
                        required
                        placeholder="Provider (e.g. Wise)"
                        value={newOffer.providerName}
                        onChange={(e) => setNewOffer({ ...newOffer, providerName: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      />
                      <select
                        value={newOffer.currency}
                        onChange={(e) => setNewOffer({ ...newOffer, currency: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm font-semibold"
                      >
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        type="number"
                        step="0.0001"
                        placeholder="Rate THB"
                        value={newOffer.rateThbPerUnit}
                        onChange={(e) => setNewOffer({ ...newOffer, rateThbPerUnit: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                      />
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Fee (src)"
                        value={newOffer.fixedFeeSource}
                        onChange={(e) => setNewOffer({ ...newOffer, fixedFeeSource: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                      />
                      <input
                        type="number"
                        placeholder="Comm THB"
                        value={newOffer.commissionValue}
                        onChange={(e) => setNewOffer({ ...newOffer, commissionValue: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                      />
                      <input
                        required
                        type="url"
                        placeholder="https://partner-link"
                        value={newOffer.affiliateUrl}
                        onChange={(e) => setNewOffer({ ...newOffer, affiliateUrl: e.target.value })}
                        className="sm:col-span-4 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      />
                      <div className="sm:col-span-2">
                        <TactileButton type="submit" variant="primary" fullWidth>
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>Add affiliate offer</span>
                        </TactileButton>
                      </div>
                    </form>
                  </section>

                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-x-auto">
                    <div className="p-5 border-b border-[#E2DCCB] dark:border-[#243D35]">
                      <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">
                        Active &amp; paused online offers ({overview.offers.length})
                      </h2>
                    </div>
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0] bg-[#FAF8F1] dark:bg-[#182B25]">
                          <th className="py-2.5 px-4">Provider</th>
                          <th className="py-2.5 px-4">Currency</th>
                          <th className="py-2.5 px-4">Rate THB</th>
                          <th className="py-2.5 px-4">Fee (src)</th>
                          <th className="py-2.5 px-4">Affiliate URL</th>
                          <th className="py-2.5 px-4">Active</th>
                          <th className="py-2.5 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                        {overview.offers.map((o) => {
                          const edit = offerEdits[o.id] || {
                            rate: String(o.rateThbPerUnit),
                            fee: String(o.fixedFeeSource),
                            commission: String(o.commissionValue),
                            url: o.affiliateUrl,
                            isActive: o.isActive,
                          };
                          return (
                            <tr key={o.id}>
                              <td className="py-2.5 px-4 font-semibold text-[#172722] dark:text-[#F3EFE3]">{o.providerName}</td>
                              <td className="py-2.5 px-4 font-bold text-[#06483B] dark:text-[#7AE4BF]">{o.currency}</td>
                              <td className="py-2.5 px-4">
                                <input
                                  type="number"
                                  step="0.0001"
                                  value={edit.rate}
                                  onChange={(e) =>
                                    setOfferEdits({ ...offerEdits, [o.id]: { ...edit, rate: e.target.value } })
                                  }
                                  className="w-24 min-h-[36px] px-2 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-xs"
                                />
                              </td>
                              <td className="py-2.5 px-4">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={edit.fee}
                                  onChange={(e) =>
                                    setOfferEdits({ ...offerEdits, [o.id]: { ...edit, fee: e.target.value } })
                                  }
                                  className="w-20 min-h-[36px] px-2 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-xs"
                                />
                              </td>
                              <td className="py-2.5 px-4">
                                <input
                                  type="url"
                                  value={edit.url}
                                  onChange={(e) =>
                                    setOfferEdits({ ...offerEdits, [o.id]: { ...edit, url: e.target.value } })
                                  }
                                  className="w-48 min-h-[36px] px-2 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-xs"
                                />
                              </td>
                              <td className="py-2.5 px-4">
                                <input
                                  type="checkbox"
                                  checked={edit.isActive}
                                  onChange={(e) =>
                                    setOfferEdits({
                                      ...offerEdits,
                                      [o.id]: { ...edit, isActive: e.target.checked },
                                    })
                                  }
                                  className="w-4 h-4 accent-[#06483B]"
                                />
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveOfferRow(o.id)}
                                    className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] underline cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteOffer(o.id)}
                                    className="text-xs font-semibold text-[#B42318] dark:text-[#FCA5A5] hover:underline cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </section>

                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-x-auto">
                    <div className="p-5 border-b border-[#E2DCCB] dark:border-[#243D35]">
                      <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">
                        Outbound referral clicks &amp; reconciliation ({overview.referrals.length})
                      </h2>
                    </div>
                    {overview.referrals.length === 0 ? (
                      <p className="p-5 text-sm text-[#4C5D57] dark:text-[#B5C7C0]">No outbound referral clicks recorded yet.</p>
                    ) : (
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0] bg-[#FAF8F1] dark:bg-[#182B25]">
                            <th className="py-2.5 px-4">Click ID</th>
                            <th className="py-2.5 px-4">Partner &amp; Amount</th>
                            <th className="py-2.5 px-4">Status</th>
                            <th className="py-2.5 px-4">Partner Ref #</th>
                            <th className="py-2.5 px-4">Commission (THB)</th>
                            <th className="py-2.5 px-4 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                          {overview.referrals.map((r) => (
                            <tr key={r.id}>
                              <td className="py-3 px-4 font-mono text-xs">{r.clickId}</td>
                              <td className="py-3 px-4">
                                {r.providerName} ({r.amount} {r.currency})
                              </td>
                              <td className="py-3 px-4 font-semibold">{r.status}</td>
                              <td className="py-3 px-4">
                                {r.partnerReference || (
                                  <input
                                    placeholder="Partner ref #"
                                    value={reconRefMap[r.id] || ''}
                                    onChange={(e) =>
                                      setReconRefMap({ ...reconRefMap, [r.id]: e.target.value })
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-xs font-mono"
                                  />
                                )}
                              </td>
                              <td className="py-3 px-4 tabular-nums">
                                {r.status === 'converted' ? (
                                  formatThb(r.earnedCommissionThb)
                                ) : (
                                  <input
                                    type="number"
                                    value={reconCommMap[r.id] || '200'}
                                    onChange={(e) =>
                                      setReconCommMap({ ...reconCommMap, [r.id]: e.target.value })
                                    }
                                    className="w-24 px-2.5 py-1.5 rounded-lg border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-xs font-mono"
                                  />
                                )}
                              </td>
                              <td className="py-3 px-4 text-right">
                                {r.status === 'clicked' && (
                                  <button
                                    type="button"
                                    onClick={() => handleReconcileReferral(r.id)}
                                    className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] underline cursor-pointer"
                                  >
                                    Reconcile
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>
                </div>
              )}

              {/* TAB 7: SPONSORED LISTINGS */}
              {tab === 'sponsorships' && (
                <div className="space-y-6">
                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">Add monthly featured listing</h2>
                    <form onSubmit={handleCreateSponsorship} className="mt-3 grid grid-cols-1 sm:grid-cols-6 gap-3">
                      <select
                        value={newSponsor.branchId}
                        onChange={(e) => setNewSponsor({ ...newSponsor, branchId: e.target.value })}
                        className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      >
                        {overview.branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} — {b.branchName}
                          </option>
                        ))}
                      </select>
                      <select
                        value={newSponsor.placementArea}
                        onChange={(e) => setNewSponsor({ ...newSponsor, placementArea: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      >
                        <option value="All">All areas</option>
                        {SUPPORTED_AREAS.map((a) => (
                          <option key={a} value={a}>
                            {a}
                          </option>
                        ))}
                      </select>
                      <input
                        type="date"
                        value={newSponsor.startDate}
                        onChange={(e) => setNewSponsor({ ...newSponsor, startDate: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      />
                      <input
                        type="date"
                        value={newSponsor.endDate}
                        onChange={(e) => setNewSponsor({ ...newSponsor, endDate: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      />
                      <input
                        type="number"
                        value={newSponsor.monthlyPriceThb}
                        onChange={(e) => setNewSponsor({ ...newSponsor, monthlyPriceThb: e.target.value })}
                        placeholder="THB/month"
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                      />
                      <div className="sm:col-span-6 flex flex-wrap items-center gap-3">
                        <select
                          value={newSponsor.paymentStatus}
                          onChange={(e) =>
                            setNewSponsor({
                              ...newSponsor,
                              paymentStatus: e.target.value as 'paid' | 'pending',
                            })
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                        >
                          <option value="paid">Paid</option>
                          <option value="pending">Pending payment</option>
                        </select>
                        <TactileButton type="submit" variant="primary">
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          <span>Save featured placement</span>
                        </TactileButton>
                      </div>
                    </form>
                  </section>

                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0] bg-[#FAF8F1] dark:bg-[#182B25]">
                          <th className="py-3 px-4">Branch</th>
                          <th className="py-3 px-4">Area</th>
                          <th className="py-3 px-4">Dates</th>
                          <th className="py-3 px-4">Monthly Price</th>
                          <th className="py-3 px-4">Payment</th>
                          <th className="py-3 px-4">Active</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                        {overview.sponsorships.map((s) => (
                          <tr key={s.id}>
                            <td className="py-3 px-4 font-semibold text-[#172722] dark:text-[#F3EFE3]">{s.branchLabel}</td>
                            <td className="py-3 px-4">{s.placementArea}</td>
                            <td className="py-3 px-4 font-mono text-xs">
                              {s.startDate} → {s.endDate}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums">
                              {formatThb(s.monthlyPriceThb)}
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateSponsorship(s.id, {
                                    paymentStatus: s.paymentStatus === 'paid' ? 'pending' : 'paid',
                                  })
                                }
                                className={`text-xs font-semibold underline cursor-pointer ${
                                  s.paymentStatus === 'paid' ? 'text-[#06483B] dark:text-[#7AE4BF]' : 'text-[#B42318] dark:text-[#FCA5A5]'
                                }`}
                              >
                                {s.paymentStatus === 'paid' ? 'Paid' : 'Unpaid (mark paid)'}
                              </button>
                            </td>
                            <td className="py-3 px-4">
                              <button
                                type="button"
                                onClick={() => handleUpdateSponsorship(s.id, { isActive: !s.isActive })}
                                className="text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] underline cursor-pointer"
                              >
                                {s.isActive ? 'Active' : 'Paused'}
                              </button>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteSponsorship(s.id)}
                                className="text-xs font-semibold text-[#B42318] dark:text-[#FCA5A5] hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                </div>
              )}

              {/* TAB 8: MONTHLY REPORTS */}
              {tab === 'reports' && (
                <div className="space-y-6">
                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                      <div>
                        <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">
                          Monthly commission &amp; partner ledger (Asia/Bangkok)
                        </h2>
                        <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
                          Aggregated by Bangkok calendar month using commission terms locked at transaction time.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="month"
                          value={reportMonth}
                          onChange={(e) => {
                            setReportMonth(e.target.value);
                            loadDashboard(e.target.value);
                          }}
                          className="min-h-[42px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                        />
                        <TactileButton type="button" variant="outline" onClick={handleDownloadCsv}>
                          <Upload className="w-4 h-4 rotate-180" aria-hidden="true" />
                          <span>Download CSV</span>
                        </TactileButton>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#E2DCCB] dark:border-[#243D35] text-xs text-[#4C5D57] dark:text-[#B5C7C0]">
                            <th className="py-2.5 pr-4">Partner</th>
                            <th className="py-2.5 pr-4">Coupons (Claim / Red)</th>
                            <th className="py-2.5 pr-4">Bookings / Visits</th>
                            <th className="py-2.5 pr-4">Clicks / Conv</th>
                            <th className="py-2.5 pr-4">Sponsorships</th>
                            <th className="py-2.5 pr-4">Due (THB)</th>
                            <th className="py-2.5">Paid (THB)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2DCCB] dark:divide-[#243D35]">
                          {reportRows.map((row) => (
                            <tr key={row.partnerName}>
                              <td className="py-3 pr-4 font-semibold text-[#172722] dark:text-[#F3EFE3]">{row.partnerName}</td>
                              <td className="py-3 pr-4 tabular-nums font-mono">
                                {row.couponsClaimed} / {row.couponsRedeemed}
                              </td>
                              <td className="py-3 pr-4 tabular-nums font-mono">
                                {row.bookingsCount} / {row.completedVisits}
                              </td>
                              <td className="py-3 pr-4 tabular-nums font-mono">
                                {row.affiliateClicks} / {row.confirmedConversions}
                              </td>
                              <td className="py-3 pr-4 tabular-nums font-mono">
                                {formatThb(row.sponsorshipChargesThb)}
                              </td>
                              <td className="py-3 pr-4 tabular-nums font-mono font-bold text-[#06483B] dark:text-[#7AE4BF]">
                                {formatThb(row.commissionDueThb)}
                              </td>
                              <td className="py-3 tabular-nums font-mono">
                                {formatThb(row.amountPaidThb)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-5 sm:p-6">
                    <h2 className="text-base font-bold text-[#06483B] dark:text-[#F3EFE3]">Record partner settlement</h2>
                    <form onSubmit={handleRecordSettlement} className="mt-3 grid grid-cols-1 sm:grid-cols-5 gap-3">
                      <select
                        value={settleForm.partnerName}
                        onChange={(e) => setSettleForm({ ...settleForm, partnerName: e.target.value })}
                        className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                      >
                        {reportRows.map((r) => (
                          <option key={r.partnerName} value={r.partnerName}>
                            {r.partnerName}
                          </option>
                        ))}
                      </select>
                      <input
                        required
                        type="number"
                        placeholder="Amount paid (THB)"
                        value={settleForm.amountPaidThb}
                        onChange={(e) => setSettleForm({ ...settleForm, amountPaidThb: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                      />
                      <input
                        required
                        placeholder="Bank / transfer ref #"
                        value={settleForm.paymentReference}
                        onChange={(e) => setSettleForm({ ...settleForm, paymentReference: e.target.value })}
                        className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm font-mono"
                      />
                      <TactileButton type="submit" variant="primary">
                        Mark settled
                      </TactileButton>
                    </form>
                  </section>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* SLIDE-OVER BRANCH EDITOR DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-[#172722]/45"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl bg-[#FAF8F1] dark:bg-[#0B1512] h-full overflow-y-auto shadow-2xl border-l border-[#E2DCCB] dark:border-[#243D35] flex flex-col">
            <div className="sticky top-0 z-10 bg-[#FAF8F1]/95 dark:bg-[#0B1512]/95 backdrop-blur border-b border-[#E2DCCB] dark:border-[#243D35] px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[#06483B] dark:text-[#F3EFE3]">
                  {branchDraft.id ? 'Edit exchange branch' : 'Add exchange branch'}
                </h2>
                <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] font-mono mt-0.5">
                  /shops/{previewSlug(branchDraft.name, branchDraft.branchName)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] cursor-pointer"
                aria-label="Close branch editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBranch} className="p-6 space-y-6 flex-1">
              {/* Drag-and-Drop < 70 KB WebP Cloudflare R2 Uploader */}
              <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-[#06483B] dark:text-[#7AE4BF]">
                    Branch storefront photo (WebP &lt; 70 KB)
                  </span>
                  {uploadStats && (
                    <span className="text-xs font-mono font-semibold text-[#06483B] dark:text-[#7AE4BF]">
                      {uploadStats}
                    </span>
                  )}
                </div>

                {!hasR2Upload && (
                  <div className="rounded-xl border border-[#FFC653] bg-[#FFFBEB] dark:bg-[#2A2414] px-3.5 py-2.5 text-xs text-[#172722] dark:text-[#F3EFE3]">
                    <span className="font-semibold text-[#06483B] dark:text-[#FFC653]">R2 preview notice:</span>{' '}
                    Cloudflare R2 binding (<code>IMAGES_BUCKET</code>) is unavailable in browser preview. Paste an approved image URL manually below as a fallback, or deploy to Cloudflare Pages with <code>wrangler.toml</code> R2 configured to upload WebP files directly.
                  </div>
                )}

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (hasR2Upload) setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    if (!hasR2Upload) {
                      pushToast('error', 'IMAGES_BUCKET is unavailable in browser preview. Enter a Photo URL below instead.');
                      return;
                    }
                    const f = e.dataTransfer.files?.[0];
                    if (f) processAndUploadFile(f);
                  }}
                  className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors ${
                    !hasR2Upload
                      ? 'border-[#E2DCCB] dark:border-[#243D35] bg-[#FAF8F1] dark:bg-[#182B25] opacity-75'
                      : dragActive
                        ? 'border-[#06483B] dark:border-[#7AE4BF] bg-[#06483B]/5 dark:bg-[#0D6250]/20'
                        : 'border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3]'
                  }`}
                >
                  <ImagePlus className="w-7 h-7 text-[#06483B] dark:text-[#7AE4BF] mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm font-semibold text-[#172722] dark:text-[#F3EFE3]">
                    Drag &amp; drop JPG, PNG, or WebP (up to 5 MB)
                  </p>
                  <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-1">
                    Automatically resized to 1200px max &amp; compressed under 70 KB before Cloudflare R2 upload.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) processAndUploadFile(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingImage || !hasR2Upload}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {uploadingImage
                        ? 'Compressing & uploading...'
                        : hasR2Upload
                          ? 'Choose image file'
                          : 'R2 upload unavailable in preview'}
                    </span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                    Photo URL (Cloudflare R2 public URL or manual fallback URL)
                  </label>
                  <input
                    placeholder="https://img.thaiexchangeguide.com/shops/..."
                    value={branchDraft.photoUrl}
                    onChange={(e) => setBranchDraft({ ...branchDraft, photoUrl: e.target.value })}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-xs font-mono"
                  />
                </div>
              </div>

              {/* Core Branch Details */}
              <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Brand / Shop name</label>
                  <input
                    required
                    placeholder="e.g. Siam Gold Exchange"
                    value={branchDraft.name}
                    onChange={(e) => setBranchDraft({ ...branchDraft, name: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Branch name</label>
                  <input
                    required
                    placeholder="e.g. Silom BTS"
                    value={branchDraft.branchName}
                    onChange={(e) => setBranchDraft({ ...branchDraft, branchName: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Area</label>
                  <select
                    value={branchDraft.area}
                    onChange={(e) => {
                      const nextArea = e.target.value;
                      setBranchDraft({
                        ...branchDraft,
                        area: nextArea,
                        city: nextArea === 'Sukhumvit' ? 'Bangkok' : nextArea,
                      });
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm font-semibold"
                  >
                    {SUPPORTED_AREAS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Opening hours</label>
                  <input
                    required
                    value={branchDraft.hoursText}
                    onChange={(e) => setBranchDraft({ ...branchDraft, hoursText: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Street address</label>
                  <input
                    required
                    placeholder="Address & nearest BTS / landmark"
                    value={branchDraft.address}
                    onChange={(e) => setBranchDraft({ ...branchDraft, address: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Latitude</label>
                  <input
                    required
                    value={branchDraft.lat}
                    onChange={(e) => setBranchDraft({ ...branchDraft, lat: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Longitude</label>
                  <div className="flex gap-2">
                    <input
                      required
                      value={branchDraft.lng}
                      onChange={(e) => setBranchDraft({ ...branchDraft, lng: e.target.value })}
                      className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                    />
                    <a
                      href={buildGoogleMapsDirectionsUrl(
                        Number(branchDraft.lat),
                        Number(branchDraft.lng),
                        branchDraft.address
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-white dark:bg-[#182B25] text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Test pin</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Contacts, Cashier PIN & Commercial Rules */}
              <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">Phone</label>
                  <input
                    placeholder="+66 2 000 0000"
                    value={branchDraft.phone}
                    onChange={(e) => setBranchDraft({ ...branchDraft, phone: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                    WhatsApp number (wa.me links)
                  </label>
                  <input
                    placeholder="66812345678"
                    value={branchDraft.whatsappNumber}
                    onChange={(e) => setBranchDraft({ ...branchDraft, whatsappNumber: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                    LINE ID (line.me/ti/p/~ links)
                  </label>
                  <input
                    placeholder="branch_line_id"
                    value={branchDraft.lineId}
                    onChange={(e) => setBranchDraft({ ...branchDraft, lineId: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#06483B] dark:text-[#7AE4BF] mb-1">
                    Partner cashier PIN (/partner login)
                  </label>
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder="Enter new or existing PIN"
                    value={branchDraft.cashierPin}
                    onChange={(e) => setBranchDraft({ ...branchDraft, cashierPin: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#06483B]/40 dark:border-[#7AE4BF]/35 bg-[#FAF8F1] dark:bg-[#182B25] font-mono text-sm font-bold text-[#172722] dark:text-[#F3EFE3]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                    Completed visit fee (THB)
                  </label>
                  <input
                    type="number"
                    value={branchDraft.visitFeeThb}
                    onChange={(e) => setBranchDraft({ ...branchDraft, visitFeeThb: e.target.value })}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#4C5D57] dark:text-[#B5C7C0] mb-1">
                    Booking + coupon fee rule
                  </label>
                  <select
                    value={branchDraft.feeRuleWithBooking}
                    onChange={(e) =>
                      setBranchDraft({
                        ...branchDraft,
                        feeRuleWithBooking: e.target.value as 'one_physical_visit_fee' | 'stack_both',
                      })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#D8D1BE] dark:border-[#2D4B41] bg-[#FAF8F1] dark:bg-[#182B25] text-[#172722] dark:text-[#F3EFE3] text-sm"
                  >
                    <option value="one_physical_visit_fee">One physical visit fee</option>
                    <option value="stack_both">Stack coupon + visit fee</option>
                  </select>
                </div>

                <div className="sm:col-span-2 flex flex-wrap gap-5 pt-2">
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchDraft.isPublished}
                      onChange={(e) => setBranchDraft({ ...branchDraft, isPublished: e.target.checked })}
                      className="w-4 h-4 accent-[#06483B]"
                    />
                    <span>Published on traveler site</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchDraft.mapVerified}
                      onChange={(e) => setBranchDraft({ ...branchDraft, mapVerified: e.target.checked })}
                      className="w-4 h-4 accent-[#06483B]"
                    />
                    <span>Map pin verified</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchDraft.couponEnabled}
                      onChange={(e) => setBranchDraft({ ...branchDraft, couponEnabled: e.target.checked })}
                      className="w-4 h-4 accent-[#06483B]"
                    />
                    <span>Coupons enabled</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={branchDraft.bookingEnabled}
                      onChange={(e) => setBranchDraft({ ...branchDraft, bookingEnabled: e.target.checked })}
                      className="w-4 h-4 accent-[#06483B]"
                    />
                    <span>Rate booking enabled</span>
                  </label>
                </div>
              </div>

              {/* Live Traveler Card Preview */}
              <div className="bg-white dark:bg-[#12211D] border border-[#E2DCCB] dark:border-[#243D35] rounded-2xl p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-[#4C5D57] dark:text-[#B5C7C0] mb-3 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#06483B] dark:text-[#7AE4BF]" aria-hidden="true" />
                  <span>Live traveler card preview</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 bg-[#FAF8F1] dark:bg-[#182B25] border border-[#E2DCCB] dark:border-[#243D35] rounded-xl p-3">
                  <div className="sm:col-span-5 aspect-[4/3] rounded-lg overflow-hidden">
                    <BranchPhoto
                      src={branchDraft.photoUrl}
                      alt={branchDraft.name || 'Shop preview'}
                      title={branchDraft.name || 'New shop'}
                      area={branchDraft.area}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="sm:col-span-7 flex flex-col justify-center">
                    <p className="font-bold text-base text-[#06483B] dark:text-[#F3EFE3]">
                      {branchDraft.name || 'Shop Name'} — {branchDraft.branchName || 'Branch'}
                    </p>
                    <p className="text-xs text-[#4C5D57] dark:text-[#B5C7C0] mt-0.5">
                      {branchDraft.area} · {branchDraft.hoursText}
                    </p>
                    <p className="text-xs text-[#172722] dark:text-[#B5C7C0] mt-2 line-clamp-2">
                      {branchDraft.address || 'Street address preview'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="sticky bottom-0 bg-[#FAF8F1] dark:bg-[#0B1512] pt-3 pb-2 border-t border-[#E2DCCB] dark:border-[#243D35] flex items-center justify-end gap-3">
                <TactileButton type="button" variant="outline" onClick={() => setDrawerOpen(false)}>
                  Cancel
                </TactileButton>
                <TactileButton type="submit" variant="primary" disabled={savingBranch}>
                  {savingBranch ? 'Saving...' : branchDraft.id ? 'Save changes' : 'Create branch'}
                </TactileButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
