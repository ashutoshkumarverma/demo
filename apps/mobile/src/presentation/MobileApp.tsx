import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  type DuplicateSellerMatch,
  type EmployeeDashboardSummaryDto,
  type KycProviderStatusDto,
  type KycProviderType,
  type NotificationRowDto,
  type SellerCategory,
  type SellerDetailDto,
  type SellerSummaryRow,
} from '@masq/api-contracts';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Home,
  LogOut,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  UserCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { HttpMobileProcurementRepository } from '../data/api-client.ts';
import {
  CheckImeiUseCase,
  type CatalogBrandItem,
  type ImeiCheckResult,
} from '../domain/imei-validator.ts';
import {
  loadOfflineDrafts,
  syncOfflineDrafts,
  type OfflineQueuedDraft,
} from '../domain/offline-draft-queue.ts';
import {
  SELLER_CATEGORY_OPTIONS,
  validateMaskedLastFour,
  validateSellerRegistrationDraft,
} from '../domain/seller-kyc.ts';
import { MobilePurchaseTab } from './MobilePurchaseTab.tsx';

type MobileTab = 'home' | 'purchases' | 'sellers' | 'register' | 'notifications' | 'account';

export function MobileApp() {
  const { user, authFetch, hasPermission, logout } = useEnterpriseAuth();
  const repository = useMemo(() => new HttpMobileProcurementRepository(), []);
  const checkImeiUseCase = useMemo(() => new CheckImeiUseCase(repository), [repository]);

  const [tab, setTab] = useState<MobileTab>('home');
  const [purchaseStartMode, setPurchaseStartMode] = useState<'list' | 'new'>('list');
  const [preselectedSellerId, setPreselectedSellerId] = useState<string>('');
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(null);

  // Dashboard & offline queue
  const [dashboard, setDashboard] = useState<EmployeeDashboardSummaryDto | null>(null);
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineQueuedDraft[]>(() => loadOfflineDrafts());
  const [syncingOffline, setSyncingOffline] = useState(false);

  // Sellers & KYC
  const [sellers, setSellers] = useState<SellerSummaryRow[]>([]);
  const [sellerSearch, setSellerSearch] = useState('');
  const [selectedSeller, setSelectedSeller] = useState<SellerDetailDto | null>(null);
  const [providerStatus, setProviderStatus] = useState<KycProviderStatusDto | null>(null);

  // Notifications
  const [notifications, setNotifications] = useState<NotificationRowDto[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Registration state
  const [sellerType, setSellerType] = useState<SellerCategory>('INDIVIDUAL');
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [primaryPhone, setPrimaryPhone] = useState('');
  const [email, setEmail] = useState('');
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [dupMatches, setDupMatches] = useState<DuplicateSellerMatch[]>([]);

  // KYC Consent & Initiation state
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentId, setConsentId] = useState<string | null>(null);
  const [provider, setProvider] = useState<KycProviderType>('SANDBOX_TEST_ADAPTER');
  const [documentType, setDocumentType] = useState('AADHAAR_MASKED_LAST4');
  const [maskedLastFour, setMaskedLastFour] = useState('');

  // Account Settings / Catalog & IMEI
  const [catalog, setCatalog] = useState<CatalogBrandItem[]>([]);
  const [compressionQuality, setCompressionQuality] = useState<number>(78);
  const [imeiInput, setImeiInput] = useState('');
  const [imeiResult, setImeiResult] = useState<ImeiCheckResult | null>(null);
  const [imeiLoading, setImeiLoading] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await authFetch<EmployeeDashboardSummaryDto>(API_ROUTES.V1.PURCHASES_DASHBOARD);
      if (res.success) {
        setDashboard(res.data);
      }
    } catch {
      // Preserve last loaded summary while offline.
    }
  }, [authFetch]);

  const loadSellers = useCallback(async () => {
    if (!hasPermission('sellers:read')) return;
    const params = new URLSearchParams({ limit: '25' });
    if (sellerSearch.trim()) params.set('search', sellerSearch.trim());
    try {
      const [sellersRes, kycStatusRes] = await Promise.all([
        authFetch<SellerSummaryRow[]>(`${API_ROUTES.V1.SELLERS}?${params.toString()}`),
        authFetch<KycProviderStatusDto>(API_ROUTES.V1.SELLERS_KYC_STATUS),
      ]);
      if (sellersRes.success) setSellers(sellersRes.data);
      if (kycStatusRes.success) setProviderStatus(kycStatusRes.data);
    } catch {
      // Safe offline fallback
    }
  }, [authFetch, hasPermission, sellerSearch]);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await authFetch<NotificationRowDto[]>(`${API_ROUTES.V1.NOTIFICATIONS}?limit=30`);
      if (res.success) {
        setNotifications(res.data);
      }
    } catch {
      // Safe offline fallback
    }
  }, [authFetch]);

  const handleSyncOfflineNow = useCallback(async () => {
    if (syncingOffline) return;
    setSyncingOffline(true);
    setError(null);
    try {
      const result = await syncOfflineDrafts(authFetch);
      setOfflineDrafts(result.remaining);
      if (result.syncedCount > 0) {
        setNotice(`Synchronised ${result.syncedCount} offline purchase draft(s) with server.`);
        await loadDashboard();
      } else if (result.failedCount > 0) {
        setError(result.remaining[0]?.lastSyncError ?? 'Failed to sync queued offline draft.');
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [authFetch, loadDashboard, syncingOffline]);

  useEffect(() => {
    void loadDashboard();
    void loadSellers();
    void loadNotifications();
  }, [loadDashboard, loadNotifications, loadSellers]);

  useEffect(() => {
    const handleOnline = () => {
      if (loadOfflineDrafts().length > 0) {
        void handleSyncOfflineNow();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [handleSyncOfflineNow]);

  useEffect(() => {
    let active = true;
    repository
      .fetchActiveCatalog()
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [repository]);

  async function openSeller(sellerId: string) {
    setError(null);
    setNotice(null);
    setConsentId(null);
    setConsentChecked(false);
    const res = await authFetch<SellerDetailDto>(`${API_ROUTES.V1.SELLERS}/${sellerId}`);
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setSelectedSeller(res.data);
  }

  async function handleCheckDuplicate() {
    setError(null);
    const params = new URLSearchParams();
    if (primaryPhone.trim()) params.set('primaryPhone', primaryPhone.trim());
    if (fullName.trim()) params.set('fullName', fullName.trim());
    if (postalCode.trim()) params.set('postalCode', postalCode.trim());
    const res = await authFetch<{ hasDuplicate: boolean; matches: DuplicateSellerMatch[] }>(
      `${API_ROUTES.V1.SELLERS_CHECK_DUPLICATE}?${params.toString()}`,
    );
    if (res.success) {
      setDupMatches(res.data.matches);
      if (!res.data.hasDuplicate) {
        setNotice('No matching existing seller found.');
      }
    }
  }

  async function handleRegisterSeller(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const validationError = validateSellerRegistrationDraft({
      fullName,
      primaryPhone,
      line1,
      city,
      state: stateName,
      postalCode,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    const res = await authFetch<{ id: string; sellerCode: string }>(API_ROUTES.V1.SELLERS, {
      method: 'POST',
      body: JSON.stringify({
        sellerType,
        fullName,
        businessName: businessName || undefined,
        primaryPhone,
        email: email || undefined,
        address: {
          line1,
          city,
          state: stateName,
          postalCode,
        },
      }),
    });

    if (!res.success) {
      setError(res.error.message);
      return;
    }

    setNotice(`Registered seller ${res.data.sellerCode}. Proceed with KYC consent below.`);
    setFullName('');
    setBusinessName('');
    setPrimaryPhone('');
    setEmail('');
    setLine1('');
    setCity('');
    setStateName('');
    setPostalCode('');
    setDupMatches([]);
    setTab('sellers');
    await loadSellers();
    await openSeller(res.data.id);
  }

  async function handleCaptureConsent() {
    if (!selectedSeller || !consentChecked) return;
    setError(null);
    setNotice(null);
    const res = await authFetch<{ id: string; consentRef: string }>(
      `${API_ROUTES.V1.SELLERS}/${selectedSeller.id}/verifications/consent`,
      {
        method: 'POST',
        body: JSON.stringify({
          purpose: 'SELLER_IDENTITY_KYC',
          consentText:
            'Seller voluntarily consents to identity verification via MAS Q TRADING authorised KYC provider or accepted alternative ID.',
          consentAccepted: true,
          capturedDevice: 'Employee Mobile Field App',
        }),
      },
    );
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setConsentId(res.data.id);
    setNotice(`Consent ${res.data.consentRef} saved.`);
  }

  async function handleInitiateKyc(event: FormEvent) {
    event.preventDefault();
    if (!selectedSeller || !consentId) return;
    setError(null);
    setNotice(null);

    const last4Err = validateMaskedLastFour(maskedLastFour);
    if (last4Err) {
      setError(last4Err);
      return;
    }

    const res = await authFetch<{ id: string; verificationRef: string; status: string }>(
      `${API_ROUTES.V1.SELLERS}/${selectedSeller.id}/verifications/initiate`,
      {
        method: 'POST',
        body: JSON.stringify({
          consentId,
          provider,
          documentType,
          maskedLastFour,
        }),
      },
    );
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setMaskedLastFour('');
    setNotice(`Verification ${res.data.verificationRef} started (${res.data.status}).`);
    await loadSellers();
    await openSeller(selectedSeller.id);
  }

  async function handleSandboxCallback(verifId: string, outcome: 'VERIFIED' | 'FAILED') {
    if (!selectedSeller) return;
    setError(null);
    const res = await authFetch<{ status: string }>(
      `${API_ROUTES.V1.SELLERS}/${selectedSeller.id}/verifications/${verifId}/complete`,
      {
        method: 'POST',
        body: JSON.stringify({
          mode: 'provider_callback',
          outcome,
          rejectionReason: outcome === 'FAILED' ? 'Sandbox callback marked failed' : undefined,
        }),
      },
    );
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setNotice(`Sandbox callback completed: ${res.data.status}.`);
    await loadSellers();
    await openSeller(selectedSeller.id);
  }

  async function handleImeiSubmit(event: FormEvent) {
    event.preventDefault();
    if (!imeiInput.trim()) return;
    setImeiLoading(true);
    try {
      const result = await checkImeiUseCase.execute(imeiInput);
      setImeiResult(result);
    } finally {
      setImeiLoading(false);
    }
  }

  async function handleMarkNotificationRead(id: string) {
    await authFetch(`${API_ROUTES.V1.NOTIFICATIONS}/${id}/read`, { method: 'PATCH' });
    await loadNotifications();
    await loadDashboard();
  }

  async function handleMarkAllRead() {
    await authFetch(`${API_ROUTES.V1.NOTIFICATIONS}/read-all`, { method: 'PATCH' });
    await loadNotifications();
    await loadDashboard();
  }

  const unreadAlerts = notifications.filter((n) => !n.isRead).length || dashboard?.unreadNotifications || 0;

  return (
    <div className="mx-auto min-h-[calc(100vh-4rem)] max-w-md bg-slate-50 border-x border-slate-200 flex flex-col">
      <header className="bg-slate-900 text-white px-5 py-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-amber-400 font-semibold">
              Field Buyer · {user?.employeeCode}
            </p>
            <h1 className="text-lg font-bold tracking-tight">MAS Q TRADING</h1>
          </div>
          <Smartphone className="h-6 w-6 text-amber-400" />
        </div>
      </header>

      <nav className="grid grid-cols-5 border-b border-slate-200 bg-white text-[11px] font-semibold">
        <button
          type="button"
          onClick={() => setTab('home')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 border-b-2 cursor-pointer ${
            tab === 'home' ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Home className="h-3.5 w-3.5" />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setPurchaseStartMode('list');
            setSelectedPurchaseId(null);
            setTab('purchases');
          }}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 border-b-2 cursor-pointer ${
            tab === 'purchases'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5" />
          <span>Purchases</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('sellers')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 border-b-2 cursor-pointer ${
            tab === 'sellers' || tab === 'register'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Sellers</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('notifications')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 border-b-2 cursor-pointer ${
            tab === 'notifications'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Bell className="h-3.5 w-3.5" />
          <span>Alerts ({unreadAlerts})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('account')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 border-b-2 cursor-pointer ${
            tab === 'account'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>Account</span>
        </button>
      </nav>

      <main className="flex-1 p-4 space-y-4">
        {providerStatus?.sandboxActive && tab === 'sellers' && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">SANDBOX KYC ADAPTER ACTIVE</p>
              <p className="mt-0.5">
                Simulated KYC only — not real Aadhaar authentication. Plaintext 12-digit Aadhaar is never accepted.
              </p>
            </div>
          </div>
        )}

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">{notice}</div>
        )}

        {tab === 'home' && (
          <div className="space-y-4">
            {hasPermission('purchases:create') && (
              <button
                type="button"
                onClick={() => {
                  setPurchaseStartMode('new');
                  setSelectedPurchaseId(null);
                  setTab('purchases');
                }}
                className="w-full min-h-[48px] rounded-xl bg-slate-900 px-4 text-sm font-bold text-white inline-flex items-center justify-center gap-2 hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="h-4 w-4 text-amber-400" />
                <span>New Mobile Purchase (10-Step)</span>
              </button>
            )}

            {offlineDrafts.length > 0 && (
              <section className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                    <WifiOff className="h-4 w-4 text-amber-800" />
                    <span>{offlineDrafts.length} Offline Draft(s) Queued · Not Completed</span>
                  </div>
                  <button
                    type="button"
                    disabled={syncingOffline}
                    onClick={() => void handleSyncOfflineNow()}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <RefreshCw className={`h-3 w-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                    <span>Sync</span>
                  </button>
                </div>
                <p className="text-[11px] text-amber-900">
                  Queued offline drafts are saved locally and are excluded from completed purchase totals until synced.
                </p>
              </section>
            )}

            <section className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-[11px] font-semibold text-slate-500">Today&apos;s Purchases</p>
                <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                  {dashboard?.todaysPurchases ?? 0}
                </p>
                <p className="text-[11px] font-mono text-slate-600">
                  INR {dashboard?.todaysPurchaseValue ?? '0.00'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-[11px] font-semibold text-slate-500">Pending Tasks</p>
                <p className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums">
                  {dashboard?.pendingTasks ?? 0}
                </p>
                <p className="text-[11px] text-slate-600">
                  {dashboard?.pendingVerifications ?? 0} KYC · {dashboard?.pendingApprovals ?? 0} Appr
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-[11px] font-semibold text-slate-500">Completed Transactions</p>
                <p className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">
                  {dashboard?.completedTransactions ?? 0}
                </p>
                <p className="text-[11px] text-slate-600">Server-verified purchases</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                <p className="text-[11px] font-semibold text-slate-500">Unread Notifications</p>
                <p className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">{unreadAlerts}</p>
                <p className="text-[11px] text-slate-600">{dashboard?.draftCount ?? 0} server drafts</p>
              </div>
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">Recent Purchases</h2>
                <button
                  type="button"
                  onClick={() => {
                    setPurchaseStartMode('list');
                    setTab('purchases');
                  }}
                  className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                >
                  View All
                </button>
              </div>
              {!dashboard || dashboard.recentPurchases.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-center text-xs text-slate-500">
                  No recent transactions yet. Tap New Mobile Purchase to get started.
                </div>
              ) : (
                dashboard.recentPurchases.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedPurchaseId(p.id);
                      setTab('purchases');
                    }}
                    className="w-full text-left rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-400 cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-slate-900">{p.transactionNumber}</span>
                      <span
                        className={`text-xs font-semibold ${
                          p.status === 'COMPLETED' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>
                        {p.sellerName} · {p.deviceCount} device(s)
                      </span>
                      <span className="font-mono font-bold text-slate-900">INR {p.totalAmount}</span>
                    </div>
                  </button>
                ))
              )}
            </section>
          </div>
        )}

        {tab === 'purchases' && (
          <MobilePurchaseTab
            catalog={catalog}
            sellers={sellers}
            offlineDrafts={offlineDrafts}
            syncingOffline={syncingOffline}
            compressionQuality={compressionQuality}
            initialMode={purchaseStartMode}
            preselectedSellerId={preselectedSellerId}
            selectedPurchaseId={selectedPurchaseId}
            onNeedNewSeller={() => setTab('register')}
            onOpenSellerKyc={(sellerId) => {
              setTab('sellers');
              void openSeller(sellerId);
            }}
            onOfflineDraftsChanged={setOfflineDrafts}
            onSyncOfflineNow={handleSyncOfflineNow}
            onTransactionChanged={() => void loadDashboard()}
          />
        )}

        {tab === 'sellers' && (
          <div className="space-y-4">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  value={sellerSearch}
                  onChange={(e) => setSellerSearch(e.target.value)}
                  placeholder="Search existing seller..."
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-slate-900 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setTab('register')}
                className="min-h-[44px] rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white cursor-pointer"
              >
                + Register
              </button>
            </div>

            {selectedSeller && (
              <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                <div className="flex items-start justify-between border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-xs font-mono text-slate-500">
                      {selectedSeller.sellerCode} · {selectedSeller.sellerType}
                    </p>
                    <h2 className="text-base font-bold text-slate-900">{selectedSeller.fullName}</h2>
                    <p className="text-xs text-slate-600 font-mono tabular-nums">
                      {selectedSeller.primaryPhone} · {selectedSeller.addresses[0]?.city}{' '}
                      {selectedSeller.addresses[0]?.postalCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPreselectedSellerId(selectedSeller.id);
                        setPurchaseStartMode('new');
                        setTab('purchases');
                      }}
                      className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Start Purchase
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedSeller(null)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>

                {hasPermission('kyc:capture') && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <UserCheck className="h-4 w-4 text-slate-800" />
                      <span>Identity Verification Workflow</span>
                    </div>

                    <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentChecked}
                        onChange={(e) => setConsentChecked(e.target.checked)}
                        className="mt-0.5 h-4 w-4"
                      />
                      <span>
                        Seller confirms voluntary consent for MAS Q TRADING KYC verification (no full Aadhaar stored).
                      </span>
                    </label>

                    <button
                      type="button"
                      disabled={!consentChecked}
                      onClick={() => void handleCaptureConsent()}
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      {consentId ? 'Consent Recorded' : '1. Record Seller Consent'}
                    </button>

                    <form onSubmit={handleInitiateKyc} className="space-y-2.5">
                      <select
                        value={provider}
                        onChange={(e) => setProvider(e.target.value as KycProviderType)}
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                      >
                        <option value="SANDBOX_TEST_ADAPTER">Sandbox / Test Adapter (Simulation)</option>
                        <option value="OFFICIALLY_ACCEPTED_ALT_ID">Officially Accepted Alt ID (Admin Review)</option>
                      </select>
                      <select
                        value={documentType}
                        onChange={(e) => setDocumentType(e.target.value)}
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                      >
                        <option value="AADHAAR_MASKED_LAST4">Aadhaar (Last 4 Digits Only)</option>
                        <option value="PAN_CARD">PAN Card (Last 4)</option>
                        <option value="DRIVING_LICENCE">Driving Licence (Last 4)</option>
                        <option value="PASSPORT">Passport (Last 4)</option>
                      </select>
                      <input
                        type="text"
                        required
                        maxLength={4}
                        value={maskedLastFour}
                        onChange={(e) => setMaskedLastFour(e.target.value)}
                        placeholder="Last 4 digits/chars only"
                        className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono uppercase"
                      />
                      <button
                        type="submit"
                        disabled={!consentId}
                        className="w-full min-h-[44px] rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                      >
                        2. Initiate KYC Verification
                      </button>
                    </form>
                  </div>
                )}

                <div className="space-y-2 pt-3 border-t border-slate-100">
                  <p className="text-xs font-bold text-slate-900">Verification History</p>
                  {selectedSeller.verifications.length === 0 ? (
                    <p className="text-xs text-slate-500">No verification attempts recorded yet.</p>
                  ) : (
                    selectedSeller.verifications.map((v) => (
                      <div key={v.id} className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between font-semibold">
                          <span className="font-mono">{v.verificationRef}</span>
                          <span
                            className={
                              v.status === 'VERIFIED'
                                ? 'text-emerald-700'
                                : v.status === 'FAILED'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }
                          >
                            {v.status}
                          </span>
                        </div>
                        <p className="text-slate-600">
                          {v.verificationProvider} · ID: <span className="font-mono">{v.maskedIdentifier}</span>
                        </p>
                        {v.isSandboxVerification && v.status === 'PENDING' && (
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => void handleSandboxCallback(v.id, 'VERIFIED')}
                              className="flex-1 min-h-[36px] rounded border border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold cursor-pointer"
                            >
                              Simulate Sandbox Pass
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleSandboxCallback(v.id, 'FAILED')}
                              className="flex-1 min-h-[36px] rounded border border-red-300 bg-red-50 text-red-800 font-semibold cursor-pointer"
                            >
                              Simulate Fail
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}

            <section className="space-y-2">
              {sellers.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-500 text-center">
                  No sellers found. Tap + Register to onboard a seller.
                </div>
              ) : (
                sellers.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void openSeller(s.id)}
                    className="w-full text-left rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-400 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-900">{s.fullName}</span>
                      <span className="text-xs font-mono font-semibold text-amber-700">
                        {s.latestVerificationStatus}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-mono tabular-nums text-slate-500">
                      {s.sellerCode} · {s.sellerType} · {s.primaryPhone}
                    </p>
                  </button>
                ))
              )}
            </section>
          </div>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegisterSeller} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Register Seller</h2>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleCheckDuplicate()}
                  className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                >
                  Check Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => setTab('sellers')}
                  className="text-xs font-semibold text-slate-500 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>

            {dupMatches.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                <p className="font-bold">Existing Seller Found:</p>
                {dupMatches.map((m) => (
                  <div key={m.id} className="flex items-center justify-between">
                    <span>
                      {m.fullName} ({m.sellerCode})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('sellers');
                        void openSeller(m.id);
                      }}
                      className="font-semibold underline cursor-pointer"
                    >
                      Select Existing
                    </button>
                  </div>
                ))}
              </div>
            )}

            <select
              value={sellerType}
              onChange={(e) => setSellerType(e.target.value as SellerCategory)}
              className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {SELLER_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full Name *"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              type="tel"
              required
              value={primaryPhone}
              onChange={(e) => setPrimaryPhone(e.target.value)}
              placeholder="Mobile Number * (+91...)"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
            />
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Shop / Business Name (if Dealer/Business)"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email (optional)"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              type="text"
              required
              value={line1}
              onChange={(e) => setLine1(e.target.value)}
              placeholder="Street Address *"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City *"
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
              <input
                type="text"
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="State *"
                className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <input
              type="text"
              required
              pattern="[0-9]{6}"
              maxLength={6}
              inputMode="numeric"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="6-digit PIN Code *"
              className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Register Seller & Proceed to KYC
            </button>
          </form>
        )}

        {tab === 'notifications' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">Employee Notifications</h2>
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
              >
                Mark All Read
              </button>
            </div>
            {notifications.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-500">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.isRead) void handleMarkNotificationRead(n.id);
                  }}
                  className={`w-full text-left rounded-xl border p-3.5 cursor-pointer space-y-1 ${
                    n.isRead ? 'border-slate-200 bg-white' : 'border-amber-300 bg-amber-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{n.title}</span>
                    {!n.isRead && <span className="h-2 w-2 rounded-full bg-amber-600" />}
                  </div>
                  <p className="text-xs text-slate-700">{n.message}</p>
                </button>
              ))
            )}
          </div>
        )}

        {tab === 'account' && (
          <div className="space-y-4">
            <section className="rounded-xl bg-white p-4 border border-slate-200 space-y-2">
              <h2 className="text-sm font-bold text-slate-900">Employee Profile</h2>
              <div className="text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-slate-900">{user?.fullName}</p>
                <p className="font-mono">
                  {user?.employeeCode} · {user?.branchName}
                </p>
                <p>{user?.email}</p>
                <p>Max Purchase Limit: INR {user?.maxPurchaseLimit}</p>
                <p>Roles: {user?.roles.join(', ')}</p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full min-h-[40px] rounded-lg border border-red-200 bg-red-50 text-xs font-semibold text-red-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </section>

            <section className="rounded-xl bg-white p-4 border border-slate-200 space-y-2.5">
              <h2 className="text-sm font-bold text-slate-900">Mobile App Settings</h2>
              <label className="block text-xs text-slate-700">
                JPEG Photo Compression Quality: <span className="font-mono font-bold">{compressionQuality}%</span>
                <input
                  type="range"
                  min={45}
                  max={95}
                  value={compressionQuality}
                  onChange={(e) => setCompressionQuality(Number(e.target.value))}
                  className="w-full mt-1"
                />
              </label>
              <button
                type="button"
                disabled={syncingOffline || offlineDrafts.length === 0}
                onClick={() => void handleSyncOfflineNow()}
                className="w-full min-h-[40px] rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 disabled:opacity-40 cursor-pointer"
              >
                Sync Offline Queue ({offlineDrafts.length})
              </button>
            </section>

            <section className="rounded-xl bg-white p-4 border border-slate-200">
              <div className="flex items-center gap-2 mb-3">
                <ScanBarcode className="h-5 w-5 text-slate-800" />
                <h2 className="text-sm font-semibold text-slate-900">Quick IMEI Verification</h2>
              </div>
              <form onSubmit={handleImeiSubmit} className="space-y-3">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={17}
                  value={imeiInput}
                  onChange={(e) => setImeiInput(e.target.value)}
                  placeholder="Enter 15-digit IMEI (e.g. 356938035643809)"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono focus:border-slate-900 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={imeiLoading || !imeiInput.trim()}
                  className="w-full min-h-[44px] rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {imeiLoading ? 'Checking...' : 'Validate & Check Records'}
                </button>
              </form>

              {imeiResult && (
                <div
                  className={`mt-3 rounded-lg p-3 text-xs border ${
                    imeiResult.isLuhnValid && imeiResult.disposition === 'CLEAR'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {imeiResult.isLuhnValid && imeiResult.disposition === 'CLEAR' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-amber-600" />
                    )}
                    <span>
                      {imeiResult.isLuhnValid ? `IMEI Valid (${imeiResult.disposition})` : imeiResult.error}
                    </span>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-xl bg-white p-4 border border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-5 w-5 text-slate-800" />
                  <h2 className="text-sm font-semibold text-slate-900">Supported Device Catalog</h2>
                </div>
                <span className="text-xs font-medium text-slate-500">{catalog.length} Brands</span>
              </div>
              <div className="space-y-2">
                {catalog.map((brand) => (
                  <div key={brand.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">{brand.name}</span>
                      <span className="text-xs text-slate-500">{brand.models.length} models</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {brand.models.map((m) => `${m.name} (${m.storageSpec})`).join(' · ')}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
