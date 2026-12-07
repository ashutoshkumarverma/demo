import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  type DuplicateSellerMatch,
  type KycProviderStatusDto,
  type KycProviderType,
  type PaginationMeta,
  type PartyRowDto,
  type SellerCategory,
  type SellerDetailDto,
  type SellerSummaryRow,
  type SellerVerificationQueueRowDto,
} from '@masq/api-contracts';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  FileWarning,
  Plus,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { downloadAuthorizedCsv } from '../utils/export-csv.ts';
import { formatDateTime, formatShortDate, statusBadgeClasses } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

interface AdminSellersPanelProps {
  mode?: 'sellers_parties' | 'verification_queue';
}

export function AdminSellersPanel({ mode = 'sellers_parties' }: AdminSellersPanelProps) {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canReadSellers = hasPermission('sellers:read');
  const canWriteSellers = hasPermission('sellers:write');
  const canVerifyKyc = hasPermission('kyc:verify');
  const canCaptureKyc = hasPermission('kyc:capture');
  const canManageSettings = hasPermission('settings:manage');
  const canExport = hasPermission('reports:read');

  const [subSection, setSubSection] = useState<'sellers' | 'parties'>('sellers');
  const [providerStatus, setProviderStatus] = useState<KycProviderStatusDto | null>(null);

  // Sellers Table State
  const [sellers, setSellers] = useState<SellerSummaryRow[]>([]);
  const [sellerPagination, setSellerPagination] = useState<PaginationMeta | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [kycFilter, setKycFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // Verification Queue State
  const [verifQueue, setVerifQueue] = useState<SellerVerificationQueueRowDto[]>([]);
  const [verifPagination, setVerifPagination] = useState<PaginationMeta | null>(null);
  const [verifSearch, setVerifSearch] = useState('');
  const [verifStatusFilter, setVerifStatusFilter] = useState('');
  const [verifProviderFilter, setVerifProviderFilter] = useState('');
  const [verifDateFrom, setVerifDateFrom] = useState('');
  const [verifDateTo, setVerifDateTo] = useState('');
  const [verifSortBy, setVerifSortBy] = useState('initiatedAt');
  const [verifSortOrder, setVerifSortOrder] = useState<'asc' | 'desc'>('desc');
  const [verifPage, setVerifPage] = useState(1);
  const [verifLimit, setVerifLimit] = useState(20);

  // Parties Directory State
  const [parties, setParties] = useState<PartyRowDto[]>([]);
  const [partyPagination, setPartyPagination] = useState<PaginationMeta | null>(null);
  const [partySearch, setPartySearch] = useState('');
  const [partyTypeFilter, setPartyTypeFilter] = useState('');
  const [partyDateFrom, setPartyDateFrom] = useState('');
  const [partyDateTo, setPartyDateTo] = useState('');
  const [partySortBy, setPartySortBy] = useState('createdAt');
  const [partySortOrder, setPartySortOrder] = useState<'asc' | 'desc'>('desc');
  const [partyPage, setPartyPage] = useState(1);
  const [partyLimit, setPartyLimit] = useState(20);
  const [showNewParty, setShowNewParty] = useState(false);
  const [newPartyType, setNewPartyType] = useState<'INDIVIDUAL' | 'DEALER' | 'BUSINESS' | 'INTERNAL_BRANCH'>('DEALER');
  const [newPartyLegalName, setNewPartyLegalName] = useState('');
  const [newPartyTradeName, setNewPartyTradeName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyEmail, setNewPartyEmail] = useState('');
  const [newPartyTax, setNewPartyTax] = useState('');

  // Detail & Form State
  const [selectedSeller, setSelectedSeller] = useState<SellerDetailDto | null>(null);
  const [sellerPurchases, setSellerPurchases] = useState<
    Array<{ id: string; transactionNumber: string; status: string; totalAmount: string; purchasedAt: string }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Registration Drawer State
  const [showRegister, setShowRegister] = useState(false);
  const [regType, setRegType] = useState<SellerCategory>('INDIVIDUAL');
  const [regName, setRegName] = useState('');
  const [regBusiness, setRegBusiness] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regLine1, setRegLine1] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regState, setRegState] = useState('');
  const [regPin, setRegPin] = useState('');
  const [dupMatches, setDupMatches] = useState<DuplicateSellerMatch[]>([]);

  // KYC Consent & Initiation State
  const [consentText, setConsentText] = useState(
    'I voluntarily consent to MAS Q TRADING verifying my identity via an authorised KYC provider or officially accepted alternative ID for used mobile device purchase compliance.',
  );
  const [consentId, setConsentId] = useState<string | null>(null);
  const [kycProvider, setKycProvider] = useState<KycProviderType>('SANDBOX_TEST_ADAPTER');
  const [docType, setDocType] = useState('AADHAAR_MASKED_LAST4');
  const [lastFour, setLastFour] = useState('');

  // Admin Edit / Review Notes
  const [editPhone, setEditPhone] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editReason, setEditReason] = useState('');
  const [reviewNotes, setReviewNotes] = useState('');

  const loadProviderStatus = useCallback(async () => {
    if (!canReadSellers) return;
    const statusRes = await authFetch<KycProviderStatusDto>(API_ROUTES.V1.SELLERS_KYC_STATUS);
    if (statusRes.success) setProviderStatus(statusRes.data);
  }, [authFetch, canReadSellers]);

  const loadSellers = useCallback(async () => {
    if (!canReadSellers) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sortBy,
        sortOrder,
      });
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter) params.set('sellerType', categoryFilter);
      if (kycFilter) params.set('verificationStatus', kycFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const listRes = await authFetch<SellerSummaryRow[]>(`${API_ROUTES.V1.SELLERS}?${params.toString()}`);
      if (!listRes.success) {
        setError(listRes.error.message);
      } else {
        setSellers(listRes.data);
        setSellerPagination(listRes.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, canReadSellers, categoryFilter, dateFrom, dateTo, kycFilter, limit, page, search, sortBy, sortOrder]);

  const loadVerificationQueue = useCallback(async () => {
    if (!canReadSellers) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(verifPage),
        limit: String(verifLimit),
        sortBy: verifSortBy,
        sortOrder: verifSortOrder,
      });
      if (verifSearch.trim()) params.set('search', verifSearch.trim());
      if (verifStatusFilter) params.set('status', verifStatusFilter);
      if (verifProviderFilter) params.set('provider', verifProviderFilter);
      if (verifDateFrom) params.set('dateFrom', verifDateFrom);
      if (verifDateTo) params.set('dateTo', verifDateTo);

      const res = await authFetch<SellerVerificationQueueRowDto[]>(
        `${API_ROUTES.V1.SELLERS_VERIFICATIONS}?${params.toString()}`,
      );
      if (!res.success) {
        setError(res.error.message);
      } else {
        setVerifQueue(res.data);
        setVerifPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [
    authFetch,
    canReadSellers,
    verifDateFrom,
    verifDateTo,
    verifLimit,
    verifPage,
    verifProviderFilter,
    verifSearch,
    verifSortBy,
    verifSortOrder,
    verifStatusFilter,
  ]);

  const loadParties = useCallback(async () => {
    if (!canReadSellers) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(partyPage),
        limit: String(partyLimit),
        sortBy: partySortBy,
        sortOrder: partySortOrder,
      });
      if (partySearch.trim()) params.set('search', partySearch.trim());
      if (partyTypeFilter) params.set('partyType', partyTypeFilter);
      if (partyDateFrom) params.set('dateFrom', partyDateFrom);
      if (partyDateTo) params.set('dateTo', partyDateTo);

      const res = await authFetch<PartyRowDto[]>(`${API_ROUTES.V1.PARTIES}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setParties(res.data);
        setPartyPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [
    authFetch,
    canReadSellers,
    partyDateFrom,
    partyDateTo,
    partyLimit,
    partyPage,
    partySearch,
    partySortBy,
    partySortOrder,
    partyTypeFilter,
  ]);

  useEffect(() => {
    void loadProviderStatus();
  }, [loadProviderStatus]);

  useEffect(() => {
    if (mode === 'verification_queue') {
      void loadVerificationQueue();
    } else if (subSection === 'parties') {
      void loadParties();
    } else {
      void loadSellers();
    }
  }, [loadParties, loadSellers, loadVerificationQueue, mode, subSection]);

  async function inspectSeller(sellerId: string) {
    setError(null);
    setNotice(null);
    setConsentId(null);
    const [detailRes, purchasesRes] = await Promise.all([
      authFetch<SellerDetailDto>(`${API_ROUTES.V1.SELLERS}/${sellerId}`),
      authFetch<Array<{ id: string; transactionNumber: string; status: string; totalAmount: string; purchasedAt: string }>>(
        `${API_ROUTES.V1.SELLERS}/${sellerId}/purchases`,
      ),
    ]);
    if (!detailRes.success) {
      setError(detailRes.error.message);
      return;
    }
    setSelectedSeller(detailRes.data);
    setEditPhone(detailRes.data.sensitiveAccessGranted ? detailRes.data.primaryPhone : '');
    setEditCity(detailRes.data.addresses[0]?.city ?? '');
    setSellerPurchases(purchasesRes.success ? purchasesRes.data : []);
  }

  async function handleCheckDuplicate() {
    setError(null);
    const params = new URLSearchParams();
    if (regPhone.trim()) params.set('primaryPhone', regPhone.trim());
    if (regName.trim()) params.set('fullName', regName.trim());
    if (regPin.trim()) params.set('postalCode', regPin.trim());
    const res = await authFetch<{ hasDuplicate: boolean; matches: DuplicateSellerMatch[] }>(
      `${API_ROUTES.V1.SELLERS_CHECK_DUPLICATE}?${params.toString()}`,
    );
    if (res.success) {
      setDupMatches(res.data.matches);
      if (!res.data.hasDuplicate) {
        setNotice('No duplicate seller matches found for phone or name + PIN.');
      }
    }
  }

  async function handleRegisterSeller(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const res = await authFetch<{ id: string; sellerCode: string }>(API_ROUTES.V1.SELLERS, {
      method: 'POST',
      body: JSON.stringify({
        sellerType: regType,
        fullName: regName,
        businessName: regBusiness || undefined,
        primaryPhone: regPhone,
        email: regEmail || undefined,
        address: {
          line1: regLine1,
          city: regCity,
          state: regState,
          postalCode: regPin,
        },
      }),
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setNotice(`Seller ${res.data.sellerCode} registered.`);
    setShowRegister(false);
    setRegName('');
    setRegBusiness('');
    setRegPhone('');
    setRegEmail('');
    setRegLine1('');
    setRegCity('');
    setRegState('');
    setRegPin('');
    setDupMatches([]);
    await loadSellers();
    await inspectSeller(res.data.id);
  }

  async function handleCreateParty(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const res = await authFetch<PartyRowDto>(API_ROUTES.V1.PARTIES, {
      method: 'POST',
      body: JSON.stringify({
        partyType: newPartyType,
        legalName: newPartyLegalName,
        tradeName: newPartyTradeName || undefined,
        primaryPhone: newPartyPhone,
        email: newPartyEmail || undefined,
        taxNumber: newPartyTax || undefined,
      }),
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setNotice(`Party ${res.data.partyCode} created.`);
    setShowNewParty(false);
    setNewPartyLegalName('');
    setNewPartyTradeName('');
    setNewPartyPhone('');
    setNewPartyEmail('');
    setNewPartyTax('');
    await loadParties();
  }

  async function handleUpdateSeller(event: FormEvent) {
    event.preventDefault();
    if (!selectedSeller) return;
    setError(null);
    setNotice(null);
    const res = await authFetch<SellerDetailDto>(`${API_ROUTES.V1.SELLERS}/${selectedSeller.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...(editPhone ? { primaryPhone: editPhone } : {}),
        ...(editCity ? { address: { city: editCity } } : {}),
        editReason: editReason || 'Admin seller verification update',
      }),
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setSelectedSeller(res.data);
    setEditReason('');
    setNotice('Seller updated and logged in audit trail.');
    await loadSellers();
  }

  async function handleRecordConsent() {
    if (!selectedSeller) return;
    setError(null);
    setNotice(null);
    const res = await authFetch<{ id: string; consentRef: string }>(
      `${API_ROUTES.V1.SELLERS}/${selectedSeller.id}/verifications/consent`,
      {
        method: 'POST',
        body: JSON.stringify({
          purpose: 'SELLER_IDENTITY_KYC',
          consentText,
          consentAccepted: true,
          capturedDevice: 'Admin Web Console',
        }),
      },
    );
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setConsentId(res.data.id);
    setNotice(`Explicit consent recorded (${res.data.consentRef}). Ready to initiate KYC.`);
    await inspectSeller(selectedSeller.id);
  }

  async function handleInitiateKyc(event: FormEvent) {
    event.preventDefault();
    if (!selectedSeller || !consentId) return;
    setError(null);
    setNotice(null);
    const res = await authFetch<{ verificationRef: string; status: string }>(
      `${API_ROUTES.V1.SELLERS}/${selectedSeller.id}/verifications/initiate`,
      {
        method: 'POST',
        body: JSON.stringify({
          consentId,
          provider: kycProvider,
          documentType: docType,
          maskedLastFour: lastFour,
        }),
      },
    );
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setLastFour('');
    setNotice(`Verification ${res.data.verificationRef} initiated (${res.data.status}).`);
    if (mode === 'verification_queue') {
      await loadVerificationQueue();
    } else {
      await loadSellers();
    }
    await inspectSeller(selectedSeller.id);
  }

  async function handleAdminReview(
    sellerId: string,
    verifId: string,
    outcome: 'VERIFIED' | 'FAILED' | 'MANUAL_REVIEW_REQUIRED',
  ) {
    setError(null);
    setNotice(null);
    const res = await authFetch<{ status: string }>(
      `${API_ROUTES.V1.SELLERS}/${sellerId}/verifications/${verifId}/complete`,
      {
        method: 'POST',
        body: JSON.stringify({
          mode: 'admin_review',
          outcome,
          reviewerNotes: reviewNotes || undefined,
          rejectionReason: outcome === 'FAILED' ? reviewNotes || 'Failed document review' : undefined,
        }),
      },
    );
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setReviewNotes('');
    setNotice(`Verification updated to ${res.data.status}.`);
    if (mode === 'verification_queue') {
      await loadVerificationQueue();
    } else {
      await loadSellers();
    }
    if (selectedSeller?.id === sellerId) {
      await inspectSeller(sellerId);
    }
  }

  async function handleRetentionEnforce() {
    setError(null);
    setNotice(null);
    const res = await authFetch<{ purgedCount: number }>(API_ROUTES.V1.SELLERS_RETENTION_ENFORCE, {
      method: 'POST',
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setNotice(`Retention enforcement finished: ${res.data.purgedCount} expired verification payload(s) purged.`);
  }

  async function handleExportSellers() {
    setExporting(true);
    setError(null);
    try {
      const ok = await downloadAuthorizedCsv(authFetchBlob, 'sellers', { search, dateFrom, dateTo });
      if (!ok) setError('Unable to export sellers CSV.');
    } finally {
      setExporting(false);
    }
  }

  function handleSellerSort(field: string) {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  }

  function handleVerifSort(field: string) {
    setVerifPage(1);
    if (verifSortBy === field) {
      setVerifSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setVerifSortBy(field);
      setVerifSortOrder('desc');
    }
  }

  function handlePartySort(field: string) {
    setPartyPage(1);
    if (partySortBy === field) {
      setPartySortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setPartySortBy(field);
      setPartySortOrder('asc');
    }
  }

  if (!canReadSellers) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your role does not include <span className="font-mono">sellers:read</span> access.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {providerStatus?.sandboxActive && providerStatus.warningBanner && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 leading-relaxed">
            <p className="font-bold uppercase tracking-wide text-amber-900">
              Non-Production KYC Notice · Sandbox / Test Adapter Active
            </p>
            <p className="mt-0.5">{providerStatus.warningBanner}</p>
          </div>
        </div>
      )}

      {mode === 'sellers_parties' && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubSection('sellers')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              subSection === 'sellers'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Registered Sellers</span>
          </button>
          <button
            type="button"
            onClick={() => setSubSection('parties')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              subSection === 'parties'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Counterparties & Branches</span>
          </button>
        </div>
      )}

      {mode === 'sellers_parties' && subSection === 'sellers' && (
        <>
          {showRegister && canWriteSellers && (
            <form onSubmit={handleRegisterSeller} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">New Seller Registration</h3>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleCheckDuplicate()}
                    className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                  >
                    Check Duplicate Seller
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRegister(false)}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
              {dupMatches.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-1">
                  <p className="font-semibold">Potential Duplicate Seller(s) Detected:</p>
                  {dupMatches.map((m) => (
                    <div key={m.id} className="flex items-center justify-between">
                      <span>
                        {m.fullName} ({m.sellerCode}) · {m.matchType} · {m.city} {m.postalCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowRegister(false);
                          void inspectSeller(m.id);
                        }}
                        className="font-semibold underline cursor-pointer"
                      >
                        Open Existing
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  value={regType}
                  onChange={(e) => setRegType(e.target.value as SellerCategory)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="INDIVIDUAL">Individual Seller</option>
                  <option value="DEALER">Mobile Dealer</option>
                  <option value="BUSINESS">Business / Company</option>
                  <option value="OTHER_AUTHORISED">Other Authorised Category</option>
                </select>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Full Name"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="Mobile Number (+91...)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums"
                />
                <input
                  type="text"
                  value={regBusiness}
                  onChange={(e) => setRegBusiness(e.target.value)}
                  placeholder="Business / Shop Name (optional)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="Email (optional)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={regLine1}
                  onChange={(e) => setRegLine1(e.target.value)}
                  placeholder="Street Address Line 1"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value)}
                  placeholder="City"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={regState}
                  onChange={(e) => setRegState(e.target.value)}
                  placeholder="State"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={regPin}
                  onChange={(e) => setRegPin(e.target.value)}
                  placeholder="6-digit PIN Code"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Save Seller Record
              </button>
            </form>
          )}

          <DataTableShell
            title="Seller Registry & KYC Directory"
            subtitle="Only masked IDs and provider references are stored; plaintext 12-digit Aadhaar numbers are strictly blocked."
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Search name, code, business, or phone..."
            dateFrom={dateFrom}
            dateTo={dateTo}
            onDateFromChange={(val) => {
              setDateFrom(val);
              setPage(1);
            }}
            onDateToChange={(val) => {
              setDateTo(val);
              setPage(1);
            }}
            filters={
              <>
                <select
                  aria-label="Filter by category"
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">All Categories</option>
                  <option value="INDIVIDUAL">Individual Seller</option>
                  <option value="DEALER">Mobile Dealer</option>
                  <option value="BUSINESS">Business / Company</option>
                  <option value="OTHER_AUTHORISED">Other Authorised</option>
                </select>
                <select
                  aria-label="Filter by KYC status"
                  value={kycFilter}
                  onChange={(e) => {
                    setKycFilter(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">All KYC Statuses</option>
                  <option value="PENDING">Pending</option>
                  <option value="MANUAL_REVIEW_REQUIRED">Manual Review Required</option>
                  <option value="VERIFIED">Verified</option>
                  <option value="FAILED">Failed</option>
                  <option value="EXPIRED">Expired</option>
                </select>
              </>
            }
            hasActiveFilters={Boolean(search || categoryFilter || kycFilter || dateFrom || dateTo)}
            onResetFilters={() => {
              setSearch('');
              setCategoryFilter('');
              setKycFilter('');
              setDateFrom('');
              setDateTo('');
              setPage(1);
            }}
            onRefresh={() => void loadSellers()}
            canExport={canExport}
            onExportCsv={() => void handleExportSellers()}
            exporting={exporting}
            headerActions={
              <>
                {canManageSettings && (
                  <button
                    type="button"
                    onClick={() => void handleRetentionEnforce()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <FileWarning className="h-3.5 w-3.5 text-slate-600" />
                    <span>Enforce Retention</span>
                  </button>
                )}
                {canWriteSellers && (
                  <button
                    type="button"
                    onClick={() => setShowRegister((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-amber-400" />
                    <span>{showRegister ? 'Close Form' : 'Register Seller'}</span>
                  </button>
                )}
              </>
            }
            loading={loading}
            error={error}
            notice={notice}
            isEmpty={sellers.length === 0}
            emptyTitle="No sellers registered yet"
            emptyDescription="Register individual sellers or mobile dealers to verify identity and issue purchases."
            pagination={sellerPagination}
            page={page}
            limit={limit}
            onPageChange={setPage}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
            columnCount={6}
          >
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <SortableTh label="Seller" field="fullName" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSellerSort} />
                  <SortableTh label="Category" field="sellerType" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSellerSort} />
                  <th className="py-2.5 pr-4 font-semibold">Location</th>
                  <th className="py-2.5 pr-4 font-semibold">KYC Status</th>
                  <th className="py-2.5 pr-4 font-semibold">Purchases</th>
                  <SortableTh label="Registered" field="createdAt" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSellerSort} />
                  <th className="py-2.5 text-right font-semibold">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sellers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">{s.fullName}</div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {s.sellerCode} · {s.primaryPhone}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-slate-700">
                      <div>{s.sellerType}</div>
                      {s.businessName && <div className="text-slate-500">{s.businessName}</div>}
                    </td>
                    <td className="py-3 pr-4 text-slate-600">
                      {s.city ? `${s.city}, ${s.state ?? ''}` : '—'}{' '}
                      {s.postalCode ? <span className="font-mono tabular-nums">· {s.postalCode}</span> : ''}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                          s.latestVerificationStatus,
                        )}`}
                      >
                        {s.latestVerificationStatus}
                      </span>
                      {s.isSandboxVerification && (
                        <span className="block mt-0.5 text-[10px] font-mono text-amber-700">SANDBOX TEST</span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-700">{s.purchaseCount}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatShortDate(s.createdAt)}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void inspectSeller(s.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Manage & KYC</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </>
      )}

      {mode === 'sellers_parties' && subSection === 'parties' && (
        <>
          {showNewParty && canWriteSellers && (
            <form onSubmit={handleCreateParty} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Register Counterparty / Dealer Branch</h3>
                <button
                  type="button"
                  onClick={() => setShowNewParty(false)}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  value={newPartyType}
                  onChange={(e) => setNewPartyType(e.target.value as typeof newPartyType)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="DEALER">Dealer</option>
                  <option value="BUSINESS">Business</option>
                  <option value="INTERNAL_BRANCH">Internal Branch</option>
                  <option value="INDIVIDUAL">Individual</option>
                </select>
                <input
                  type="text"
                  required
                  value={newPartyLegalName}
                  onChange={(e) => setNewPartyLegalName(e.target.value)}
                  placeholder="Legal Name *"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="tel"
                  required
                  value={newPartyPhone}
                  onChange={(e) => setNewPartyPhone(e.target.value)}
                  placeholder="Primary Phone *"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  value={newPartyTradeName}
                  onChange={(e) => setNewPartyTradeName(e.target.value)}
                  placeholder="Trade / Shop Name"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="email"
                  value={newPartyEmail}
                  onChange={(e) => setNewPartyEmail(e.target.value)}
                  placeholder="Email"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newPartyTax}
                  onChange={(e) => setNewPartyTax(e.target.value)}
                  placeholder="GSTIN / Tax Reference"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Create Party Record
              </button>
            </form>
          )}

          <DataTableShell
            title="Parties & Logistics Counterparties"
            subtitle="Registered business entities, dealer partners, and internal branches used on delivery challans and settlements."
            search={partySearch}
            onSearchChange={(val) => {
              setPartySearch(val);
              setPartyPage(1);
            }}
            searchPlaceholder="Search legal name, trade name, party code, phone, or GSTIN..."
            dateFrom={partyDateFrom}
            dateTo={partyDateTo}
            onDateFromChange={(val) => {
              setPartyDateFrom(val);
              setPartyPage(1);
            }}
            onDateToChange={(val) => {
              setPartyDateTo(val);
              setPartyPage(1);
            }}
            filters={
              <select
                aria-label="Filter by party type"
                value={partyTypeFilter}
                onChange={(e) => {
                  setPartyTypeFilter(e.target.value);
                  setPartyPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">All Party Types</option>
                <option value="DEALER">Dealer</option>
                <option value="BUSINESS">Business</option>
                <option value="INTERNAL_BRANCH">Internal Branch</option>
                <option value="INDIVIDUAL">Individual</option>
              </select>
            }
            hasActiveFilters={Boolean(partySearch || partyTypeFilter || partyDateFrom || partyDateTo)}
            onResetFilters={() => {
              setPartySearch('');
              setPartyTypeFilter('');
              setPartyDateFrom('');
              setPartyDateTo('');
              setPartyPage(1);
            }}
            onRefresh={() => void loadParties()}
            headerActions={
              canWriteSellers && (
                <button
                  type="button"
                  onClick={() => setShowNewParty((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-amber-400" />
                  <span>{showNewParty ? 'Close Form' : 'Add Party'}</span>
                </button>
              )
            }
            loading={loading}
            error={error}
            notice={notice}
            isEmpty={parties.length === 0}
            emptyTitle="No parties recorded"
            emptyDescription="Add courier counterparties, inter-state dealers, or internal receiving branches."
            pagination={partyPagination}
            page={partyPage}
            limit={partyLimit}
            onPageChange={setPartyPage}
            onLimitChange={(nextLimit) => {
              setPartyLimit(nextLimit);
              setPartyPage(1);
            }}
            columnCount={5}
          >
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <SortableTh label="Party Code" field="partyCode" sortBy={partySortBy} sortOrder={partySortOrder} onSort={handlePartySort} />
                  <SortableTh label="Legal / Trade Name" field="legalName" sortBy={partySortBy} sortOrder={partySortOrder} onSort={handlePartySort} />
                  <SortableTh label="Type" field="partyType" sortBy={partySortBy} sortOrder={partySortOrder} onSort={handlePartySort} />
                  <th className="py-2.5 pr-4 font-semibold">Phone & Tax ID</th>
                  <SortableTh label="Created" field="createdAt" sortBy={partySortBy} sortOrder={partySortOrder} onSort={handlePartySort} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {parties.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-4 font-mono font-bold text-slate-900">{p.partyCode}</td>
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-slate-900">{p.legalName}</div>
                      {p.tradeName && <div className="text-slate-500">{p.tradeName}</div>}
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-700">{p.partyType}</td>
                    <td className="py-3 pr-4 font-mono text-slate-600">
                      <div>{p.primaryPhone}</div>
                      {p.taxNumber && <div className="text-[11px] text-slate-500">Tax: {p.taxNumber}</div>}
                    </td>
                    <td className="py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatShortDate(p.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DataTableShell>
        </>
      )}

      {mode === 'verification_queue' && (
        <DataTableShell
          title="Seller KYC Verification Review Queue"
          subtitle="Track every consent-backed KYC submission, inspect verification provider telemetry, and execute authorised manual reviews."
          search={verifSearch}
          onSearchChange={(val) => {
            setVerifSearch(val);
            setVerifPage(1);
          }}
          searchPlaceholder="Search verification ref, seller name, seller code, or document..."
          dateFrom={verifDateFrom}
          dateTo={verifDateTo}
          onDateFromChange={(val) => {
            setVerifDateFrom(val);
            setVerifPage(1);
          }}
          onDateToChange={(val) => {
            setVerifDateTo(val);
            setVerifPage(1);
          }}
          filters={
            <>
              <select
                aria-label="Filter by verification status"
                value={verifStatusFilter}
                onChange={(e) => {
                  setVerifStatusFilter(e.target.value);
                  setVerifPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">All KYC Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="MANUAL_REVIEW_REQUIRED">Manual Review Required</option>
                <option value="VERIFIED">Verified</option>
                <option value="FAILED">Failed</option>
                <option value="EXPIRED">Expired</option>
              </select>
              <select
                aria-label="Filter by KYC provider"
                value={verifProviderFilter}
                onChange={(e) => {
                  setVerifProviderFilter(e.target.value);
                  setVerifPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">All Providers</option>
                <option value="SANDBOX_TEST_ADAPTER">Sandbox Adapter</option>
                <option value="OFFICIALLY_ACCEPTED_ALT_ID">Official Alt ID</option>
                <option value="DIGILOCKER">DigiLocker</option>
                <option value="APPROVED_KYC_PARTNER">Approved Partner</option>
              </select>
            </>
          }
          hasActiveFilters={Boolean(verifSearch || verifStatusFilter || verifProviderFilter || verifDateFrom || verifDateTo)}
          onResetFilters={() => {
            setVerifSearch('');
            setVerifStatusFilter('');
            setVerifProviderFilter('');
            setVerifDateFrom('');
            setVerifDateTo('');
            setVerifPage(1);
          }}
          onRefresh={() => void loadVerificationQueue()}
          headerActions={
            canManageSettings && (
              <button
                type="button"
                onClick={() => void handleRetentionEnforce()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <FileWarning className="h-3.5 w-3.5 text-slate-600" />
                <span>Enforce Retention</span>
              </button>
            )
          }
          loading={loading}
          error={error}
          notice={notice}
          isEmpty={verifQueue.length === 0}
          emptyTitle="No verification records match filters"
          emptyDescription="KYC initiation requests from staff or seller onboarding will appear here for audit and manual verification."
          pagination={verifPagination}
          page={verifPage}
          limit={verifLimit}
          onPageChange={setVerifPage}
          onLimitChange={(nextLimit) => {
            setVerifLimit(nextLimit);
            setVerifPage(1);
          }}
          columnCount={6}
        >
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 uppercase text-slate-500">
                <SortableTh
                  label="Verification Ref"
                  field="verificationRef"
                  sortBy={verifSortBy}
                  sortOrder={verifSortOrder}
                  onSort={handleVerifSort}
                />
                <th className="py-2.5 pr-4 font-semibold">Seller</th>
                <th className="py-2.5 pr-4 font-semibold">Document & Adapter</th>
                <SortableTh
                  label="Status"
                  field="status"
                  sortBy={verifSortBy}
                  sortOrder={verifSortOrder}
                  onSort={handleVerifSort}
                />
                <SortableTh
                  label="Initiated"
                  field="initiatedAt"
                  sortBy={verifSortBy}
                  sortOrder={verifSortOrder}
                  onSort={handleVerifSort}
                />
                <th className="py-2.5 text-right font-semibold">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {verifQueue.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-4">
                    <div className="font-mono font-bold text-slate-900">{row.verificationRef}</div>
                    {row.isSandboxVerification && (
                      <span className="text-[10px] font-mono text-amber-700">SANDBOX TEST</span>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{row.sellerName}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {row.sellerCode} · {row.sellerType}
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-mono text-slate-800">
                      {row.documentType} ({row.maskedIdentifier})
                    </div>
                    <div className="text-[11px] text-slate-500">{row.verificationProvider}</div>
                  </td>
                  <td className="py-3 pr-4">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                        row.status,
                      )}`}
                    >
                      {row.status}
                    </span>
                    {row.rejectionReason && (
                      <div className="mt-0.5 text-[11px] text-red-700">{row.rejectionReason}</div>
                    )}
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {formatDateTime(row.initiatedAt)}
                  </td>
                  <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                    {canVerifyKyc && row.status !== 'VERIFIED' && (
                      <button
                        type="button"
                        onClick={() => void handleAdminReview(row.sellerId, row.id, 'VERIFIED')}
                        className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void inspectSeller(row.sellerId)}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      <Eye className="h-3 w-3" />
                      <span>Inspect</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTableShell>
      )}

      {selectedSeller && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-mono text-slate-500">
                {selectedSeller.sellerCode} · {selectedSeller.sellerType} ·{' '}
                {selectedSeller.sensitiveAccessGranted ? 'Full KYC Access' : 'Masked Read-Only View'}
              </p>
              <h3 className="text-lg font-bold text-slate-900">{selectedSeller.fullName}</h3>
              <p className="text-xs text-slate-600">
                Phone: <span className="font-mono tabular-nums">{selectedSeller.primaryPhone}</span> · Address:{' '}
                {selectedSeller.addresses[0]?.line1}, {selectedSeller.addresses[0]?.city}{' '}
                {selectedSeller.addresses[0]?.postalCode}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-xs text-right">
                <p className="font-semibold text-slate-900">
                  KYC: <span className="font-mono">{selectedSeller.latestVerificationStatus}</span>
                </p>
                {selectedSeller.retentionUntil && (
                  <p className="text-slate-500 font-mono tabular-nums">
                    Retention Until: {selectedSeller.retentionUntil.slice(0, 10)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedSeller(null)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {canCaptureKyc && (
              <div className="space-y-4">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-slate-800" />
                  <span>KYC Consent & Verification Initiation</span>
                </h4>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">1. Seller Consent Text</label>
                  <textarea
                    rows={2}
                    value={consentText}
                    onChange={(e) => setConsentText(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleRecordConsent()}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    Record Explicit Seller Consent
                  </button>
                  {consentId && (
                    <p className="text-xs font-medium text-emerald-700">
                      Active consent captured for session. Proceed to step 2.
                    </p>
                  )}
                </div>

                <form onSubmit={handleInitiateKyc} className="space-y-2.5 pt-2 border-t border-slate-100">
                  <label className="block text-xs font-semibold text-slate-700">2. Verification Adapter & Masked ID</label>
                  <select
                    value={kycProvider}
                    onChange={(e) => setKycProvider(e.target.value as KycProviderType)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="SANDBOX_TEST_ADAPTER">Sandbox / Test Adapter (Non-Production Simulation)</option>
                    <option value="OFFICIALLY_ACCEPTED_ALT_ID">Officially Accepted Alternative ID (Manual Review)</option>
                    <option value="DIGILOCKER">DigiLocker Gateway (Requires Secret Config)</option>
                    <option value="APPROVED_KYC_PARTNER">Approved KYC Partner (Requires Secret Config)</option>
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="AADHAAR_MASKED_LAST4">Aadhaar (Last 4 Digits Only)</option>
                      <option value="PAN_CARD">PAN Card (Last 4)</option>
                      <option value="DRIVING_LICENCE">Driving Licence (Last 4)</option>
                      <option value="PASSPORT">Passport (Last 4)</option>
                      <option value="BUSINESS_GSTIN">Business GSTIN (Last 4)</option>
                    </select>
                    <input
                      type="text"
                      required
                      maxLength={4}
                      minLength={4}
                      value={lastFour}
                      onChange={(e) => setLastFour(e.target.value)}
                      placeholder="Last 4 digits/chars"
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono uppercase"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!consentId}
                    className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                  >
                    Initiate KYC Verification
                  </button>
                </form>
              </div>
            )}

            {canWriteSellers && (
              <form onSubmit={handleUpdateSeller} className="space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Edit Seller Record (Audit Logged)</h4>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="Primary Phone (optional change)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    placeholder="City"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <input
                  type="text"
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Mandatory audit reason for update..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  Save Update with Audit Entry
                </button>
              </form>
            )}
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h4 className="text-sm font-bold text-slate-900">Verification History & Admin Review</h4>
              {canVerifyKyc && (
                <input
                  type="text"
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Optional reviewer note / rejection reason..."
                  className="sm:w-72 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              )}
            </div>
            {selectedSeller.verifications.length === 0 ? (
              <p className="text-xs text-slate-500">No KYC verification attempts initiated for this seller yet.</p>
            ) : (
              <div className="space-y-2">
                {selectedSeller.verifications.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-lg border border-slate-200 p-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5 text-xs">
                      <div className="font-semibold text-slate-900 flex items-center gap-2">
                        {v.status === 'VERIFIED' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : v.status === 'FAILED' ? (
                          <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        <span className="font-mono">{v.verificationRef}</span>
                        <span>· {v.status}</span>
                        {v.isSandboxVerification && <span className="font-mono text-amber-700">· SANDBOX TEST</span>}
                      </div>
                      <p className="text-slate-600">
                        {v.verificationProvider} · {v.documentType} · ID:{' '}
                        <span className="font-mono">{v.maskedIdentifier}</span>
                      </p>
                      {v.rejectionReason && <p className="text-red-700">Reason: {v.rejectionReason}</p>}
                    </div>

                    {canVerifyKyc && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleAdminReview(selectedSeller.id, v.id, 'VERIFIED')}
                          className="rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdminReview(selectedSeller.id, v.id, 'FAILED')}
                          className="rounded border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-4 border-t border-slate-100">
            <h4 className="text-sm font-bold text-slate-900">Seller Purchase History</h4>
            {sellerPurchases.length === 0 ? (
              <p className="text-xs text-slate-500">No purchase transactions recorded for this seller yet.</p>
            ) : (
              <div className="space-y-1.5">
                {sellerPurchases.map((p) => (
                  <div key={p.id} className="flex items-center justify-between text-xs border border-slate-100 rounded-lg px-3 py-2">
                    <span className="font-mono font-semibold text-slate-900">
                      {p.transactionNumber} · {p.status}
                    </span>
                    <span className="font-mono tabular-nums text-slate-700">INR {p.totalAmount}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
