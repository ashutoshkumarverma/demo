import { useCallback, useEffect, useState } from 'react';
import {
  API_ROUTES,
  type PaginationMeta,
  type PurchaseDetailDto,
  type PurchaseSummaryRow,
} from '@masq/api-contracts';
import { Eye } from 'lucide-react';
import { PurchaseDetailView } from '../../../../src/components/PurchaseDetailView.tsx';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { downloadAuthorizedCsv } from '../utils/export-csv.ts';
import { formatDateTime, formatInr, statusBadgeClasses } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

export function AdminPurchasesPanel() {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canView = hasPermission('purchases:read_all') || hasPermission('purchases:read_own');
  const canExport = hasPermission('reports:read');

  const [purchases, setPurchases] = useState<PurchaseSummaryRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [selected, setSelected] = useState<PurchaseDetailDto | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('purchasedAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPurchases = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
        sortBy,
        sortOrder,
      });
      if (statusFilter) params.set('status', statusFilter);
      if (paymentFilter) params.set('paymentMethod', paymentFilter);
      if (search.trim()) params.set('search', search.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch<PurchaseSummaryRow[]>(`${API_ROUTES.V1.PURCHASES}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setPurchases(res.data);
        setPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, canView, dateFrom, dateTo, limit, page, paymentFilter, search, sortBy, sortOrder, statusFilter]);

  useEffect(() => {
    void loadPurchases();
  }, [loadPurchases]);

  function handleSort(field: string) {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
  }

  async function inspectPurchase(id: string) {
    setError(null);
    const res = await authFetch<PurchaseDetailDto>(`${API_ROUTES.V1.PURCHASES}/${id}`);
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setSelected(res.data);
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const ok = await downloadAuthorizedCsv(authFetchBlob, 'purchases', {
        search,
        status: statusFilter,
        dateFrom,
        dateTo,
      });
      if (!ok) setError('Unable to export purchase transactions CSV.');
    } finally {
      setExporting(false);
    }
  }

  function resetFilters() {
    setSearch('');
    setStatusFilter('');
    setPaymentFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  if (!canView) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your role does not include permission to view purchase transactions.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DataTableShell
        title="Purchase Transactions & Approvals"
        subtitle="Review multi-device purchases, verify mandatory photos and seller agreements, approve high-value buys, or execute controlled corrections."
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search transaction #, seller, or IMEI..."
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
              aria-label="Filter by purchase status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING_VERIFICATION">Pending Verification</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="COMPLETED">Completed</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="VOIDED">Voided</option>
            </select>
            <select
              aria-label="Filter by payment method"
              value={paymentFilter}
              onChange={(e) => {
                setPaymentFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Payment Methods</option>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CHEQUE">Cheque</option>
              <option value="CREDIT_ADJUSTMENT">Credit Adjustment</option>
            </select>
          </>
        }
        hasActiveFilters={Boolean(search || statusFilter || paymentFilter || dateFrom || dateTo)}
        onResetFilters={resetFilters}
        onRefresh={() => void loadPurchases()}
        canExport={canExport}
        onExportCsv={() => void handleExport()}
        exporting={exporting}
        loading={loading}
        error={error}
        isEmpty={purchases.length === 0}
        emptyTitle="No purchase transactions found"
        emptyDescription="Purchases created via the employee intake flow appear here for verification, approval, receipt issuance, and challan dispatch."
        pagination={pagination}
        page={page}
        limit={limit}
        onPageChange={setPage}
        onLimitChange={(nextLimit) => {
          setLimit(nextLimit);
          setPage(1);
        }}
        columnCount={7}
      >
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 uppercase text-slate-500">
              <SortableTh
                label="Transaction"
                field="purchasedAt"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
              />
              <th className="py-2.5 pr-4 font-semibold">Seller & KYC</th>
              <th className="py-2.5 pr-4 font-semibold">Buyer</th>
              <th className="py-2.5 pr-4 font-semibold">Devices</th>
              <SortableTh
                label="Amount (INR)"
                field="totalAmount"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
              />
              <SortableTh
                label="Status"
                field="status"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
              />
              <th className="py-2.5 text-right font-semibold">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {purchases.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/70">
                <td className="py-3 pr-4">
                  <div className="font-mono font-bold text-slate-900">{p.transactionNumber}</div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {formatDateTime(p.purchasedAt)}
                  </div>
                </td>
                <td className="py-3 pr-4">
                  <div className="font-semibold text-slate-900">{p.sellerName}</div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {p.sellerCode} · KYC: {p.sellerVerificationStatus}
                  </div>
                </td>
                <td className="py-3 pr-4 text-slate-700">
                  <div>{p.employeeName}</div>
                  <div className="font-mono text-[11px] text-slate-500">{p.employeeCode}</div>
                </td>
                <td className="py-3 pr-4 font-mono tabular-nums text-slate-700">{p.deviceCount}</td>
                <td className="py-3 pr-4">
                  <div className="font-mono font-bold tabular-nums text-slate-900">
                    {formatInr(p.totalAmount)}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">{p.paymentMethod}</div>
                </td>
                <td className="py-3 pr-4">
                  <span
                    className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                      p.status,
                    )}`}
                  >
                    {p.status}
                  </span>
                </td>
                <td className="py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void inspectPurchase(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Inspect</span>
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTableShell>

      {selected && (
        <PurchaseDetailView
          purchase={selected}
          onUpdated={(updated) => {
            setSelected(updated);
            void loadPurchases();
          }}
          onOpenCorrectionDraft={(replacement) => {
            setSelected(replacement);
            void loadPurchases();
          }}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
