import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  API_ROUTES,
  type ChallanCustomFieldDef,
  type ChallanFieldConfigDto,
  type ChallanVerificationDto,
  type DeliveryChallanRecordDto,
  type DocumentTemplateDto,
  type PaginationMeta,
  type UploadedDocumentResult,
} from '@masq/api-contracts';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileCheck2,
  FilePlus2,
  ImagePlus,
  Plus,
  SearchCheck,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ProtectedDocumentImage } from '../../../../src/components/ProtectedDocumentImage.tsx';
import { ReceiptActionsBar } from '../../../../src/components/ReceiptActionsBar.tsx';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { downloadAuthorizedCsv } from '../utils/export-csv.ts';
import { formatShortDate, statusBadgeClasses } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

type SubTab = 'history' | 'templates';

interface AdminDeliveryChallansPanelProps {
  mode?: SubTab;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function previewNumberingFormat(fmt: string): string {
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  return (fmt || 'MQT-DC-{YYYY}{MM}{DD}-{SEQ}')
    .replace(/\{PREFIX\}/g, 'MQT-DC')
    .replace(/\{YYYY\}/g, yyyy)
    .replace(/\{YY\}/g, yyyy.slice(-2))
    .replace(/\{MM\}/g, String(now.getUTCMonth() + 1).padStart(2, '0'))
    .replace(/\{DD\}/g, String(now.getUTCDate()).padStart(2, '0'))
    .replace(/\{SEQ\}/g, '0001')
    .replace(/\{RAND\}/g, 'A4F9')
    .toUpperCase();
}

const DEFAULT_FIELD_CONFIG: ChallanFieldConfigDto = {
  showPurchaseRef: true,
  showShipmentRef: true,
  showCourierTracking: true,
  showDeclaredValue: false,
  showTaxNotice: true,
  showImeiSerial: true,
  showColor: true,
  customFields: [],
};

export function AdminDeliveryChallansPanel({ mode }: AdminDeliveryChallansPanelProps) {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canManageTemplates = hasPermission('settings:manage');
  const canManageChallans = hasPermission('challans:manage');
  const canReadChallans = hasPermission('challans:read') || canManageChallans;
  const canExport = hasPermission('reports:read');

  const activeMode: SubTab = mode ?? 'history';
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // History state
  const [challans, setChallans] = useState<DeliveryChallanRecordDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [selectedChallan, setSelectedChallan] = useState<DeliveryChallanRecordDto | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('challanDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [verifyRef, setVerifyRef] = useState('');
  const [verifyResult, setVerifyResult] = useState<ChallanVerificationDto | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Template management state
  const [templates, setTemplates] = useState<DocumentTemplateDto[]>([]);
  const [creatingNew, setCreatingNew] = useState(false);
  const [selectedTplId, setSelectedTplId] = useState('');
  const [tplCode, setTplCode] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplDocType, setTplDocType] = useState('INTER_STATE_INWARD_COURIER');
  const [tplNumberFormat, setTplNumberFormat] = useState('MQT-DC-{YYYY}{MM}{DD}-{SEQ}');
  const [tplCompanyName, setTplCompanyName] = useState('MAS Q TRADING');
  const [tplTagline, setTplTagline] = useState('');
  const [tplAddress, setTplAddress] = useState('Sector 63, Noida, Gautam Buddha Nagar, Uttar Pradesh — 201301');
  const [tplTaxNumber, setTplTaxNumber] = useState('');
  const [tplPhone, setTplPhone] = useState('');
  const [tplEmail, setTplEmail] = useState('');
  const [tplSignatoryName, setTplSignatoryName] = useState('');
  const [tplSignatoryTitle, setTplSignatoryTitle] = useState('');
  const [tplSigMode, setTplSigMode] = useState<'VISUAL_SPECIMEN_IMAGE' | 'APPROVED_DSC_PENDING' | 'APPROVED_DSC_PROVIDER'>('VISUAL_SPECIMEN_IMAGE');
  const [tplFooter, setTplFooter] = useState('');
  const [tplComplianceNotice, setTplComplianceNotice] = useState('');
  const [tplIsDefault, setTplIsDefault] = useState(false);
  const [tplFields, setTplFields] = useState<ChallanFieldConfigDto>(DEFAULT_FIELD_CONFIG);
  const [tplLogoFileId, setTplLogoFileId] = useState<string | null>(null);
  const [tplLogoUrl, setTplLogoUrl] = useState<string | null>(null);
  const [tplStampFileId, setTplStampFileId] = useState<string | null>(null);
  const [tplStampUrl, setTplStampUrl] = useState<string | null>(null);
  const [tplLetterheadFileId, setTplLetterheadFileId] = useState<string | null>(null);
  const [tplLetterheadUrl, setTplLetterheadUrl] = useState<string | null>(null);
  const [tplLetterheadMime, setTplLetterheadMime] = useState<string | null>(null);
  const [tplSigFileId, setTplSigFileId] = useState<string | null>(null);
  const [tplSigUrl, setTplSigUrl] = useState<string | null>(null);

  const [newCustomKey, setNewCustomKey] = useState('');
  const [newCustomLabel, setNewCustomLabel] = useState('');

  const applyTemplateToForm = useCallback((tpl: DocumentTemplateDto) => {
    setCreatingNew(false);
    setSelectedTplId(tpl.id);
    setTplCode(tpl.templateCode);
    setTplName(tpl.name);
    setTplDocType(tpl.challanDocType);
    setTplNumberFormat(tpl.numberingFormat);
    setTplCompanyName(tpl.companyName);
    setTplTagline(tpl.tagline ?? '');
    setTplAddress(tpl.addressLine);
    setTplTaxNumber(tpl.taxNumber ?? '');
    setTplPhone(tpl.contactPhone ?? '');
    setTplEmail(tpl.contactEmail ?? '');
    setTplSignatoryName(tpl.authorisedSignatoryName ?? '');
    setTplSignatoryTitle(tpl.authorisedSignatoryTitle ?? '');
    setTplSigMode((tpl.signatureMode as typeof tplSigMode) || 'VISUAL_SPECIMEN_IMAGE');
    setTplFooter(tpl.footerText ?? '');
    setTplComplianceNotice(tpl.complianceNotice ?? '');
    setTplIsDefault(tpl.isDefault);
    setTplFields(tpl.fieldConfig ?? DEFAULT_FIELD_CONFIG);
    setTplLogoFileId(tpl.logoFileId);
    setTplLogoUrl(tpl.logoContentUrl);
    setTplStampFileId(tpl.stampFileId);
    setTplStampUrl(tpl.stampContentUrl);
    setTplLetterheadFileId(tpl.letterheadFileId);
    setTplLetterheadUrl(tpl.letterheadContentUrl);
    setTplLetterheadMime(tpl.letterheadMimeType);
    setTplSigFileId(tpl.signatureFileId);
    setTplSigUrl(tpl.signatureContentUrl);
  }, []);

  const loadChallans = useCallback(async () => {
    if (activeMode !== 'history' || !canReadChallans) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sortBy,
        sortOrder,
      });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter) params.set('status', statusFilter);
      if (docTypeFilter) params.set('documentType', docTypeFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch<DeliveryChallanRecordDto[]>(`${API_ROUTES.V1.CHALLANS}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setChallans(res.data);
        setPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [activeMode, authFetch, canReadChallans, dateFrom, dateTo, docTypeFilter, limit, page, search, sortBy, sortOrder, statusFilter]);

  const loadTemplates = useCallback(async () => {
    if (activeMode !== 'templates') return;
    const res = await authFetch<DocumentTemplateDto[]>(
      `${API_ROUTES.V1.DOCUMENTS_TEMPLATES}?templateType=DELIVERY_CHALLAN`,
    );
    if (res.success) {
      setTemplates(res.data);
      if (!creatingNew && res.data.length > 0) {
        const chosen = res.data.find((t) => t.id === selectedTplId) ?? res.data.find((t) => t.isDefault) ?? res.data[0];
        if (chosen) applyTemplateToForm(chosen);
      }
    }
  }, [activeMode, applyTemplateToForm, authFetch, creatingNew, selectedTplId]);

  useEffect(() => {
    void loadChallans();
    void loadTemplates();
  }, [loadChallans, loadTemplates]);

  async function handleStatusUpdate(id: string, action: 'DISPATCH' | 'MARK_RECEIVED' | 'CANCEL', reason?: string) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<DeliveryChallanRecordDto>(`${API_ROUTES.V1.CHALLANS}/${id}/status`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setCancellingId(null);
      setCancelReason('');
      setNotice(`Challan ${res.data.challanNumber} updated to ${res.data.status}.`);
      await loadChallans();
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyChallan(event: FormEvent) {
    event.preventDefault();
    if (!verifyRef.trim()) return;
    setError(null);
    setVerifyResult(null);
    setBusy(true);
    try {
      const res = await authFetch<ChallanVerificationDto>(
        `${API_ROUTES.V1.CHALLANS_VERIFY}?ref=${encodeURIComponent(verifyRef.trim())}`,
      );
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setVerifyResult(res.data);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportChallans() {
    setExporting(true);
    setError(null);
    try {
      const ok = await downloadAuthorizedCsv(authFetchBlob, 'challans', {
        search,
        status: statusFilter,
        dateFrom,
        dateTo,
      });
      if (!ok) setError('Unable to export delivery challans CSV.');
    } finally {
      setExporting(false);
    }
  }

  function handleSort(field: string) {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  }

  async function handleAssetUpload(
    category: 'COMPANY_LOGO' | 'COMPANY_STAMP' | 'LETTERHEAD_ASSET' | 'SIGNATURE_PNG',
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const mimeType =
      file.type === 'application/pdf'
        ? 'application/pdf'
        : file.type === 'image/jpeg'
          ? 'image/jpeg'
          : 'image/png';

    if (category !== 'LETTERHEAD_ASSET' && mimeType === 'application/pdf') {
      setError('Logo, Stamp, and Signature assets must be PNG or JPEG images.');
      return;
    }

    setError(null);
    setBusy(true);
    try {
      const base64Data = await fileToBase64(file);
      const res = await authFetch<UploadedDocumentResult>(API_ROUTES.V1.DOCUMENTS_UPLOAD, {
        method: 'POST',
        body: JSON.stringify({
          category,
          fileName: file.name,
          mimeType,
          base64Data,
        }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      if (category === 'COMPANY_LOGO') {
        setTplLogoFileId(res.data.id);
        setTplLogoUrl(res.data.contentUrl);
      } else if (category === 'COMPANY_STAMP') {
        setTplStampFileId(res.data.id);
        setTplStampUrl(res.data.contentUrl);
      } else if (category === 'LETTERHEAD_ASSET') {
        setTplLetterheadFileId(res.data.id);
        setTplLetterheadUrl(res.data.contentUrl);
        setTplLetterheadMime(res.data.mimeType);
      } else {
        setTplSigFileId(res.data.id);
        setTplSigUrl(res.data.contentUrl);
      }
      setNotice(`Uploaded ${file.name}. Save template configuration to apply it to newly generated challans.`);
    } finally {
      setBusy(false);
    }
  }

  function startNewTemplate() {
    setCreatingNew(true);
    setSelectedTplId('');
    setTplCode('');
    setTplName('');
    setTplDocType('CUSTOM');
    setTplNumberFormat('MQT-DC-{YYYY}{MM}{DD}-{SEQ}');
    setTplCompanyName('MAS Q TRADING');
    setTplTagline('Used Mobile Procurement & Logistics Division');
    setTplAddress('Sector 63, Noida, Gautam Buddha Nagar, Uttar Pradesh — 201301');
    setTplTaxNumber('');
    setTplPhone('');
    setTplEmail('logistics@masqtrading.local');
    setTplSignatoryName('Authorised Signatory — MAS Q TRADING');
    setTplSignatoryTitle('Operations Lead (Noida)');
    setTplSigMode('VISUAL_SPECIMEN_IMAGE');
    setTplFooter('Goods covered by this delivery challan are in transit for internal verification / procurement.');
    setTplComplianceNotice(
      'STATUTORY NOTICE: This Delivery Challan does NOT replace a GST Tax Invoice. Static signature image is not a legally certified DSC.',
    );
    setTplIsDefault(false);
    setTplFields(DEFAULT_FIELD_CONFIG);
  }

  function addCustomFieldDef() {
    const cleanKey = newCustomKey.trim().replace(/[^A-Za-z0-9_]/g, '_');
    const cleanLabel = newCustomLabel.trim();
    if (!cleanKey || !cleanLabel) return;
    if (tplFields.customFields.some((c) => c.key === cleanKey)) return;
    const nextField: ChallanCustomFieldDef = { key: cleanKey, label: cleanLabel, required: false };
    setTplFields((prev) => ({ ...prev, customFields: [...prev.customFields, nextField] }));
    setNewCustomKey('');
    setNewCustomLabel('');
  }

  async function handleSaveTemplate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const payload = {
        ...(creatingNew ? { templateCode: tplCode, templateType: 'DELIVERY_CHALLAN' } : {}),
        name: tplName,
        challanDocType: tplDocType,
        numberingFormat: tplNumberFormat,
        companyName: tplCompanyName,
        tagline: tplTagline || null,
        addressLine: tplAddress,
        taxNumber: tplTaxNumber || null,
        contactPhone: tplPhone || null,
        contactEmail: tplEmail || null,
        authorisedSignatoryName: tplSignatoryName || null,
        authorisedSignatoryTitle: tplSignatoryTitle || null,
        signatureMode: tplSigMode,
        footerText: tplFooter || null,
        complianceNotice: tplComplianceNotice || null,
        fieldConfig: tplFields,
        logoFileId: tplLogoFileId,
        stampFileId: tplStampFileId,
        letterheadFileId: tplLetterheadFileId,
        signatureFileId: tplSigFileId,
        isDefault: tplIsDefault,
      };

      const res = creatingNew
        ? await authFetch<DocumentTemplateDto>(API_ROUTES.V1.DOCUMENTS_TEMPLATES, {
            method: 'POST',
            body: JSON.stringify(payload),
          })
        : await authFetch<DocumentTemplateDto>(`${API_ROUTES.V1.DOCUMENTS_TEMPLATES}/${selectedTplId}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });

      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setCreatingNew(false);
      setSelectedTplId(res.data.id);
      setNotice(`Delivery Challan template "${res.data.name}" saved.`);
      await loadTemplates();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
        <div className="space-y-0.5">
          <p className="font-bold">Legal & Chartered Accountant (CA) Review Requirement</p>
          <p>
            Not every used-phone movement shares the same tax/transit format. Configure document types and fields carefully with your CA. Static signature images uploaded here serve as visual specimen signatures only and do not constitute a legally certified DSC. Delivery challans do not replace GST invoices or applicable e-Way Bills.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{notice}</span>
        </div>
      )}

      {activeMode === 'history' && (
        !canReadChallans ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Your role does not include <span className="font-mono">challans:read</span> permission.
          </div>
        ) : (
          <div className="space-y-6">
            <form onSubmit={handleVerifyChallan} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center gap-2">
                <SearchCheck className="h-5 w-5 text-slate-800" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Verify Delivery Challan Authenticity</h2>
                  <p className="text-xs text-slate-500">
                    Lookup by Challan Number or Verification Code (MQT-DCV-...) to verify SHA-256 PDF vault integrity.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={verifyRef}
                  onChange={(e) => setVerifyRef(e.target.value)}
                  placeholder="Enter MQT-DC-... or MQT-DCV-..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Verify Challan
                </button>
              </div>
              {verifyResult && (
                <div
                  className={`rounded-lg border p-3 text-xs space-y-1 ${
                    verifyResult.valid
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-amber-200 bg-amber-50 text-amber-900'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    <ShieldCheck className="h-4 w-4" />
                    <span>{verifyResult.message}</span>
                  </div>
                  <p className="font-mono text-[11px]">
                    {verifyResult.challan.dispatchingPartyName} → {verifyResult.challan.receivingPartyName} · Devices:{' '}
                    {verifyResult.challan.items.length} · SHA-256: {verifyResult.checksumVerified ? 'PASS' : 'FAIL'}
                  </p>
                </div>
              )}
            </form>

            <DataTableShell
              title="Delivery Challans History"
              subtitle="Generated from purchase transactions or dispatch lots with preloaded company letterhead and courier tracking. Open any purchase in Purchases to issue a new challan."
              search={search}
              onSearchChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              searchPlaceholder="Search challan #, tracking #, courier, party, purchase #, or IMEI..."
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
                    aria-label="Filter by challan status"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">All Statuses</option>
                    <option value="DRAFT">DRAFT</option>
                    <option value="DISPATCHED">DISPATCHED</option>
                    <option value="RECEIVED">RECEIVED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                  <select
                    aria-label="Filter by document type"
                    value={docTypeFilter}
                    onChange={(e) => {
                      setDocTypeFilter(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">All Document Types</option>
                    <option value="INTER_STATE_INWARD_COURIER">Inter-State Inward Courier</option>
                    <option value="BRANCH_TRANSFER">Branch Transfer</option>
                    <option value="INTRA_STATE_PICKUP">Intra-State Pickup</option>
                    <option value="JOB_WORK_REPAIR">Repair Transit</option>
                    <option value="RETURN_DISPATCH">Return Dispatch</option>
                  </select>
                </>
              }
              hasActiveFilters={Boolean(search || statusFilter || docTypeFilter || dateFrom || dateTo)}
              onResetFilters={() => {
                setSearch('');
                setStatusFilter('');
                setDocTypeFilter('');
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
              onRefresh={() => void loadChallans()}
              canExport={canExport}
              onExportCsv={() => void handleExportChallans()}
              exporting={exporting}
              loading={loading}
              isEmpty={challans.length === 0}
              emptyTitle="No delivery challans match filters"
              emptyDescription="Issue a delivery challan from any purchase transaction to track inter-state courier shipments."
              pagination={pagination}
              page={page}
              limit={limit}
              onPageChange={setPage}
              onLimitChange={(next) => {
                setLimit(next);
                setPage(1);
              }}
              columnCount={6}
            >
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <SortableTh label="Challan & Date" field="challanDate" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
                    <th className="py-2.5 pr-3 font-semibold">Route (Origin → Destination)</th>
                    <th className="py-2.5 pr-3 font-semibold">Courier & Refs</th>
                    <SortableTh label="Status & Lifecycle" field="status" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
                    <th className="py-2.5 pr-3 font-semibold">PDF Actions</th>
                    <th className="py-2.5 text-right font-semibold">Manifest</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {challans.map((c) => (
                    <tr key={c.id} className="align-top hover:bg-slate-50/70">
                      <td className="py-3 pr-3">
                        <div className="font-mono font-bold text-slate-900">{c.challanNumber}</div>
                        <div className="text-[11px] text-slate-600">{c.documentType}</div>
                        <div className="font-mono text-[11px] text-emerald-700">{c.verificationCode}</div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {c.items.length} device(s) · {formatShortDate(c.challanDate)}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-900">
                          {c.dispatchingPartyName} → {c.receivingPartyName}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5">From: {c.fromLocation}</div>
                        <div className="text-[11px] text-slate-600">To: {c.toLocation}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-800">
                          {c.transportMode}
                          {c.courierName ? ` · ${c.courierName}` : ''}
                        </div>
                        {c.trackingReference && (
                          <div className="font-mono text-[11px] text-slate-600">Track: {c.trackingReference}</div>
                        )}
                        {c.purchaseReference && (
                          <div className="font-mono text-[11px] text-slate-500">Tx: {c.purchaseReference}</div>
                        )}
                        {c.shipmentReference && (
                          <div className="font-mono text-[11px] text-slate-500">Ship: {c.shipmentReference}</div>
                        )}
                      </td>
                      <td className="py-3 pr-3 space-y-1.5">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                            c.status,
                          )}`}
                        >
                          {c.status}
                        </span>

                        {canManageChallans && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {c.status === 'DRAFT' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStatusUpdate(c.id, 'DISPATCH')}
                                className="rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Dispatch
                              </button>
                            )}
                            {c.status === 'DISPATCHED' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleStatusUpdate(c.id, 'MARK_RECEIVED')}
                                className="rounded bg-emerald-700 px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Mark Received
                              </button>
                            )}
                            {(c.status === 'DRAFT' || c.status === 'DISPATCHED') && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setCancellingId(cancellingId === c.id ? null : c.id);
                                  setCancelReason('');
                                }}
                                className="rounded border border-red-300 px-2 py-0.5 text-[11px] font-semibold text-red-700 cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        )}

                        {cancellingId === c.id && (
                          <div className="space-y-1 pt-1">
                            <input
                              type="text"
                              value={cancelReason}
                              onChange={(e) => setCancelReason(e.target.value)}
                              placeholder="Reason to cancel..."
                              className="w-full rounded border border-red-300 px-2 py-1 text-[11px]"
                            />
                            <button
                              type="button"
                              disabled={busy || cancelReason.trim().length < 4}
                              onClick={() => void handleStatusUpdate(c.id, 'CANCEL', cancelReason)}
                              className="rounded bg-red-700 px-2 py-0.5 text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
                            >
                              Confirm Cancel
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3">
                        {c.contentUrl && c.downloadUrl && (
                          <ReceiptActionsBar
                            documentLabel="Delivery Challan"
                            reprintEndpointPrefix={API_ROUTES.V1.CHALLANS}
                            receipt={{
                              id: c.id,
                              receiptNumber: c.challanNumber,
                              verificationCode: c.verificationCode,
                              status: c.status,
                              reprintCount: c.reprintCount,
                              contentUrl: c.contentUrl,
                              downloadUrl: c.downloadUrl,
                            }}
                            onReprintLogged={() => void loadChallans()}
                          />
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedChallan(c)}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Items</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>

            {selectedChallan && (
              <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <p className="font-mono font-bold text-slate-900">
                      {selectedChallan.challanNumber} · {selectedChallan.documentType}
                    </p>
                    <p className="text-slate-500">
                      {selectedChallan.dispatchingPartyName} → {selectedChallan.receivingPartyName} · Signatory:{' '}
                      {selectedChallan.authorisedSignatoryName ?? 'Default'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedChallan(null)}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Close</span>
                  </button>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 uppercase text-slate-500">
                      <th className="py-2 pr-3">Device</th>
                      <th className="py-2 pr-3">Colour</th>
                      <th className="py-2 pr-3">IMEI 1 / 2</th>
                      <th className="py-2 pr-3">Serial</th>
                      <th className="py-2">Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedChallan.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-semibold text-slate-900">
                          {item.brandName} {item.modelName} ({item.storageSpec})
                        </td>
                        <td className="py-2 pr-3 text-slate-600">{item.color ?? '—'}</td>
                        <td className="py-2 pr-3 font-mono text-slate-800">
                          {item.imei1}
                          {item.imei2 ? ` / ${item.imei2}` : ''}
                        </td>
                        <td className="py-2 pr-3 font-mono text-slate-600">{item.serialNumber ?? '—'}</td>
                        <td className="py-2 font-mono tabular-nums text-slate-800">{item.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )
      )}

      {activeMode === 'templates' && canManageTemplates && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center gap-2">
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => applyTemplateToForm(t)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    !creatingNew && selectedTplId === t.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {t.name} {t.isDefault ? '(Default)' : ''}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={startNewTemplate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>New Configurable Format</span>
            </button>
          </div>

          <form onSubmit={handleSaveTemplate} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {creatingNew ? 'Create New Delivery Challan Format' : `Configure Template: ${tplCode}`}
              </h2>
              <p className="text-xs text-slate-500">
                Configure Noida company letterhead (Image/PDF), company logo, numbering pattern, authorised signatory, visible manifest fields, and statutory footer disclaimer.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {creatingNew && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Template Code *</label>
                  <input
                    type="text"
                    required
                    value={tplCode}
                    onChange={(e) => setTplCode(e.target.value)}
                    placeholder="TPL-CHALLAN-KERALA"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              )}
              <div className={creatingNew ? '' : 'sm:col-span-2'}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Template Name *</label>
                <input
                  type="text"
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Document Type *</label>
                <select
                  value={tplDocType}
                  onChange={(e) => setTplDocType(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="INTER_STATE_INWARD_COURIER">INTER_STATE_INWARD_COURIER</option>
                  <option value="INTRA_STATE_PICKUP">INTRA_STATE_PICKUP</option>
                  <option value="BRANCH_TRANSFER">BRANCH_TRANSFER</option>
                  <option value="JOB_WORK_REPAIR">JOB_WORK_REPAIR</option>
                  <option value="RETURN_DISPATCH">RETURN_DISPATCH</option>
                  <option value="CUSTOM">CUSTOM</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Document Numbering Format *{' '}
                  <span className="font-normal text-slate-500">({`{PREFIX}, {YYYY}, {MM}, {DD}, {SEQ}, {RAND}`})</span>
                </label>
                <input
                  type="text"
                  required
                  value={tplNumberFormat}
                  onChange={(e) => setTplNumberFormat(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
                <p className="mt-1 text-[11px] font-mono text-emerald-700">
                  Preview: {previewNumberingFormat(tplNumberFormat)}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name *</label>
                <input
                  type="text"
                  required
                  value={tplCompanyName}
                  onChange={(e) => setTplCompanyName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Company Address (e.g. Noida HQ) *</label>
                <input
                  type="text"
                  required
                  value={tplAddress}
                  onChange={(e) => setTplAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Division / Tagline</label>
                <input
                  type="text"
                  value={tplTagline}
                  onChange={(e) => setTplTagline(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN / Tax Number (if applicable)</label>
                <input
                  type="text"
                  value={tplTaxNumber}
                  onChange={(e) => setTplTaxNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={tplPhone}
                  onChange={(e) => setTplPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Email</label>
                <input
                  type="email"
                  value={tplEmail}
                  onChange={(e) => setTplEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 space-y-3 bg-slate-50">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Authorised Signatory & Signature Representation
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Authorised Signatory Name</label>
                  <input
                    type="text"
                    value={tplSignatoryName}
                    onChange={(e) => setTplSignatoryName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Designation / Title</label>
                  <input
                    type="text"
                    value={tplSignatoryTitle}
                    onChange={(e) => setTplSignatoryTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Signature Representation</label>
                  <select
                    value={tplSigMode}
                    onChange={(e) => setTplSigMode(e.target.value as typeof tplSigMode)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  >
                    <option value="VISUAL_SPECIMEN_IMAGE">Visual Signature Image (Not Certified DSC)</option>
                    <option value="APPROVED_DSC_PENDING">DSC Provider Integration Pending</option>
                    <option value="APPROVED_DSC_PROVIDER">Approved DSC / eSign Provider Active</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 pt-2 border-t border-slate-100">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Company Logo (PNG/JPG)</p>
                {tplLogoUrl && (
                  <ProtectedDocumentImage
                    contentUrl={tplLogoUrl}
                    alt="Company Logo"
                    className="h-14 w-auto rounded border border-slate-200 bg-white p-1 object-contain"
                  />
                )}
                <label className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Logo</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => void handleAssetUpload('COMPANY_LOGO', e)}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Preloaded Letterhead (PNG/JPG/PDF)</p>
                {tplLetterheadUrl && tplLetterheadMime !== 'application/pdf' && (
                  <ProtectedDocumentImage
                    contentUrl={tplLetterheadUrl}
                    alt="Company Letterhead"
                    className="h-14 w-auto rounded border border-slate-200 bg-white p-1 object-contain"
                  />
                )}
                {tplLetterheadUrl && tplLetterheadMime === 'application/pdf' && (
                  <p className="text-[11px] font-mono text-emerald-700 flex items-center gap-1">
                    <FileCheck2 className="h-3.5 w-3.5" />
                    <span>PDF Letterhead Loaded</span>
                  </p>
                )}
                <label className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Letterhead</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,application/pdf"
                    className="hidden"
                    onChange={(e) => void handleAssetUpload('LETTERHEAD_ASSET', e)}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Company Stamp (PNG/JPG)</p>
                {tplStampUrl && (
                  <ProtectedDocumentImage
                    contentUrl={tplStampUrl}
                    alt="Company Stamp"
                    className="h-14 w-auto rounded border border-slate-200 bg-white p-1 object-contain"
                  />
                )}
                <label className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Stamp</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => void handleAssetUpload('COMPANY_STAMP', e)}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Signatory Image (PNG/JPG)</p>
                {tplSigUrl && (
                  <ProtectedDocumentImage
                    contentUrl={tplSigUrl}
                    alt="Authorised Signatory Signature"
                    className="h-14 w-auto rounded border border-slate-200 bg-white p-1 object-contain"
                  />
                )}
                <label className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Signature</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => void handleAssetUpload('SIGNATURE_PNG', e)}
                  />
                </label>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Configurable Document Fields & Custom Attributes
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs text-slate-700">
                {(
                  [
                    ['showPurchaseRef', 'Show Purchase Ref'],
                    ['showShipmentRef', 'Show Shipment Ref'],
                    ['showCourierTracking', 'Show Courier & AWB'],
                    ['showDeclaredValue', 'Show Declared Value Column'],
                    ['showTaxNotice', 'Show Non-GST Notice'],
                    ['showImeiSerial', 'Show IMEI & Serial Nos'],
                    ['showColor', 'Show Device Colour'],
                  ] as Array<[keyof ChallanFieldConfigDto, string]>
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(tplFields[key])}
                      onChange={(e) => setTplFields((prev) => ({ ...prev, [key]: e.target.checked }))}
                      className="h-4 w-4"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100">
                <p className="text-[11px] font-semibold text-slate-600">Custom Template Fields</p>
                {tplFields.customFields.map((cf, idx) => (
                  <div key={cf.key} className="flex items-center gap-2 text-xs">
                    <span className="font-mono bg-slate-100 px-2 py-1 rounded">{cf.key}</span>
                    <span className="flex-1 font-medium">{cf.label}</span>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(cf.required)}
                        onChange={(e) => {
                          const next = [...tplFields.customFields];
                          next[idx] = { ...next[idx], required: e.target.checked };
                          setTplFields((prev) => ({ ...prev, customFields: next }));
                        }}
                      />
                      <span>Required</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setTplFields((prev) => ({
                          ...prev,
                          customFields: prev.customFields.filter((f) => f.key !== cf.key),
                        }))
                      }
                      className="text-red-600 hover:text-red-800 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newCustomKey}
                    onChange={(e) => setNewCustomKey(e.target.value)}
                    placeholder="fieldKey (e.g. eWayBillNo)"
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={newCustomLabel}
                    onChange={(e) => setNewCustomLabel(e.target.value)}
                    placeholder="Field Label (e.g. e-Way Bill Reference)"
                    className="flex-1 min-w-44 rounded border border-slate-300 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addCustomFieldDef}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add Field</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Footer Text</label>
                <textarea
                  rows={2}
                  value={tplFooter}
                  onChange={(e) => setTplFooter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Statutory Compliance Notice</label>
                <textarea
                  rows={2}
                  value={tplComplianceNotice}
                  onChange={(e) => setTplComplianceNotice(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tplIsDefault}
                  onChange={(e) => setTplIsDefault(e.target.checked)}
                  className="h-4 w-4"
                />
                <span>Set as Default Delivery Challan Template</span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                {creatingNew ? 'Create Delivery Challan Format' : 'Save Template Configuration'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
