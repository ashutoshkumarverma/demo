import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  type AuditLogRow,
  type CompanySettingRow,
  type PaginationMeta,
} from '@masq/api-contracts';
import { Eye, RefreshCw, Settings, X } from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { downloadAuthorizedCsv } from '../utils/export-csv.ts';
import { formatDateTime } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

interface AdminGovernancePanelProps {
  mode?: 'audit' | 'settings';
}

export function AdminGovernancePanel({ mode = 'audit' }: AdminGovernancePanelProps) {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canReadAudit = hasPermission('audit:read');
  const canReadSettings = hasPermission('settings:read');
  const canManageSettings = hasPermission('settings:manage');
  const canExport = hasPermission('reports:read') && canReadAudit;

  // Audit logs state
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogRow | null>(null);
  const [search, setSearch] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Settings state
  const [settings, setSettings] = useState<CompanySettingRow[]>([]);
  const [retentionDays, setRetentionDays] = useState('1825');
  const [customKey, setCustomKey] = useState('');
  const [customCategory, setCustomCategory] = useState('COMPLIANCE');
  const [customValue, setCustomValue] = useState('');
  const [customDesc, setCustomDesc] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAuditLogs = useCallback(async () => {
    if (!canReadAudit) return;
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
      if (entityFilter) params.set('entityType', entityFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch<AuditLogRow[]>(`${API_ROUTES.V1.AUDIT_LOGS}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setLogs(res.data);
        setPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, canReadAudit, dateFrom, dateTo, entityFilter, limit, page, search, sortBy, sortOrder]);

  const loadSettings = useCallback(async () => {
    if (!canReadSettings) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch<CompanySettingRow[]>(API_ROUTES.V1.SETTINGS);
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setSettings(res.data);
      const retention = res.data.find((s) => s.settingKey === 'kyc_retention_days');
      if (retention) {
        try {
          const parsed = JSON.parse(retention.settingValueJson) as { days?: number } | number;
          const days = typeof parsed === 'number' ? parsed : parsed?.days;
          if (days) setRetentionDays(String(days));
        } catch {
          // ignore parse fallback
        }
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, canReadSettings]);

  useEffect(() => {
    if (mode === 'audit') {
      void loadAuditLogs();
    } else {
      void loadSettings();
    }
  }, [loadAuditLogs, loadSettings, mode]);

  async function handleSaveRetention(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    const daysNum = Number(retentionDays);
    if (!Number.isInteger(daysNum) || daysNum < 30 || daysNum > 3650) {
      setError('Retention days must be an integer between 30 and 3650.');
      return;
    }

    const res = await authFetch<CompanySettingRow>(`${API_ROUTES.V1.SETTINGS}/kyc_retention_days`, {
      method: 'PUT',
      body: JSON.stringify({
        category: 'KYC_COMPLIANCE',
        value: { days: daysNum },
        description: 'Configurable KYC record retention period in days',
      }),
    });

    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setNotice(`Updated KYC retention period to ${daysNum} days.`);
    await loadSettings();
  }

  async function handleSaveCustomSetting(event: FormEvent) {
    event.preventDefault();
    if (!customKey.trim()) return;
    setError(null);
    setNotice(null);

    let parsedValue: unknown = customValue;
    try {
      parsedValue = JSON.parse(customValue);
    } catch {
      parsedValue = customValue;
    }

    const res = await authFetch<CompanySettingRow>(
      `${API_ROUTES.V1.SETTINGS}/${encodeURIComponent(customKey.trim())}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          category: customCategory,
          value: parsedValue,
          description: customDesc || undefined,
        }),
      },
    );
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setNotice(`Saved configuration setting "${res.data.settingKey}".`);
    setCustomKey('');
    setCustomValue('');
    setCustomDesc('');
    await loadSettings();
  }

  async function handleExportAudit() {
    setExporting(true);
    setError(null);
    try {
      const ok = await downloadAuthorizedCsv(authFetchBlob, 'audit-logs', { search, dateFrom, dateTo });
      if (!ok) setError('Unable to export audit logs CSV.');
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

  if (mode === 'settings') {
    if (!canReadSettings) {
      return (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Your role does not include <span className="font-mono">settings:read</span> permission.
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-slate-800" />
              <div>
                <h2 className="text-base font-bold text-slate-900">Compliance & Company Settings</h2>
                <p className="text-xs text-slate-500">
                  Manage company-wide compliance retention policies, approval rules, and operational parameters.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadSettings()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {error && <p className="text-xs font-medium text-red-700">{error}</p>}
          {notice && <p className="text-xs font-medium text-emerald-700">{notice}</p>}

          {canManageSettings && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 border-t border-slate-100 pt-4">
              <form onSubmit={handleSaveRetention} className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">KYC Retention Window</p>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Retention Period (30–3650 Days)
                    </label>
                    <input
                      type="number"
                      min={30}
                      max={3650}
                      value={retentionDays}
                      onChange={(e) => setRetentionDays(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Update Retention
                  </button>
                </div>
              </form>

              <form onSubmit={handleSaveCustomSetting} className="space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Update / Create Configuration Key
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={customKey}
                    onChange={(e) => setCustomKey(e.target.value)}
                    placeholder="Setting Key (e.g. default_branch)"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    placeholder="Category"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    required
                    value={customValue}
                    onChange={(e) => setCustomValue(e.target.value)}
                    placeholder='JSON or text value (e.g. {"enabled":true})'
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={customDesc}
                    onChange={(e) => setCustomDesc(e.target.value)}
                    placeholder="Description (optional)"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  Save Setting Key
                </button>
              </form>
            </div>
          )}

          <div className="overflow-x-auto pt-2 border-t border-slate-100">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th className="py-2 pr-4">Key</th>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Value</th>
                  <th className="py-2 pr-4">Description</th>
                  <th className="py-2">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {settings.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900">{s.settingKey}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-600">{s.category}</td>
                    <td className="py-2.5 pr-4 font-mono text-slate-800">{s.settingValueJson}</td>
                    <td className="py-2.5 pr-4 text-slate-500">{s.description ?? '—'}</td>
                    <td className="py-2.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(s.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (!canReadAudit) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your role does not include <span className="font-mono">audit:read</span> permission.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DataTableShell
        title="Immutable Audit Log Stream"
        subtitle="Cryptographically traceable compliance log of authentication events, purchase approvals, KYC checks, documents, and configuration updates."
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search action, entity ID, reason, employee name, or code..."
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
          <select
            aria-label="Filter by entity type"
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="">All Entities</option>
            <option value="Purchase">Purchase</option>
            <option value="Seller">Seller</option>
            <option value="SellerVerification">SellerVerification</option>
            <option value="PurchaseReceipt">PurchaseReceipt</option>
            <option value="DeliveryChallan">DeliveryChallan</option>
            <option value="TermsVersion">TermsVersion</option>
            <option value="DocumentTemplate">DocumentTemplate</option>
            <option value="User">User</option>
            <option value="Role">Role</option>
            <option value="CompanySetting">CompanySetting</option>
            <option value="ReportExport">ReportExport</option>
          </select>
        }
        hasActiveFilters={Boolean(search || entityFilter || dateFrom || dateTo)}
        onResetFilters={() => {
          setSearch('');
          setEntityFilter('');
          setDateFrom('');
          setDateTo('');
          setPage(1);
        }}
        onRefresh={() => void loadAuditLogs()}
        canExport={canExport}
        onExportCsv={() => void handleExportAudit()}
        exporting={exporting}
        loading={loading}
        error={error}
        isEmpty={logs.length === 0}
        emptyTitle="No audit log entries match filters"
        emptyDescription="System and employee actions appear here chronologically with immutable snapshots."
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
              <SortableTh label="Timestamp" field="createdAt" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <SortableTh label="Action" field="action" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <SortableTh label="Entity" field="entityType" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <th className="py-2.5 pr-4 font-semibold">Actor</th>
              <th className="py-2.5 pr-4 font-semibold">Summary</th>
              <th className="py-2.5 text-right font-semibold">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50/70">
                <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {formatDateTime(log.createdAt)}
                </td>
                <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900">{log.action}</td>
                <td className="py-2.5 pr-4 font-mono text-slate-700">
                  {log.entityType} · {log.entityId.slice(0, 12)}
                </td>
                <td className="py-2.5 pr-4 text-slate-700">
                  {log.actor ? `${log.actor.fullName} (${log.actor.employeeCode})` : 'System'}
                </td>
                <td className="py-2.5 pr-4 text-slate-600 max-w-xs truncate">
                  {log.reason || log.afterJson || '—'}
                </td>
                <td className="py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => setSelectedLog(log)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Eye className="h-3 w-3" />
                    <span>Diff</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {selectedLog && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <p className="font-mono font-bold text-slate-900">
                {selectedLog.action} · {selectedLog.entityType} ({selectedLog.entityId})
              </p>
              <p className="text-slate-500 font-mono">
                Timestamp: {formatDateTime(selectedLog.createdAt)} · IP: {selectedLog.ipAddress ?? '—'} · Actor:{' '}
                {selectedLog.actor ? `${selectedLog.actor.fullName} (${selectedLog.actor.employeeCode})` : 'System'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedLog(null)}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close</span>
            </button>
          </div>
          {selectedLog.reason && (
            <p className="text-slate-700">
              <span className="font-semibold">Reason:</span> {selectedLog.reason}
            </p>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <p className="font-semibold text-slate-700 mb-1">Before Snapshot</p>
              <pre className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                {selectedLog.beforeJson || 'null'}
              </pre>
            </div>
            <div>
              <p className="font-semibold text-slate-700 mb-1">After Snapshot</p>
              <pre className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                {selectedLog.afterJson || 'null'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
