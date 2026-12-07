import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  type CatalogBrandItem,
  type ImeiCheckResult,
  type ReportsAnalyticsDto,
} from '@masq/api-contracts';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileCheck2,
  IndianRupee,
  RefreshCw,
  SearchCheck,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Truck,
  Users,
} from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { fetchAdminCatalog, validateAdminImei } from '../services/admin-api.ts';
import { formatDateTime, formatInr, statusBadgeClasses } from '../utils/format.ts';

interface AdminOverviewPanelProps {
  onNavigateModule: (moduleId: string) => void;
}

export function AdminOverviewPanel({ onNavigateModule }: AdminOverviewPanelProps) {
  const { authFetch, hasPermission } = useEnterpriseAuth();
  const canReadReports = hasPermission('reports:read');
  const canReadPurchases = hasPermission('purchases:read_all') || hasPermission('purchases:read_own');
  const canReadSellers = hasPermission('sellers:read');
  const canReadChallans = hasPermission('challans:read');

  const [analytics, setAnalytics] = useState<ReportsAnalyticsDto | null>(null);
  const [brands, setBrands] = useState<CatalogBrandItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [imeiQuery, setImeiQuery] = useState('');
  const [imeiResult, setImeiResult] = useState<ImeiCheckResult | null>(null);
  const [imeiChecking, setImeiChecking] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [catalogData, analyticsRes] = await Promise.all([
        fetchAdminCatalog(),
        canReadReports
          ? authFetch<ReportsAnalyticsDto>(API_ROUTES.V1.REPORTS_ANALYTICS)
          : Promise.resolve(null),
      ]);
      setBrands(catalogData);
      if (analyticsRes) {
        if (!analyticsRes.success) {
          setError(analyticsRes.error.message);
        } else {
          setAnalytics(analyticsRes.data);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, canReadReports]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleImeiCheck(event: FormEvent) {
    event.preventDefault();
    if (!imeiQuery.trim()) return;
    setError(null);
    setImeiChecking(true);
    try {
      const res = await validateAdminImei(imeiQuery);
      setImeiResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'IMEI validation failed.');
    } finally {
      setImeiChecking(false);
    }
  }

  const summary = analytics?.summary ?? null;
  const totalModels = brands.reduce((sum, b) => sum + b.models.length, 0);

  const kpiCards = summary
    ? [
        {
          id: 'totalPurchases',
          label: 'Total Purchases',
          value: String(summary.totalPurchases),
          sub: 'All recorded transactions',
          icon: ShoppingBag,
          target: canReadPurchases ? 'purchases' : undefined,
        },
        {
          id: 'todaysPurchases',
          label: "Today's Purchases",
          value: String(summary.todaysPurchases),
          sub: formatInr(summary.todaysPurchaseValue),
          icon: Clock,
          target: canReadPurchases ? 'purchases' : undefined,
        },
        {
          id: 'monthlyPurchases',
          label: 'Monthly Purchases',
          value: String(summary.monthlyPurchases),
          sub: formatInr(summary.monthlyPurchaseValue),
          icon: ShoppingBag,
          target: canReadPurchases ? 'purchases' : undefined,
        },
        {
          id: 'totalDevices',
          label: 'Total Devices',
          value: String(summary.totalDevices),
          sub: `${brands.length} brands · ${totalModels} models`,
          icon: Smartphone,
          target: 'devices',
        },
        {
          id: 'totalPurchaseValue',
          label: 'Total Purchase Value',
          value: formatInr(summary.totalPurchaseValue),
          sub: `Completed: ${formatInr(summary.completedSpendTotal)}`,
          icon: IndianRupee,
          target: canReadReports ? 'reports' : undefined,
        },
        {
          id: 'registeredSellers',
          label: 'Registered Sellers',
          value: String(summary.registeredSellers),
          sub: `${summary.verifiedKycCount} KYC verified`,
          icon: Users,
          target: canReadSellers ? 'sellers_parties' : undefined,
        },
        {
          id: 'pendingVerification',
          label: 'Pending Verification',
          value: String(summary.pendingVerification),
          sub: `${summary.pendingKycVerifications} KYC · ${summary.pendingVerificationPurchases} Tx`,
          icon: ShieldCheck,
          target: canReadSellers ? 'seller_verification' : undefined,
        },
        {
          id: 'completedPurchases',
          label: 'Completed Purchases',
          value: String(summary.completedPurchases),
          sub: `${summary.pendingApprovalPurchases} awaiting approval`,
          icon: CheckCircle2,
          target: canReadPurchases ? 'purchases' : undefined,
        },
        {
          id: 'receiptsGenerated',
          label: 'Receipts Generated',
          value: String(summary.receiptsGenerated),
          sub: 'Immutable PDF vault receipts',
          icon: FileCheck2,
          target: 'purchase_receipts',
        },
        {
          id: 'challansGenerated',
          label: 'Challans Generated',
          value: String(summary.challansGenerated),
          sub: 'Transit & courier manifests',
          icon: Truck,
          target: canReadChallans ? 'delivery_challans' : undefined,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Procurement & Compliance Overview</h2>
          <p className="text-xs text-slate-500">
            Live database metrics across purchases, devices, KYC verifications, receipts, and delivery challans.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDashboard()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 self-start cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Live Metrics</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      {!canReadReports ? (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs text-slate-600">
          Executive KPI metrics require <span className="font-mono font-semibold text-slate-900">reports:read</span>{' '}
          permission. Use the sidebar modules to access permitted operational records.
        </div>
      ) : loading && !summary ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
              <div className="h-3 w-24 rounded bg-slate-100" />
              <div className="h-7 w-16 rounded bg-slate-100" />
              <div className="h-3 w-28 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.id}
                data-testid={`kpi-${card.id}`}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between text-slate-500">
                  <span className="text-[11px] font-semibold uppercase tracking-wide">{card.label}</span>
                  <Icon className="h-4 w-4 text-slate-700 shrink-0" />
                </div>
                <div>
                  <p className="text-xl font-bold text-slate-900 font-mono tabular-nums tracking-tight">
                    {card.value}
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">{card.sub}</p>
                    {card.target && (
                      <button
                        type="button"
                        onClick={() => onNavigateModule(card.target!)}
                        aria-label={`Open ${card.label}`}
                        className="text-slate-400 hover:text-slate-900 shrink-0 cursor-pointer"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {analytics && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Recent Purchase Transactions</h3>
              {canReadPurchases && (
                <button
                  type="button"
                  onClick={() => onNavigateModule('purchases')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  <span>View All Purchases</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {analytics.summary.recentPurchases.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No purchase transactions recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 uppercase text-slate-500">
                      <th className="py-2 pr-3">Transaction</th>
                      <th className="py-2 pr-3">Seller</th>
                      <th className="py-2 pr-3">Devices</th>
                      <th className="py-2 pr-3">Total (INR)</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.summary.recentPurchases.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3">
                          <div className="font-mono font-semibold text-slate-900">{tx.transactionNumber}</div>
                          <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                            {formatDateTime(tx.purchasedAt)}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-slate-900">{tx.sellerName}</div>
                          <div className="font-mono text-[11px] text-slate-500">{tx.sellerCode}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700">{tx.deviceCount}</td>
                        <td className="py-2.5 pr-3 font-mono font-semibold tabular-nums text-slate-900">
                          {formatInr(tx.totalAmount)}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                              tx.status,
                            )}`}
                          >
                            {tx.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Brand Intake Breakdown</h3>
              <button
                type="button"
                onClick={() => onNavigateModule('reports')}
                className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                Full Analytics
              </button>
            </div>
            {analytics.byBrand.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">No devices procured yet.</p>
            ) : (
              <div className="space-y-2.5">
                {analytics.byBrand.slice(0, 6).map((row) => (
                  <div key={row.brandName} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                    <div>
                      <p className="font-semibold text-slate-900">{row.brandName}</p>
                      <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {row.deviceCount} device(s)
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {formatInr(row.totalAmount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Master Mobile Catalog</h3>
              <p className="text-xs text-slate-500">
                Supported device brands and variant specifications in the central database.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-600 tabular-nums">
              {brands.length} brands · {totalModels} models
            </span>
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white">
                <tr className="border-b border-slate-200 uppercase text-slate-500">
                  <th className="py-2 pr-4">Brand</th>
                  <th className="py-2 pr-4">Model</th>
                  <th className="py-2">Storage / RAM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {brands.flatMap((brand) =>
                  brand.models.map((model) => (
                    <tr key={model.id}>
                      <td className="py-2 pr-4 font-semibold text-slate-900">{brand.name}</td>
                      <td className="py-2 pr-4 text-slate-700">{model.name}</td>
                      <td className="py-2 font-mono text-slate-600">
                        {model.storageSpec} {model.ramSpec ? `· ${model.ramSpec}` : ''}
                      </td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2">
            <SearchCheck className="h-4 w-4 text-slate-800" />
            <h3 className="text-sm font-bold text-slate-900">Quick IMEI Luhn & Registry Check</h3>
          </div>
          <p className="text-xs text-slate-500">
            Validates 15-digit Luhn checksum and checks prior MAS Q Trading purchase records.
          </p>
          <form onSubmit={handleImeiCheck} className="space-y-2.5">
            <input
              type="text"
              value={imeiQuery}
              onChange={(e) => setImeiQuery(e.target.value)}
              placeholder="Enter 15-digit IMEI..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums focus:border-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={imeiChecking}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {imeiChecking ? 'Checking...' : 'Validate IMEI'}
            </button>
          </form>

          {imeiResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
              <div className="font-semibold text-slate-900">Disposition: {imeiResult.disposition}</div>
              <p className="font-mono text-[11px] text-slate-600">
                Format: {imeiResult.isFormatValid ? '15 Digits' : 'Invalid'} · Luhn:{' '}
                {imeiResult.isLuhnValid ? 'PASS' : 'FAIL'} · Matches: {imeiResult.matchedRecordsCount}
              </p>
              {imeiResult.error && <p className="text-amber-700">{imeiResult.error}</p>}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
