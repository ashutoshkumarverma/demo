import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  type DeviceDetailDto,
  type ImeiCheckResult,
  type ImeiRecordRowDto,
  type PaginationMeta,
} from '@masq/api-contracts';
import { Eye, SearchCheck, ShieldCheck, X } from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { validateAdminImei } from '../services/admin-api.ts';
import { downloadAuthorizedCsv } from '../utils/export-csv.ts';
import { formatDateTime, formatInr, formatShortDate, statusBadgeClasses } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

export function AdminImeiRecordsPanel() {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canRead =
    hasPermission('purchases:read_all') ||
    hasPermission('purchases:read_own');
  const canExport = hasPermission('reports:read');

  const [records, setRecords] = useState<ImeiRecordRowDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [inspectedDevice, setInspectedDevice] = useState<DeviceDetailDto | null>(null);

  const [imeiInput, setImeiInput] = useState('');
  const [checkResult, setCheckResult] = useState<ImeiCheckResult | null>(null);
  const [checking, setChecking] = useState(false);

  const [search, setSearch] = useState('');
  const [recordStatusFilter, setRecordStatusFilter] = useState('');
  const [luhnFilter, setLuhnFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadImeis = useCallback(async () => {
    if (!canRead) return;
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
      if (recordStatusFilter) params.set('recordStatus', recordStatusFilter);
      if (luhnFilter) params.set('isValidLuhn', luhnFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch<ImeiRecordRowDto[]>(`${API_ROUTES.V1.DEVICES_IMEIS}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setRecords(res.data);
        setPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, canRead, dateFrom, dateTo, limit, luhnFilter, page, recordStatusFilter, search, sortBy, sortOrder]);

  useEffect(() => {
    void loadImeis();
  }, [loadImeis]);

  async function handleValidateImei(event: FormEvent) {
    event.preventDefault();
    if (!imeiInput.trim()) return;
    setError(null);
    setChecking(true);
    try {
      const res = await validateAdminImei(imeiInput);
      setCheckResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'IMEI validation failed.');
    } finally {
      setChecking(false);
    }
  }

  async function handleInspectDevice(deviceId: string) {
    const res = await authFetch<DeviceDetailDto>(`${API_ROUTES.V1.DEVICES}/${deviceId}`);
    if (res.success) {
      setInspectedDevice(res.data);
    } else {
      setError(res.error.message);
    }
  }

  function handleSort(field: string) {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const ok = await downloadAuthorizedCsv(authFetchBlob, 'imeis', {
        search,
        status: recordStatusFilter,
        dateFrom,
        dateTo,
      });
      if (!ok) setError('Unable to export IMEI records CSV.');
    } finally {
      setExporting(false);
    }
  }

  function resetFilters() {
    setSearch('');
    setRecordStatusFilter('');
    setLuhnFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  if (!canRead) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your role does not include permission to search IMEI records.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleValidateImei} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <SearchCheck className="h-4 w-4 text-slate-800" />
          <div>
            <h2 className="text-sm font-bold text-slate-900">15-Digit IMEI Luhn & Duplicate Lookup</h2>
            <p className="text-xs text-slate-500">
              Checks Luhn checksum validity and locates any previous company intake transactions for the same IMEI.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={imeiInput}
            onChange={(e) => setImeiInput(e.target.value)}
            placeholder="Enter 15-digit IMEI number..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
          />
          <button
            type="submit"
            disabled={checking}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            {checking ? 'Validating...' : 'Check IMEI Registry'}
          </button>
        </div>
        {checkResult && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>
                {checkResult.normalized || imeiInput} · Disposition: {checkResult.disposition}
              </span>
            </div>
            <p className="font-mono text-[11px] text-slate-600">
              Format: {checkResult.isFormatValid ? 'VALID_15_DIGITS' : 'INVALID'} · Luhn Checksum:{' '}
              {checkResult.isLuhnValid ? 'PASS' : 'FAIL'} · Company Matches: {checkResult.matchedRecordsCount}
            </p>
            {checkResult.matchedTransactions.length > 0 && (
              <div className="space-y-1 pt-1">
                {checkResult.matchedTransactions.map((m, idx) => (
                  <div key={idx} className="font-mono text-[11px] text-slate-700">
                    Tx: {m.transactionNumber} ({m.purchaseStatus}) · {m.brand} {m.model} · Status: {m.recordStatus}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </form>

      <DataTableShell
        title="IMEI & Serial Compliance Ledger"
        subtitle="Traceable IMEI 1 & IMEI 2 history across all purchased mobile devices with Luhn status and duplicate override flags."
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search IMEI, device code, serial #, brand, model, or transaction #..."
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
              aria-label="Filter by IMEI status"
              value={recordStatusFilter}
              onChange={(e) => {
                setRecordStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Record Statuses</option>
              <option value="CLEAN">CLEAN</option>
              <option value="HOLD">HOLD</option>
              <option value="FLAGGED">FLAGGED</option>
            </select>
            <select
              aria-label="Filter by Luhn check"
              value={luhnFilter}
              onChange={(e) => {
                setLuhnFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Luhn Checks</option>
              <option value="true">Luhn Passed</option>
              <option value="false">Luhn Failed</option>
            </select>
          </>
        }
        hasActiveFilters={Boolean(search || recordStatusFilter || luhnFilter || dateFrom || dateTo)}
        onResetFilters={resetFilters}
        onRefresh={() => void loadImeis()}
        canExport={canExport}
        onExportCsv={() => void handleExport()}
        exporting={exporting}
        loading={loading}
        error={error}
        isEmpty={records.length === 0}
        emptyTitle="No IMEI records found"
        emptyDescription="IMEI numbers captured during device procurement appear here for traceability and duplicate auditing."
        pagination={pagination}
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
              <SortableTh label="IMEI Number" field="imeiNumber" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <th className="py-2.5 pr-4 font-semibold">Device</th>
              <SortableTh
                label="Disposition"
                field="duplicateDisposition"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
              />
              <SortableTh
                label="Record Status"
                field="recordStatus"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
              />
              <th className="py-2.5 pr-4 font-semibold">Purchase & Seller</th>
              <SortableTh label="Logged" field="createdAt" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <th className="py-2.5 text-right font-semibold">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {records.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <td className="py-3 pr-4">
                  <div className="font-mono font-bold tabular-nums text-slate-900">{r.imeiNumber}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    Slot {r.slotIndex} · Luhn: {r.isValidLuhn ? 'PASS' : 'FAIL'}
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <div className="font-semibold text-slate-900">
                    {r.brandName} {r.modelName} ({r.storageSpec})
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {r.deviceCode} {r.serialNumber ? `· SN: ${r.serialNumber}` : ''}
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <div className="font-mono text-slate-800">{r.duplicateDisposition}</div>
                  {r.overrideReason && (
                    <div className="text-[11px] text-amber-700">Override: {r.overrideReason}</div>
                  )}
                </td>
                <td className="py-3 pr-4">
                  <span
                    className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                      r.recordStatus,
                    )}`}
                  >
                    {r.recordStatus}
                  </span>
                </td>
                <td className="py-3 pr-4">
                  {r.purchase ? (
                    <>
                      <div className="font-mono font-semibold text-slate-900">{r.purchase.transactionNumber}</div>
                      <div className="text-[11px] text-slate-600">
                        {r.purchase.sellerName} ({r.purchase.sellerCode})
                      </div>
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                  {formatShortDate(r.createdAt)}
                </td>
                <td className="py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void handleInspectDevice(r.deviceId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Device</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {inspectedDevice && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <p className="font-mono text-slate-500">
                {inspectedDevice.deviceCode} · Recorded {formatDateTime(inspectedDevice.createdAt)}
              </p>
              <h3 className="text-sm font-bold text-slate-900">
                {inspectedDevice.brandName} {inspectedDevice.modelName} ({inspectedDevice.storageSpec})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setInspectedDevice(null)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close</span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <p className="font-semibold text-slate-700">IMEI Numbers</p>
              {inspectedDevice.imeis.map((i) => (
                <p key={i.id} className="font-mono text-slate-800 mt-1">
                  Slot {i.slotIndex}: {i.imeiNumber} ({i.recordStatus})
                </p>
              ))}
            </div>
            <div>
              <p className="font-semibold text-slate-700">Purchase Link</p>
              {inspectedDevice.purchase ? (
                <p className="mt-1 font-mono text-slate-800">
                  {inspectedDevice.purchase.transactionNumber} · {formatInr(inspectedDevice.purchase.agreedUnitPrice)}
                </p>
              ) : (
                <p className="mt-1 text-slate-500">—</p>
              )}
            </div>
            <div>
              <p className="font-semibold text-slate-700">Condition & Color</p>
              <p className="mt-1 text-slate-800">
                {inspectedDevice.conditionGrade} · {inspectedDevice.color ?? 'Standard'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
