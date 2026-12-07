import { useCallback, useEffect, useState } from 'react';
import {
  API_ROUTES,
  type CatalogBrandItem,
  type DeviceDetailDto,
  type DeviceListRowDto,
  type PaginationMeta,
} from '@masq/api-contracts';
import { Eye, Smartphone, X } from 'lucide-react';
import { ProtectedDocumentImage } from '../../../../src/components/ProtectedDocumentImage.tsx';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { fetchAdminCatalog } from '../services/admin-api.ts';
import { downloadAuthorizedCsv } from '../utils/export-csv.ts';
import { formatDateTime, formatInr, formatShortDate, statusBadgeClasses } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

export function AdminDevicesPanel() {
  const { authFetch, authFetchBlob, hasPermission } = useEnterpriseAuth();
  const canRead =
    hasPermission('purchases:read_all') ||
    hasPermission('purchases:read_own');
  const canExport = hasPermission('reports:read');

  const [devices, setDevices] = useState<DeviceListRowDto[]>([]);
  const [brands, setBrands] = useState<CatalogBrandItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [selectedDevice, setSelectedDevice] = useState<DeviceDetailDto | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [conditionFilter, setConditionFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminCatalog()
      .then(setBrands)
      .catch(() => undefined);
  }, []);

  const loadDevices = useCallback(async () => {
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
      if (brandFilter) params.set('brandId', brandFilter);
      if (conditionFilter) params.set('conditionGrade', conditionFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch<DeviceListRowDto[]>(`${API_ROUTES.V1.DEVICES}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setDevices(res.data);
        setPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, brandFilter, canRead, conditionFilter, dateFrom, dateTo, limit, page, search, sortBy, sortOrder]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  function handleSort(field: string) {
    setPage(1);
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  }

  async function inspectDevice(id: string) {
    setDetailLoading(true);
    setError(null);
    try {
      const res = await authFetch<DeviceDetailDto>(`${API_ROUTES.V1.DEVICES}/${id}`);
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setSelectedDevice(res.data);
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const ok = await downloadAuthorizedCsv(authFetchBlob, 'devices', {
        search,
        status: conditionFilter,
        dateFrom,
        dateTo,
      });
      if (!ok) setError('Unable to export devices CSV.');
    } finally {
      setExporting(false);
    }
  }

  function resetFilters() {
    setSearch('');
    setBrandFilter('');
    setConditionFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  if (!canRead) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your role does not include permission to view device inventory records.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DataTableShell
        title="Device Inventory & Inspection Ledger"
        subtitle="Inspect acquired mobile hardware, specifications, condition grades, IMEIs, photographs, and dispatch history."
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search device code, brand, model, serial #, IMEI, or transaction #..."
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
              aria-label="Filter by brand"
              value={brandFilter}
              onChange={(e) => {
                setBrandFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by condition"
              value={conditionFilter}
              onChange={(e) => {
                setConditionFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Conditions</option>
              <option value="GRADE_A_MINT">Grade A · Mint</option>
              <option value="GRADE_B_GOOD">Grade B · Good</option>
              <option value="GRADE_C_FAIR">Grade C · Fair</option>
              <option value="GRADE_D_DAMAGED">Grade D · Damaged</option>
            </select>
          </>
        }
        hasActiveFilters={Boolean(search || brandFilter || conditionFilter || dateFrom || dateTo)}
        onResetFilters={resetFilters}
        onRefresh={() => void loadDevices()}
        canExport={canExport}
        onExportCsv={() => void handleExport()}
        exporting={exporting}
        loading={loading}
        error={error}
        isEmpty={devices.length === 0}
        emptyTitle="No devices match your filters"
        emptyDescription="Devices added via purchase transactions will appear here with full IMEI and photograph links."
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
              <SortableTh label="Device" field="deviceCode" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <th className="py-2.5 pr-4 font-semibold">Specifications</th>
              <th className="py-2.5 pr-4 font-semibold">IMEI / Serial</th>
              <SortableTh
                label="Condition"
                field="conditionGrade"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
              />
              <th className="py-2.5 pr-4 font-semibold">Purchase & Value</th>
              <SortableTh label="Recorded" field="createdAt" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <th className="py-2.5 text-right font-semibold">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {devices.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50/70">
                <td className="py-3 pr-4">
                  <div className="font-mono font-bold text-slate-900">{d.deviceCode}</div>
                  <div className="font-semibold text-slate-800">
                    {d.brandName} {d.modelName}
                  </div>
                </td>
                <td className="py-3 pr-4 text-slate-700">
                  <div className="font-mono">
                    {d.storageSpec}
                    {d.ramSpec ? ` · ${d.ramSpec}` : ''}
                  </div>
                  <div className="text-slate-500">
                    {d.color ?? 'Standard'} · {d.imageCount} photo(s)
                  </div>
                </td>
                <td className="py-3 pr-4 font-mono tabular-nums">
                  {d.imeis.map((i) => (
                    <div key={i.id} className="text-slate-800">
                      IMEI {i.slotIndex}: {i.imeiNumber}
                    </div>
                  ))}
                  {d.serialNumber && <div className="text-[11px] text-slate-500">SN: {d.serialNumber}</div>}
                </td>
                <td className="py-3 pr-4">
                  <span
                    className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                      d.conditionGrade,
                    )}`}
                  >
                    {d.conditionGrade}
                  </span>
                  {d.challanCount > 0 && (
                    <div className="mt-1 font-mono text-[11px] text-slate-500">
                      {d.challanCount} challan(s)
                    </div>
                  )}
                </td>
                <td className="py-3 pr-4">
                  {d.purchase ? (
                    <>
                      <div className="font-mono font-semibold text-slate-900">
                        {d.purchase.transactionNumber}
                      </div>
                      <div className="font-mono tabular-nums text-slate-700">
                        {formatInr(d.purchase.agreedUnitPrice)}
                      </div>
                      <div className="text-[11px] text-slate-500">{d.purchase.sellerName}</div>
                    </>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                  {formatShortDate(d.createdAt)}
                </td>
                <td className="py-3 text-right">
                  <button
                    type="button"
                    disabled={detailLoading}
                    onClick={() => void inspectDevice(d.id)}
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

      {selectedDevice && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <Smartphone className="h-5 w-5 text-slate-800" />
              <div>
                <p className="text-xs font-mono text-slate-500">
                  {selectedDevice.deviceCode} · Recorded {formatDateTime(selectedDevice.createdAt)}
                </p>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedDevice.brandName} {selectedDevice.modelName} ({selectedDevice.storageSpec})
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDevice(null)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Close</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 text-xs">
            <div className="space-y-2">
              <p className="font-bold uppercase tracking-wider text-slate-500">Hardware & IMEIs</p>
              <p>
                <span className="text-slate-500">Condition:</span>{' '}
                <span className="font-semibold text-slate-900">{selectedDevice.conditionGrade}</span>
              </p>
              <p>
                <span className="text-slate-500">Colour / RAM:</span> {selectedDevice.color ?? '—'} ·{' '}
                {selectedDevice.ramSpec ?? '—'}
              </p>
              <p>
                <span className="text-slate-500">Serial Number:</span>{' '}
                <span className="font-mono">{selectedDevice.serialNumber ?? '—'}</span>
              </p>
              <div className="space-y-1 pt-1">
                {selectedDevice.imeis.map((i) => (
                  <div key={i.id} className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono">
                    IMEI {i.slotIndex}: {i.imeiNumber} · Luhn: {i.isValidLuhn ? 'PASS' : 'FAIL'} · {i.recordStatus}
                  </div>
                ))}
              </div>
              {selectedDevice.notes && (
                <p className="pt-1 text-slate-600">Notes: {selectedDevice.notes}</p>
              )}
            </div>

            <div className="space-y-2">
              <p className="font-bold uppercase tracking-wider text-slate-500">Functional Checks & Accessories</p>
              <div className="grid grid-cols-2 gap-1.5">
                {Object.entries(selectedDevice.functionalChecks).map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between rounded border border-slate-200 px-2 py-1">
                    <span className="text-slate-700 truncate">{k}</span>
                    <span className={`font-mono font-semibold ${v ? 'text-emerald-700' : 'text-red-700'}`}>
                      {v ? 'PASS' : 'ISSUE'}
                    </span>
                  </div>
                ))}
              </div>
              {Object.keys(selectedDevice.accessoriesIncluded).length > 0 && (
                <div className="pt-2 flex flex-wrap gap-1.5">
                  {Object.entries(selectedDevice.accessoriesIncluded).map(([k, v]) => (
                    <span
                      key={k}
                      className={`rounded border px-2 py-0.5 text-[11px] font-mono ${
                        v
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {k}: {v ? 'Yes' : 'No'}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="font-bold uppercase tracking-wider text-slate-500">Purchase & Delivery Challans</p>
              {selectedDevice.purchase && (
                <div className="rounded border border-slate-200 p-2.5 space-y-1">
                  <div className="font-mono font-bold text-slate-900">
                    {selectedDevice.purchase.transactionNumber} ({selectedDevice.purchase.status})
                  </div>
                  <div className="text-slate-600">
                    Seller: {selectedDevice.purchase.sellerName} ({selectedDevice.purchase.sellerCode})
                  </div>
                  <div className="font-mono font-semibold tabular-nums text-slate-900">
                    {formatInr(selectedDevice.purchase.agreedUnitPrice)}
                  </div>
                </div>
              )}
              {selectedDevice.challans.length === 0 ? (
                <p className="text-slate-500">Not dispatched on any Delivery Challan yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedDevice.challans.map((c) => (
                    <div key={c.id} className="rounded border border-slate-200 p-2 font-mono text-[11px]">
                      <span className="font-bold text-slate-900">{c.challanNumber}</span> · {c.status} ·{' '}
                      {c.receivingPartyName}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {selectedDevice.images.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Captured Device Photographs ({selectedDevice.images.length})
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {selectedDevice.images.map((img) => (
                  <div key={img.id} className="rounded-lg border border-slate-200 p-1.5 space-y-1">
                    <ProtectedDocumentImage
                      contentUrl={img.contentUrl}
                      alt={img.slot}
                      className="h-24 w-full rounded object-cover bg-slate-100"
                    />
                    <p className="text-[10px] font-mono text-slate-600 truncate">{img.slot}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
