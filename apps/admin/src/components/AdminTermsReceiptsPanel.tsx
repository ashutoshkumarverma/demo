import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  API_ROUTES,
  type DocumentTemplateDto,
  type PaginationMeta,
  type PurchaseReceiptRecordDto,
  type ReceiptVerificationDto,
  type TermsAcceptanceRecordDto,
  type TermsVersionDto,
  type UploadedDocumentResult,
} from '@masq/api-contracts';
import {
  CheckCircle2,
  Edit3,
  ImagePlus,
  Lock,
  Plus,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ProtectedDocumentImage } from '../../../../src/components/ProtectedDocumentImage.tsx';
import { ReceiptActionsBar } from '../../../../src/components/ReceiptActionsBar.tsx';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { downloadAuthorizedCsv } from '../utils/export-csv.ts';
import { formatDateTime, formatInr, statusBadgeClasses } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

type SubTab = 'terms' | 'receipts' | 'letterhead';

interface AdminTermsReceiptsPanelProps {
  mode?: SubTab;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export function AdminTermsReceiptsPanel({ mode }: AdminTermsReceiptsPanelProps) {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canManage = hasPermission('settings:manage');
  const canReadSettings = hasPermission('settings:read');
  const canReadReceipts = hasPermission('purchases:read_all') || hasPermission('documents:read');
  const canExport = hasPermission('reports:read');

  const activeMode: SubTab = mode ?? (canReadSettings ? 'terms' : 'receipts');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Terms state
  const [versions, setVersions] = useState<TermsVersionDto[]>([]);
  const [acceptances, setAcceptances] = useState<TermsAcceptanceRecordDto[]>([]);
  const [accPagination, setAccPagination] = useState<PaginationMeta | null>(null);
  const [accFilterVersionId, setAccFilterVersionId] = useState<string>('');
  const [accSearch, setAccSearch] = useState('');
  const [accPage, setAccPage] = useState(1);
  const [accLimit, setAccLimit] = useState(20);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [versionCode, setVersionCode] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [requiresSellerSignature, setRequiresSellerSignature] = useState(true);
  const [publishImmediately, setPublishImmediately] = useState(false);
  const [activateImmediately, setActivateImmediately] = useState(true);

  // Receipts state
  const [receipts, setReceipts] = useState<PurchaseReceiptRecordDto[]>([]);
  const [receiptPagination, setReceiptPagination] = useState<PaginationMeta | null>(null);
  const [receiptSearch, setReceiptSearch] = useState('');
  const [receiptStatusFilter, setReceiptStatusFilter] = useState('');
  const [receiptDateFrom, setReceiptDateFrom] = useState('');
  const [receiptDateTo, setReceiptDateTo] = useState('');
  const [receiptSortBy, setReceiptSortBy] = useState('generatedAt');
  const [receiptSortOrder, setReceiptSortOrder] = useState<'asc' | 'desc'>('desc');
  const [receiptPage, setReceiptPage] = useState(1);
  const [receiptLimit, setReceiptLimit] = useState(20);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [verifyRef, setVerifyRef] = useState('');
  const [verifyResult, setVerifyResult] = useState<ReceiptVerificationDto | null>(null);

  // Letterhead state
  const [templates, setTemplates] = useState<DocumentTemplateDto[]>([]);
  const [selectedTplId, setSelectedTplId] = useState<string>('');
  const [tplCompanyName, setTplCompanyName] = useState('');
  const [tplTagline, setTplTagline] = useState('');
  const [tplAddressLine, setTplAddressLine] = useState('');
  const [tplTaxNumber, setTplTaxNumber] = useState('');
  const [tplPhone, setTplPhone] = useState('');
  const [tplEmail, setTplEmail] = useState('');
  const [tplFooter, setTplFooter] = useState('');
  const [tplLogoFileId, setTplLogoFileId] = useState<string | null>(null);
  const [tplLogoUrl, setTplLogoUrl] = useState<string | null>(null);
  const [tplStampFileId, setTplStampFileId] = useState<string | null>(null);
  const [tplStampUrl, setTplStampUrl] = useState<string | null>(null);

  const loadTerms = useCallback(async () => {
    if (!canReadSettings || activeMode !== 'terms') return;
    const params = new URLSearchParams({
      page: String(accPage),
      limit: String(accLimit),
    });
    if (accFilterVersionId) params.set('termsVersionId', accFilterVersionId);
    if (accSearch.trim()) params.set('search', accSearch.trim());

    const [verRes, accRes] = await Promise.all([
      authFetch<TermsVersionDto[]>(API_ROUTES.V1.TERMS),
      authFetch<TermsAcceptanceRecordDto[]>(`${API_ROUTES.V1.TERMS}/acceptances?${params.toString()}`),
    ]);
    if (verRes.success) setVersions(verRes.data);
    if (accRes.success) {
      setAcceptances(accRes.data);
      setAccPagination(accRes.meta.pagination ?? null);
    }
  }, [accFilterVersionId, accLimit, accPage, accSearch, activeMode, authFetch, canReadSettings]);

  const loadReceipts = useCallback(async () => {
    if (!canReadReceipts || activeMode !== 'receipts') return;
    setReceiptLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(receiptPage),
        limit: String(receiptLimit),
        sortBy: receiptSortBy,
        sortOrder: receiptSortOrder,
      });
      if (receiptStatusFilter) params.set('status', receiptStatusFilter);
      if (receiptSearch.trim()) params.set('search', receiptSearch.trim());
      if (receiptDateFrom) params.set('dateFrom', receiptDateFrom);
      if (receiptDateTo) params.set('dateTo', receiptDateTo);

      const res = await authFetch<PurchaseReceiptRecordDto[]>(`${API_ROUTES.V1.RECEIPTS}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setReceipts(res.data);
        setReceiptPagination(res.meta.pagination ?? null);
      }
    } finally {
      setReceiptLoading(false);
    }
  }, [
    activeMode,
    authFetch,
    canReadReceipts,
    receiptDateFrom,
    receiptDateTo,
    receiptLimit,
    receiptPage,
    receiptSearch,
    receiptSortBy,
    receiptSortOrder,
    receiptStatusFilter,
  ]);

  const loadTemplates = useCallback(async () => {
    if (activeMode !== 'letterhead') return;
    const res = await authFetch<DocumentTemplateDto[]>(
      `${API_ROUTES.V1.DOCUMENTS_TEMPLATES}?templateType=PURCHASE_RECEIPT`,
    );
    if (res.success) {
      setTemplates(res.data);
      const receiptTpl = res.data.find((t) => t.id === selectedTplId) ?? res.data[0];
      if (receiptTpl) {
        setSelectedTplId(receiptTpl.id);
        setTplCompanyName(receiptTpl.companyName);
        setTplTagline(receiptTpl.tagline ?? '');
        setTplAddressLine(receiptTpl.addressLine);
        setTplTaxNumber(receiptTpl.taxNumber ?? '');
        setTplPhone(receiptTpl.contactPhone ?? '');
        setTplEmail(receiptTpl.contactEmail ?? '');
        setTplFooter(receiptTpl.footerText ?? '');
        setTplLogoFileId(receiptTpl.logoFileId);
        setTplLogoUrl(receiptTpl.logoContentUrl);
        setTplStampFileId(receiptTpl.stampFileId);
        setTplStampUrl(receiptTpl.stampContentUrl);
      }
    }
  }, [activeMode, authFetch, selectedTplId]);

  useEffect(() => {
    void loadTerms();
    void loadReceipts();
    void loadTemplates();
  }, [loadReceipts, loadTemplates, loadTerms]);

  function resetTermsForm() {
    setEditingDraftId(null);
    setVersionCode('');
    setTitle('');
    setContent('');
    setRequiresSellerSignature(true);
    setPublishImmediately(false);
    setActivateImmediately(true);
  }

  function startEditDraft(ver: TermsVersionDto) {
    setError(null);
    setNotice(null);
    setEditingDraftId(ver.id);
    setVersionCode(ver.versionCode);
    setTitle(ver.title);
    setContent(ver.content);
    setRequiresSellerSignature(ver.requiresSellerSignature);
  }

  function cloneIntoNewVersion(ver: TermsVersionDto) {
    setError(null);
    setNotice(`Cloned ${ver.versionCode} into a new draft form. Assign a new version code before saving.`);
    setEditingDraftId(null);
    setVersionCode('');
    setTitle(ver.title);
    setContent(ver.content);
    setRequiresSellerSignature(ver.requiresSellerSignature);
    setPublishImmediately(false);
  }

  async function handleSaveTerms(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (editingDraftId) {
        const res = await authFetch<TermsVersionDto>(`${API_ROUTES.V1.TERMS}/${editingDraftId}`, {
          method: 'PATCH',
          body: JSON.stringify({ title, content, requiresSellerSignature }),
        });
        if (!res.success) {
          setError(res.error.message);
          return;
        }
        setNotice(`Draft ${res.data.versionCode} updated.`);
        resetTermsForm();
      } else {
        const res = await authFetch<TermsVersionDto>(API_ROUTES.V1.TERMS, {
          method: 'POST',
          body: JSON.stringify({
            versionCode,
            title,
            content,
            requiresSellerSignature,
            publishImmediately,
            activateImmediately: publishImmediately && activateImmediately,
          }),
        });
        if (!res.success) {
          setError(res.error.message);
          return;
        }
        setNotice(`Created ${res.data.versionCode} (${res.data.status}).`);
        resetTermsForm();
      }
      await loadTerms();
    } finally {
      setBusy(false);
    }
  }

  async function handleTermsAction(id: string, action: 'publish' | 'activate' | 'deactivate') {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<TermsVersionDto>(`${API_ROUTES.V1.TERMS}/${id}/${action}`, {
        method: 'POST',
        body: action === 'publish' ? JSON.stringify({ activateImmediately: true }) : undefined,
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setNotice(`Terms ${res.data.versionCode}: ${action} completed.`);
      await loadTerms();
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyReceipt(event: FormEvent) {
    event.preventDefault();
    if (!verifyRef.trim()) return;
    setError(null);
    setVerifyResult(null);
    setBusy(true);
    try {
      const res = await authFetch<ReceiptVerificationDto>(
        `${API_ROUTES.V1.RECEIPTS_VERIFY}?ref=${encodeURIComponent(verifyRef.trim())}`,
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

  async function handleBrandingUpload(kind: 'COMPANY_LOGO' | 'COMPANY_STAMP', event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const base64Data = await fileToBase64(file);
      const res = await authFetch<UploadedDocumentResult>(API_ROUTES.V1.DOCUMENTS_UPLOAD, {
        method: 'POST',
        body: JSON.stringify({
          category: kind,
          fileName: file.name,
          mimeType: file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png',
          base64Data,
        }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      if (kind === 'COMPANY_LOGO') {
        setTplLogoFileId(res.data.id);
        setTplLogoUrl(res.data.contentUrl);
      } else {
        setTplStampFileId(res.data.id);
        setTplStampUrl(res.data.contentUrl);
      }
      setNotice(`${kind === 'COMPANY_LOGO' ? 'Company logo' : 'Company stamp'} uploaded. Click Save Letterhead to apply.`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTemplate(event: FormEvent) {
    event.preventDefault();
    if (!selectedTplId) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<DocumentTemplateDto>(`${API_ROUTES.V1.DOCUMENTS_TEMPLATES}/${selectedTplId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          companyName: tplCompanyName,
          tagline: tplTagline || null,
          addressLine: tplAddressLine,
          taxNumber: tplTaxNumber || null,
          contactPhone: tplPhone || null,
          contactEmail: tplEmail || null,
          footerText: tplFooter || null,
          logoFileId: tplLogoFileId,
          stampFileId: tplStampFileId,
        }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setNotice('Letterhead template updated for future generated PDFs.');
      await loadTemplates();
    } finally {
      setBusy(false);
    }
  }

  async function handleExportReceipts() {
    setExporting(true);
    setError(null);
    try {
      const ok = await downloadAuthorizedCsv(authFetchBlob, 'receipts', {
        search: receiptSearch,
        status: receiptStatusFilter,
        dateFrom: receiptDateFrom,
        dateTo: receiptDateTo,
      });
      if (!ok) setError('Unable to export purchase receipts CSV.');
    } finally {
      setExporting(false);
    }
  }

  function handleReceiptSort(field: string) {
    setReceiptPage(1);
    if (receiptSortBy === field) {
      setReceiptSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setReceiptSortBy(field);
      setReceiptSortOrder('desc');
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {activeMode === 'terms' && (
        !canReadSettings ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Your role does not include <span className="font-mono">settings:read</span> access for Terms management.
          </div>
        ) : (
          <div className="space-y-6">
            {canManage && (
              <form onSubmit={handleSaveTerms} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      {editingDraftId ? `Edit Draft Terms (${versionCode})` : 'Create New Terms & Conditions Version'}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Published or accepted versions are permanently locked. To update live terms, publish a new version.
                    </p>
                  </div>
                  {editingDraftId && (
                    <button
                      type="button"
                      onClick={resetTermsForm}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      Cancel Draft Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Version Code *</label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(editingDraftId)}
                      value={versionCode}
                      onChange={(e) => setVersionCode(e.target.value)}
                      placeholder="e.g. v2.0"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono disabled:bg-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Agreement Title *</label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="MAS Q TRADING Used Device Purchase Agreement v2.0"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Complete Agreement Text *</label>
                  <textarea
                    rows={5}
                    required
                    minLength={20}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Enter complete legal clauses shown to sellers prior to purchase acceptance..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs leading-relaxed"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiresSellerSignature}
                      onChange={(e) => setRequiresSellerSignature(e.target.checked)}
                      className="h-4 w-4"
                    />
                    <span>Require Seller Handwritten Digital Signature</span>
                  </label>

                  {!editingDraftId && (
                    <>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={publishImmediately}
                          onChange={(e) => setPublishImmediately(e.target.checked)}
                          className="h-4 w-4"
                        />
                        <span>Publish Immediately</span>
                      </label>
                      {publishImmediately && (
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activateImmediately}
                            onChange={(e) => setActivateImmediately(e.target.checked)}
                            className="h-4 w-4"
                          />
                          <span>Set as Active Agreement</span>
                        </label>
                      )}
                    </>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{editingDraftId ? 'Save Draft Changes' : publishImmediately ? 'Create & Publish Version' : 'Save as Draft'}</span>
                </button>
              </form>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900">Terms & Conditions Version History</h3>
              <div className="space-y-3">
                {versions.map((v) => {
                  const locked = v.status !== 'DRAFT' || (v.acceptanceCount ?? 0) > 0;
                  return (
                    <div key={v.id} className="rounded-lg border border-slate-200 p-4 space-y-2">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900">{v.versionCode}</span>
                            <span className="text-sm font-semibold text-slate-900">{v.title}</span>
                            <span
                              className={`rounded px-2 py-0.5 text-[11px] font-bold ${
                                v.isActive
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : v.status === 'DRAFT'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {v.isActive ? 'ACTIVE' : v.status}
                            </span>
                            {locked && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <Lock className="h-3 w-3" />
                                Immutable
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                            Acceptances: {v.acceptanceCount ?? 0} · Hash: {v.contentHash.slice(0, 20)}...
                            {v.publishedAt ? ` · Published: ${v.publishedAt.slice(0, 10)}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAccFilterVersionId(accFilterVersionId === v.id ? '' : v.id);
                              setAccPage(1);
                            }}
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            {accFilterVersionId === v.id ? 'Show All Acceptances' : 'View Acceptances'}
                          </button>
                          {canManage && v.status === 'DRAFT' && (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditDraft(v)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>Edit Draft</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleTermsAction(v.id, 'publish')}
                                className="rounded bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                              >
                                Publish & Activate
                              </button>
                            </>
                          )}
                          {canManage && v.status === 'PUBLISHED' && !v.isActive && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTermsAction(v.id, 'activate')}
                              className="rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                            >
                              Activate
                            </button>
                          )}
                          {canManage && v.isActive && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTermsAction(v.id, 'deactivate')}
                              className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 cursor-pointer"
                            >
                              Deactivate
                            </button>
                          )}
                          {canManage && locked && (
                            <button
                              type="button"
                              onClick={() => cloneIntoNewVersion(v)}
                              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              New Version From This
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 whitespace-pre-line bg-slate-50 rounded p-2.5 border border-slate-100">
                        {v.content}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <DataTableShell
              title="Recorded Seller Agreement Acceptances"
              subtitle="Verifiable seller review, digital signature image, and witness employee confirmation records."
              search={accSearch}
              onSearchChange={(val) => {
                setAccSearch(val);
                setAccPage(1);
              }}
              searchPlaceholder="Search tx #, seller, or version..."
              hasActiveFilters={Boolean(accSearch || accFilterVersionId)}
              onResetFilters={() => {
                setAccSearch('');
                setAccFilterVersionId('');
                setAccPage(1);
              }}
              onRefresh={() => void loadTerms()}
              isEmpty={acceptances.length === 0}
              emptyTitle="No agreement acceptance records match filters"
              emptyDescription="Recorded seller acceptances and digital signatures appear here for audit."
              pagination={accPagination}
              page={accPage}
              limit={accLimit}
              onPageChange={setAccPage}
              onLimitChange={(next) => {
                setAccLimit(next);
                setAccPage(1);
              }}
              columnCount={6}
            >
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <th className="py-2 pr-3">Purchase</th>
                    <th className="py-2 pr-3">Seller Signatory</th>
                    <th className="py-2 pr-3">Version</th>
                    <th className="py-2 pr-3">Acceptance Mode & Signature</th>
                    <th className="py-2 pr-3">Employee Confirmation</th>
                    <th className="py-2">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {acceptances.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-bold text-slate-900">{a.transactionNumber}</div>
                        <div className="text-[11px] text-slate-500">{a.purchaseStatus}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900">{a.acceptedByName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {a.sellerName} ({a.sellerCode})
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-slate-800">{a.versionCode}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono text-[11px] text-slate-800">{a.acceptanceMode}</div>
                        {a.signatureContentUrl && (
                          <ProtectedDocumentImage
                            contentUrl={a.signatureContentUrl}
                            alt={`Signature ${a.acceptedByName}`}
                            className="mt-1 h-8 w-24 rounded border border-slate-200 bg-white object-contain"
                          />
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {a.employeeConfirmedBy
                          ? `${a.employeeConfirmedBy.fullName} (${a.employeeConfirmedBy.employeeCode})`
                          : 'Recorded'}
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-600 tabular-nums">
                        {formatDateTime(a.acceptedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          </div>
        )
      )}

      {activeMode === 'receipts' && (
        !canReadReceipts ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Your role does not include permission to inspect purchase receipts.
          </div>
        ) : (
          <div className="space-y-6">
            <form onSubmit={handleVerifyReceipt} className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
              <div className="flex items-center gap-2">
                <SearchCheck className="h-5 w-5 text-slate-800" />
                <div>
                  <h2 className="text-base font-bold text-slate-900">Document Verification Reference Check</h2>
                  <p className="text-xs text-slate-500">
                    Verify any Purchase Receipt by Verification Code (MQT-VER-...) or Receipt Number (MQT-RCP-...) against stored SHA-256 vault integrity.
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={verifyRef}
                  onChange={(e) => setVerifyRef(e.target.value)}
                  placeholder="Enter MQT-VER-... or MQT-RCP-..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Verify Document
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
                    Tx: {verifyResult.receipt.transactionNumber} · Seller: {verifyResult.receipt.sellerName} · Amount:{' '}
                    {formatInr(verifyResult.receipt.totalAmount)} · SHA-256 Match:{' '}
                    {verifyResult.checksumVerified ? 'PASS' : 'FAIL'}
                  </p>
                </div>
              )}
            </form>

            <DataTableShell
              title="Purchase Receipts History"
              subtitle="Original PDFs are preserved permanently. Controlled corrections automatically issue linked versioned reissues."
              search={receiptSearch}
              onSearchChange={(val) => {
                setReceiptSearch(val);
                setReceiptPage(1);
              }}
              searchPlaceholder="Search receipt #, verify ref, tx #, seller, or IMEI..."
              dateFrom={receiptDateFrom}
              dateTo={receiptDateTo}
              onDateFromChange={(val) => {
                setReceiptDateFrom(val);
                setReceiptPage(1);
              }}
              onDateToChange={(val) => {
                setReceiptDateTo(val);
                setReceiptPage(1);
              }}
              filters={
                <select
                  aria-label="Filter by receipt status"
                  value={receiptStatusFilter}
                  onChange={(e) => {
                    setReceiptStatusFilter(e.target.value);
                    setReceiptPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">All Receipt Statuses</option>
                  <option value="ISSUED">Issued (Active)</option>
                  <option value="VOIDED">Voided (Preserved History)</option>
                </select>
              }
              hasActiveFilters={Boolean(receiptSearch || receiptStatusFilter || receiptDateFrom || receiptDateTo)}
              onResetFilters={() => {
                setReceiptSearch('');
                setReceiptStatusFilter('');
                setReceiptDateFrom('');
                setReceiptDateTo('');
                setReceiptPage(1);
              }}
              onRefresh={() => void loadReceipts()}
              canExport={canExport}
              onExportCsv={() => void handleExportReceipts()}
              exporting={exporting}
              loading={receiptLoading}
              isEmpty={receipts.length === 0}
              emptyTitle="No purchase receipts match filters"
              emptyDescription="Completed purchases generate versioned PDF receipts stored in the private document vault."
              pagination={receiptPagination}
              page={receiptPage}
              limit={receiptLimit}
              onPageChange={setReceiptPage}
              onLimitChange={(next) => {
                setReceiptLimit(next);
                setReceiptPage(1);
              }}
              columnCount={6}
            >
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 uppercase text-slate-500">
                    <SortableTh
                      label="Receipt & Verification"
                      field="receiptNumber"
                      sortBy={receiptSortBy}
                      sortOrder={receiptSortOrder}
                      onSort={handleReceiptSort}
                    />
                    <th className="py-2.5 pr-3 font-semibold">Purchase & Seller</th>
                    <th className="py-2.5 pr-3 font-semibold">Amount</th>
                    <SortableTh
                      label="Status"
                      field="status"
                      sortBy={receiptSortBy}
                      sortOrder={receiptSortOrder}
                      onSort={handleReceiptSort}
                    />
                    <SortableTh
                      label="Generated"
                      field="generatedAt"
                      sortBy={receiptSortBy}
                      sortOrder={receiptSortOrder}
                      onSort={handleReceiptSort}
                    />
                    <th className="py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {receipts.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-3">
                        <div className="font-mono font-bold text-slate-900">
                          {r.receiptNumber} (v{r.version})
                        </div>
                        <div className="font-mono text-[11px] text-emerald-700">{r.verificationCode}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-mono font-semibold text-slate-800">{r.transactionNumber}</div>
                        <div className="text-slate-600">
                          {r.sellerName} ({r.sellerCode})
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono font-bold tabular-nums text-slate-900">
                        {formatInr(r.totalAmount)}
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                            r.status,
                          )}`}
                        >
                          {r.status}
                        </span>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {r.issueType}
                          {r.reissueOfReceiptNumber ? ` (of ${r.reissueOfReceiptNumber})` : ''}
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTime(r.generatedAt)}
                      </td>
                      <td className="py-3">
                        <ReceiptActionsBar receipt={r} onReprintLogged={() => void loadReceipts()} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTableShell>
          </div>
        )
      )}

      {activeMode === 'letterhead' && (
        !canManage ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Your role does not include <span className="font-mono">settings:manage</span> permission.
          </div>
        ) : (
          <form onSubmit={handleSaveTemplate} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Purchase Receipt Letterhead & Company Logo</h2>
                <p className="text-xs text-slate-500">
                  Customise the company identity, address, tax ID, and logo stamped onto newly issued PDF purchase receipts.
                </p>
              </div>
              {templates.length > 1 && (
                <select
                  value={selectedTplId}
                  onChange={(e) => setSelectedTplId(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.templateCode})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Company Name *</label>
                <input
                  type="text"
                  required
                  value={tplCompanyName}
                  onChange={(e) => setTplCompanyName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Division / Tagline</label>
                <input
                  type="text"
                  value={tplTagline}
                  onChange={(e) => setTplTagline(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Company Registered Address *</label>
                <input
                  type="text"
                  required
                  value={tplAddressLine}
                  onChange={(e) => setTplAddressLine(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">GSTIN / Tax Registration No.</label>
                <input
                  type="text"
                  value={tplTaxNumber}
                  onChange={(e) => setTplTaxNumber(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Phone</label>
                <input
                  type="text"
                  value={tplPhone}
                  onChange={(e) => setTplPhone(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Contact Email</label>
                <input
                  type="email"
                  value={tplEmail}
                  onChange={(e) => setTplEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Receipt Footer Disclaimer</label>
                <input
                  type="text"
                  value={tplFooter}
                  onChange={(e) => setTplFooter(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2 border-t border-slate-100">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Company Logo (PNG / JPEG)</p>
                {tplLogoUrl && (
                  <ProtectedDocumentImage
                    contentUrl={tplLogoUrl}
                    alt="Company Logo"
                    className="h-16 w-auto rounded border border-slate-200 bg-white p-1 object-contain"
                  />
                )}
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer hover:bg-slate-100">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Logo</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => void handleBrandingUpload('COMPANY_LOGO', e)}
                  />
                </label>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">Authorised Company Stamp (PNG / JPEG)</p>
                {tplStampUrl && (
                  <ProtectedDocumentImage
                    contentUrl={tplStampUrl}
                    alt="Company Stamp"
                    className="h-16 w-auto rounded border border-slate-200 bg-white p-1 object-contain"
                  />
                )}
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 cursor-pointer hover:bg-slate-100">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>Upload Stamp</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => void handleBrandingUpload('COMPANY_STAMP', e)}
                  />
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Save Letterhead Configuration
            </button>
          </form>
        )
      )}
    </div>
  );
}
