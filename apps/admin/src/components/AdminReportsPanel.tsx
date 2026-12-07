import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  API_ROUTES,
  type BrandModelReportRowDto,
  type DailyReportResponseDto,
  type EmployeeReportRowDto,
  type ImeiReportRowDto,
  type PaginationMeta,
  type PartyReportRowDto,
  type ReportDatasetType,
  type ReportDatePreset,
  type ReportExportFormat,
  type ReportFilterOptionsDto,
  type ReportsAnalyticsDto,
} from '@masq/api-contracts';
import {
  BarChart3,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  RefreshCw,
  Search,
  Smartphone,
  Users,
} from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { downloadAuthorizedReport, type CsvExportType } from '../utils/export-csv.ts';
import { formatDate, formatInr, statusBadgeClasses } from '../utils/format.ts';

type ReportTab = 'daily' | 'parties' | 'brands' | 'employees' | 'imeis' | 'overview';

const PRESET_OPTIONS: Array<{ value: ReportDatePreset; label: string }> = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'custom', label: 'Custom Range' },
];

export function AdminReportsPanel() {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canReadReports = hasPermission('reports:read');
  const canReadAudit = hasPermission('audit:read');

  const [activeTab, setActiveTab] = useState<ReportTab>('daily');

  // Filter state
  const [preset, setPreset] = useState<ReportDatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sellerId, setSellerId] = useState('');
  const [partyId, setPartyId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [modelId, setModelId] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [imeiPage, setImeiPage] = useState(1);

  // Filter dropdown metadata
  const [filterOptions, setFilterOptions] = useState<ReportFilterOptionsDto | null>(null);

  // Loaded datasets
  const [dailyReport, setDailyReport] = useState<DailyReportResponseDto | null>(null);
  const [partyRows, setPartyRows] = useState<PartyReportRowDto[]>([]);
  const [brandRows, setBrandRows] = useState<BrandModelReportRowDto[]>([]);
  const [employeeRows, setEmployeeRows] = useState<EmployeeReportRowDto[]>([]);
  const [imeiRows, setImeiRows] = useState<ImeiReportRowDto[]>([]);
  const [imeiPagination, setImeiPagination] = useState<PaginationMeta | null>(null);
  const [analytics, setAnalytics] = useState<ReportsAnalyticsDto | null>(null);

  const [loading, setLoading] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const availableModels = useMemo(() => {
    if (!filterOptions) return [];
    if (!brandId) {
      return filterOptions.brands.flatMap((b) =>
        b.models.map((m) => ({ ...m, brandName: b.name })),
      );
    }
    const brand = filterOptions.brands.find((b) => b.id === brandId);
    return (brand?.models ?? []).map((m) => ({ ...m, brandName: brand?.name ?? '' }));
  }, [filterOptions, brandId]);

  const buildFilterParams = useCallback(
    (extra?: Record<string, string>) => {
      const params = new URLSearchParams();
      if (preset !== 'all') params.set('preset', preset);
      if (preset === 'custom' || (!preset || preset === 'all')) {
        if (dateFrom) params.set('dateFrom', dateFrom);
        if (dateTo) params.set('dateTo', dateTo);
      }
      if (sellerId) params.set('sellerId', sellerId);
      if (partyId) params.set('partyId', partyId);
      if (brandId) params.set('brandId', brandId);
      if (modelId) params.set('modelId', modelId);
      if (employeeId) params.set('employeeId', employeeId);
      if (status) params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      if (extra) {
        Object.entries(extra).forEach(([k, v]) => params.set(k, v));
      }
      return params;
    },
    [preset, dateFrom, dateTo, sellerId, partyId, brandId, modelId, employeeId, status, search],
  );

  useEffect(() => {
    if (!canReadReports) return;
    let cancelled = false;
    void authFetch<ReportFilterOptionsDto>(API_ROUTES.V1.REPORTS_FILTERS).then((res) => {
      if (!cancelled && res.success) {
        setFilterOptions(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authFetch, canReadReports]);

  const loadActiveReport = useCallback(async () => {
    if (!canReadReports) return;
    setLoading(true);
    setError(null);
    try {
      const qs = buildFilterParams(activeTab === 'imeis' ? { page: String(imeiPage), limit: '20' } : undefined).toString();
      const suffix = qs ? `?${qs}` : '';

      if (activeTab === 'daily') {
        const res = await authFetch<DailyReportResponseDto>(`${API_ROUTES.V1.REPORTS_DAILY}${suffix}`);
        if (!res.success) setError(res.error.message);
        else setDailyReport(res.data);
      } else if (activeTab === 'parties') {
        const res = await authFetch<PartyReportRowDto[]>(`${API_ROUTES.V1.REPORTS_PARTIES}${suffix}`);
        if (!res.success) setError(res.error.message);
        else setPartyRows(res.data);
      } else if (activeTab === 'brands') {
        const res = await authFetch<BrandModelReportRowDto[]>(`${API_ROUTES.V1.REPORTS_BRANDS}${suffix}`);
        if (!res.success) setError(res.error.message);
        else setBrandRows(res.data);
      } else if (activeTab === 'employees') {
        const res = await authFetch<EmployeeReportRowDto[]>(`${API_ROUTES.V1.REPORTS_EMPLOYEES}${suffix}`);
        if (!res.success) setError(res.error.message);
        else setEmployeeRows(res.data);
      } else if (activeTab === 'imeis') {
        const res = await authFetch<ImeiReportRowDto[]>(`${API_ROUTES.V1.REPORTS_IMEIS}${suffix}`);
        if (!res.success) {
          setError(res.error.message);
        } else {
          setImeiRows(res.data);
          setImeiPagination(res.meta.pagination ?? null);
        }
      } else {
        const res = await authFetch<ReportsAnalyticsDto>(`${API_ROUTES.V1.REPORTS_ANALYTICS}${suffix}`);
        if (!res.success) setError(res.error.message);
        else setAnalytics(res.data);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab, authFetch, buildFilterParams, canReadReports, imeiPage]);

  useEffect(() => {
    void loadActiveReport();
  }, [loadActiveReport]);

  async function handleExport(dataset: ReportDatasetType, format: ReportExportFormat) {
    setError(null);
    setNotice(null);
    const key = `${dataset}:${format}`;
    setExportingKey(key);
    try {
      const ok = await downloadAuthorizedReport(authFetchBlob, dataset, format, {
        preset,
        dateFrom: preset === 'custom' || preset === 'all' ? dateFrom : undefined,
        dateTo: preset === 'custom' || preset === 'all' ? dateTo : undefined,
        sellerId: sellerId || undefined,
        partyId: partyId || undefined,
        brandId: brandId || undefined,
        modelId: modelId || undefined,
        employeeId: employeeId || undefined,
        status: status || undefined,
        search: search.trim() || undefined,
      });
      if (!ok) {
        setError(`Export denied or unavailable for ${dataset} (${format.toUpperCase()}).`);
      } else {
        setNotice(`Exported ${dataset} ${format.toUpperCase()} report (filters applied & audit logged).`);
      }
    } finally {
      setExportingKey(null);
    }
  }

  function resetAllFilters() {
    setPreset('all');
    setDateFrom('');
    setDateTo('');
    setSellerId('');
    setPartyId('');
    setBrandId('');
    setModelId('');
    setEmployeeId('');
    setStatus('');
    setSearch('');
    setImeiPage(1);
  }

  if (!canReadReports) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your role does not include <span className="font-mono">reports:read</span> permission.
      </div>
    );
  }

  const activeExportDataset: ReportDatasetType =
    activeTab === 'overview' ? 'purchases' : activeTab;

  const tabs: Array<{ id: ReportTab; label: string }> = [
    { id: 'daily', label: 'Daily Reports' },
    { id: 'parties', label: 'Party-wise Reports' },
    { id: 'brands', label: 'Brand-wise Reports' },
    { id: 'employees', label: 'Employee-wise Reports' },
    { id: 'imeis', label: 'IMEI Reports' },
    { id: 'overview', label: 'Analytics & Entity Exports' },
  ];

  const legacyExports: Array<{ type: CsvExportType; title: string; description: string; permitted: boolean }> = [
    {
      type: 'purchases',
      title: 'Purchase Transactions Register',
      description: 'Transaction numbers, sellers, buyer employees, device counts, payment methods, and INR totals.',
      permitted: true,
    },
    {
      type: 'devices',
      title: 'Device Inventory Register',
      description: 'Brand, model, storage, colour, serial number, IMEI 1 & 2, condition grade, and purchase link.',
      permitted: true,
    },
    {
      type: 'imeis',
      title: 'IMEI Compliance Ledger',
      description: 'Captured IMEI 1 & 2, serial numbers, condition grades, and linked purchase transactions.',
      permitted: true,
    },
    {
      type: 'sellers',
      title: 'Registered Sellers Directory',
      description: 'Seller codes, categories, KYC statuses, and RBAC-masked or full phone numbers.',
      permitted: true,
    },
    {
      type: 'receipts',
      title: 'Purchase Receipts Ledger',
      description: 'Receipt numbers, verification codes, versions, issue types, and INR totals.',
      permitted: true,
    },
    {
      type: 'challans',
      title: 'Delivery Challans Register',
      description: 'Challan numbers, courier names, tracking references, origin/destination routes, and statuses.',
      permitted: true,
    },
    {
      type: 'audit-logs',
      title: 'Audit Logs Compliance Trail',
      description: 'Immutable timestamped action history and actors for regulatory compliance review.',
      permitted: canReadAudit,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header + Filter Workbench */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-slate-800" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Business Intelligence, Reports & Exports</h2>
              <p className="text-xs text-slate-500">
                Real-time SQL database aggregations excluding cancelled, rejected, and voided transactions from active spend.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingKey !== null}
              onClick={() => void handleExport(activeExportDataset, 'csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exportingKey === `${activeExportDataset}:csv` ? 'Exporting...' : 'Export CSV'}</span>
            </button>
            <button
              type="button"
              disabled={exportingKey !== null}
              onClick={() => void handleExport(activeExportDataset, 'xlsx')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{exportingKey === `${activeExportDataset}:xlsx` ? 'Exporting...' : 'Export Excel (.xlsx)'}</span>
            </button>
            <button
              type="button"
              disabled={exportingKey !== null}
              onClick={() => void handleExport(activeExportDataset, 'pdf')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{exportingKey === `${activeExportDataset}:pdf` ? 'Exporting...' : 'Export PDF'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadActiveReport()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Report Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  selected
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Unified Multi-Dimension Filters */}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
              <Filter className="h-3.5 w-3.5" />
              <span>Report Filters (Applied to Views & All Exports)</span>
            </div>
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="report-preset" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Date Period
              </label>
              <select
                id="report-preset"
                aria-label="Report date preset"
                value={preset}
                onChange={(e) => {
                  const next = e.target.value as ReportDatePreset;
                  setPreset(next);
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                {PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-date-from" className="block text-[11px] font-semibold text-slate-600 mb-1">
                From Date
              </label>
              <input
                id="report-date-from"
                type="date"
                aria-label="Report date from"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPreset('custom');
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
              />
            </div>

            <div>
              <label htmlFor="report-date-to" className="block text-[11px] font-semibold text-slate-600 mb-1">
                To Date
              </label>
              <input
                id="report-date-to"
                type="date"
                aria-label="Report date to"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPreset('custom');
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
              />
            </div>

            <div>
              <label htmlFor="report-status" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Purchase Status
              </label>
              <select
                id="report-status"
                aria-label="Filter by purchase status"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">All Active Statuses</option>
                {(filterOptions?.statuses ?? [
                  'DRAFT',
                  'PENDING_VERIFICATION',
                  'PENDING_APPROVAL',
                  'COMPLETED',
                  'REJECTED',
                  'CANCELLED',
                  'VOIDED',
                ]).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-seller" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Seller
              </label>
              <select
                id="report-seller"
                aria-label="Filter by seller"
                value={sellerId}
                onChange={(e) => {
                  setSellerId(e.target.value);
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">All Sellers</option>
                {(filterOptions?.sellers ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.sellerCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-party" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Party / Dealer
              </label>
              <select
                id="report-party"
                aria-label="Filter by party"
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">All Parties</option>
                {(filterOptions?.parties ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.legalName} ({p.partyCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-brand" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Brand
              </label>
              <select
                id="report-brand"
                aria-label="Filter by brand"
                value={brandId}
                onChange={(e) => {
                  setBrandId(e.target.value);
                  setModelId('');
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">All Brands</option>
                {(filterOptions?.brands ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-model" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Model
              </label>
              <select
                id="report-model"
                aria-label="Filter by model"
                value={modelId}
                onChange={(e) => {
                  setModelId(e.target.value);
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">All Models</option>
                {availableModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {brandId ? `${m.name} (${m.storageSpec})` : `${m.brandName} · ${m.name} (${m.storageSpec})`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-employee" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Employee
              </label>
              <select
                id="report-employee"
                aria-label="Filter by employee"
                value={employeeId}
                onChange={(e) => {
                  setEmployeeId(e.target.value);
                  setImeiPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">All Employees</option>
                {(filterOptions?.employees ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeCode})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-1 lg:col-span-3">
              <label htmlFor="report-search" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Search IMEI 1, IMEI 2, Serial Number, Model, Transaction #, or Seller
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  id="report-search"
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setImeiPage(1);
                  }}
                  placeholder="Search IMEI, serial number, device model, purchase ID / MQT-TX..."
                  className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>
          </div>
        </div>

        {error && <p className="text-xs font-medium text-red-700">{error}</p>}
        {notice && <p className="text-xs font-medium text-emerald-700">{notice}</p>}
      </div>

      {/* TAB A: DAILY REPORTS */}
      {activeTab === 'daily' && dailyReport && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Active Days</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900">{dailyReport.totals.daysCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Transactions</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900">{dailyReport.totals.transactionCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Devices Purchased</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900">{dailyReport.totals.deviceCount}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Total Purchase Value</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                {formatInr(dailyReport.totals.totalPurchaseValue)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-500">Completed / Pending</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                {dailyReport.totals.completedTransactions} / {dailyReport.totals.pendingTransactions}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 overflow-x-auto">
            <div className="flex items-center gap-2 mb-3">
              <Calendar className="h-4 w-4 text-slate-700" />
              <h3 className="text-sm font-bold text-slate-900">Daily Procurement & Employee Summary</h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Transactions</th>
                  <th className="py-2 pr-3">Devices</th>
                  <th className="py-2 pr-3">Pending</th>
                  <th className="py-2 pr-3">Completed</th>
                  <th className="py-2 pr-3">Employee-Wise Summary</th>
                  <th className="py-2 text-right">Total Value (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dailyReport.rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No transactions match the selected filters.
                    </td>
                  </tr>
                ) : (
                  dailyReport.rows.map((row) => (
                    <tr key={row.date} className="align-top">
                      <td className="py-3 pr-3 font-mono font-semibold text-slate-900 whitespace-nowrap">{row.date}</td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-800">{row.transactionCount}</td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-slate-800">{row.deviceCount}</td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-amber-700">{row.pendingTransactions}</td>
                      <td className="py-3 pr-3 font-mono tabular-nums text-emerald-700">{row.completedTransactions}</td>
                      <td className="py-3 pr-3">
                        <div className="space-y-1">
                          {row.employeeSummary.map((emp) => (
                            <div key={emp.employeeId} className="text-[11px] text-slate-700">
                              <span className="font-semibold text-slate-900">{emp.employeeName}</span>
                              <span className="text-slate-500"> ({emp.employeeCode}): </span>
                              <span className="font-mono">
                                {emp.transactionCount} tx · {emp.deviceCount} dev · {formatInr(emp.totalPurchaseValue)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatInr(row.totalPurchaseValue)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB B: PARTY-WISE REPORTS */}
      {activeTab === 'parties' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Party-Wise Procurement Report</h3>
            <span className="text-[11px] text-slate-500">
              Contact details automatically respect <span className="font-mono">sellers:sensitive_read</span> permission.
            </span>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 uppercase text-slate-500">
                <th className="py-2 pr-3">Party / Dealer</th>
                <th className="py-2 pr-3">Contact Details</th>
                <th className="py-2 pr-3">Transactions</th>
                <th className="py-2 pr-3">Devices</th>
                <th className="py-2 pr-3">First Purchase</th>
                <th className="py-2 pr-3">Latest Purchase</th>
                <th className="py-2 text-right">Total Value (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {partyRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No party procurement records match the selected filters.
                  </td>
                </tr>
              ) : (
                partyRows.map((row) => (
                  <tr key={row.partyKey}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{row.partyName}</p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {row.partyType} {row.partyCode ? `· ${row.partyCode}` : row.sellerCode ? `· ${row.sellerCode}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-700">
                      <p>{row.contactPhone}</p>
                      {row.contactEmail && <p className="text-[11px] text-slate-500">{row.contactEmail}</p>}
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.transactionCount}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.deviceCount}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600">{formatDate(row.firstPurchaseDate)}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600">{formatDate(row.latestPurchaseDate)}</td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatInr(row.totalPurchaseValue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB C: BRAND-WISE REPORTS */}
      {activeTab === 'brands' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 overflow-x-auto">
          <div className="flex items-center gap-2 mb-3">
            <Smartphone className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">Brand & Model Procurement Report</h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 uppercase text-slate-500">
                <th className="py-2 pr-3">Brand</th>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Storage</th>
                <th className="py-2 pr-3">Devices</th>
                <th className="py-2 pr-3">Transactions</th>
                <th className="py-2 pr-3 text-right">Average Price</th>
                <th className="py-2 text-right">Total Purchase Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {brandRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No brand/model records match the selected filters.
                  </td>
                </tr>
              ) : (
                brandRows.map((row) => (
                  <tr key={`${row.brandId}:${row.modelId}`}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{row.brandName}</td>
                    <td className="py-2.5 pr-3 text-slate-800">{row.modelName}</td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600">{row.storageSpec}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.deviceCount}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.transactionCount}</td>
                    <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-700">
                      {formatInr(row.averagePurchasePrice)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatInr(row.totalPurchaseValue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB D: EMPLOYEE-WISE REPORTS */}
      {activeTab === 'employees' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 overflow-x-auto">
          <div className="flex items-center gap-2 mb-3">
            <Users className="h-4 w-4 text-slate-700" />
            <h3 className="text-sm font-bold text-slate-900">Employee-Wise Procurement Performance</h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 uppercase text-slate-500">
                <th className="py-2 pr-3">Employee</th>
                <th className="py-2 pr-3">Branch</th>
                <th className="py-2 pr-3">Purchases</th>
                <th className="py-2 pr-3">Devices Recorded</th>
                <th className="py-2 pr-3">Pending Tx</th>
                <th className="py-2 pr-3">Completed Tx</th>
                <th className="py-2 text-right">Total Purchase Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employeeRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No employee purchase records match the selected filters.
                  </td>
                </tr>
              ) : (
                employeeRows.map((row) => (
                  <tr key={row.employeeId}>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">{row.employeeName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{row.employeeCode}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">{row.branchName}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.purchaseCount}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.deviceCount}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-amber-700">{row.pendingTransactions}</td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-emerald-700">{row.completedTransactions}</td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                      {formatInr(row.totalPurchaseValue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB E: IMEI REPORTS */}
      {activeTab === 'imeis' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">IMEI, Serial & Purchase Traceability Report</h3>
              <p className="text-xs text-slate-500">
                Search by IMEI 1, IMEI 2, Serial Number, Device Model, or Purchase ID / Transaction Number.
              </p>
            </div>
            {imeiPagination && (
              <span className="text-xs font-mono text-slate-600">
                Showing page {imeiPagination.page} of {imeiPagination.totalPages} ({imeiPagination.totalItems} devices)
              </span>
            )}
          </div>

          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 uppercase text-slate-500">
                <th className="py-2 pr-3">IMEI 1 / IMEI 2</th>
                <th className="py-2 pr-3">Serial #</th>
                <th className="py-2 pr-3">Brand & Model</th>
                <th className="py-2 pr-3">Purchase Tx</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Seller / Employee</th>
                <th className="py-2 text-right">Price (INR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {imeiRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No matching IMEI/device records found.
                  </td>
                </tr>
              ) : (
                imeiRows.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 font-mono">
                      <p className="font-semibold text-slate-900">{row.imei1}</p>
                      {row.imei2 && <p className="text-[11px] text-slate-500">IMEI 2: {row.imei2}</p>}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-700">{row.serialNumber ?? '—'}</td>
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-slate-900">
                        {row.brandName} {row.modelName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {row.storageSpec} {row.color ? `· ${row.color}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-800">{row.transactionNumber ?? '—'}</td>
                    <td className="py-2.5 pr-3">
                      {row.purchaseStatus ? (
                        <span
                          className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                            row.purchaseStatus,
                          )}`}
                        >
                          {row.purchaseStatus}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700">
                      <p>{row.sellerName ?? '—'}</p>
                      {row.employeeName && <p className="text-[11px] text-slate-500">By {row.employeeName}</p>}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatInr(row.agreedUnitPrice)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {imeiPagination && imeiPagination.totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={!imeiPagination.hasPrevPage}
                onClick={() => setImeiPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={!imeiPagination.hasNextPage}
                onClick={() => setImeiPage((p) => p + 1)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB F: ANALYTICS OVERVIEW & LEGACY ENTITY EXPORTS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {analytics && (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Total Value</p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                    {formatInr(analytics.summary.totalPurchaseValue)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Completed Spend</p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                    {formatInr(analytics.summary.completedSpendTotal)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Receipts Issued</p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                    {analytics.summary.receiptsGenerated}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">Challans Issued</p>
                  <p className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                    {analytics.summary.challansGenerated}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Purchases by Workflow Status</h3>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 uppercase text-slate-500">
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2 pr-3">Transactions</th>
                        <th className="py-2 text-right">Amount (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.byStatus.map((row) => (
                        <tr key={row.status}>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                                row.status,
                              )}`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.count}</td>
                          <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatInr(row.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Active Spend by Payment Method</h3>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 uppercase text-slate-500">
                        <th className="py-2 pr-3">Payment Method</th>
                        <th className="py-2 pr-3">Transactions</th>
                        <th className="py-2 text-right">Amount (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.byPaymentMethod.map((row) => (
                        <tr key={row.paymentMethod}>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">{row.paymentMethod}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-800">{row.count}</td>
                          <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatInr(row.totalAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Authorised Entity Exports (CSV · Excel · PDF)</h3>
              <p className="text-xs text-slate-500">
                Every export applies the active date/dimension filters, enforces backend RBAC, neutralizes spreadsheet formulas, and writes an immutable audit log entry.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {legacyExports
                .filter((item) => item.permitted)
                .map((item) => (
                  <div key={item.type} className="rounded-lg border border-slate-200 p-4 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-slate-900">{item.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{item.description}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          disabled={exportingKey !== null}
                          onClick={() => void handleExport(item.type, fmt)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer uppercase"
                        >
                          <Download className="h-3 w-3" />
                          <span>{exportingKey === `${item.type}:${fmt}` ? '...' : fmt}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
