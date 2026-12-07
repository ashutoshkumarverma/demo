import type { ReactNode } from 'react';
import type { PaginationMeta } from '@masq/api-contracts';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';

interface SortableThProps {
  label: string;
  field: string;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  onSort: (field: string) => void;
  align?: 'left' | 'right';
}

export function SortableTh({
  label,
  field,
  sortBy,
  sortOrder,
  onSort,
  align = 'left',
}: SortableThProps) {
  const isActive = sortBy === field;
  return (
    <th
      aria-sort={isActive ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`py-2.5 pr-4 font-semibold whitespace-nowrap ${align === 'right' ? 'text-right pr-0' : ''}`}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className={`inline-flex items-center gap-1 text-xs uppercase tracking-wide transition cursor-pointer ${
          isActive ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          sortOrder === 'asc' ? (
            <ArrowUp className="h-3 w-3 text-slate-900" />
          ) : (
            <ArrowDown className="h-3 w-3 text-slate-900" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 text-slate-400" />
        )}
      </button>
    </th>
  );
}

interface DataTableShellProps {
  title: string;
  subtitle?: string;
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  dateFrom?: string;
  dateTo?: string;
  onDateFromChange?: (value: string) => void;
  onDateToChange?: (value: string) => void;
  filters?: ReactNode;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  onRefresh?: () => void;
  onExportCsv?: () => void;
  exporting?: boolean;
  canExport?: boolean;
  headerActions?: ReactNode;
  loading?: boolean;
  error?: string | null;
  notice?: string | null;
  isEmpty: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  pagination?: PaginationMeta | null;
  page?: number;
  limit?: number;
  onPageChange?: (page: number) => void;
  onLimitChange?: (limit: number) => void;
  columnCount?: number;
  children: ReactNode;
}

export function DataTableShell({
  title,
  subtitle,
  search,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  filters,
  hasActiveFilters = false,
  onResetFilters,
  onRefresh,
  onExportCsv,
  exporting = false,
  canExport = false,
  headerActions,
  loading = false,
  error,
  notice,
  isEmpty,
  emptyTitle = 'No matching records found',
  emptyDescription = 'Try adjusting your search query, status filter, or date range.',
  emptyAction,
  pagination,
  page = 1,
  limit = 20,
  onPageChange,
  onLimitChange,
  columnCount = 6,
  children,
}: DataTableShellProps) {
  const showDateRange = Boolean(onDateFromChange && onDateToChange);
  const startItem = pagination && pagination.totalItems > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const endItem = pagination
    ? Math.min(pagination.page * pagination.limit, pagination.totalItems)
    : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="p-5 sm:p-6 border-b border-slate-100 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
            {canExport && onExportCsv && (
              <button
                type="button"
                onClick={onExportCsv}
                disabled={exporting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-slate-600" />
                <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
              </button>
            )}
            {headerActions}
          </div>
        </div>

        {(onSearchChange || filters || showDateRange) && (
          <div className="flex flex-col gap-2.5 lg:flex-row lg:flex-wrap lg:items-center">
            {onSearchChange && (
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search ?? ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => onSearchChange('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {filters}

            {showDateRange && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Date from"
                  value={dateFrom ?? ''}
                  onChange={(e) => onDateFromChange?.(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-700 focus:border-slate-900 focus:outline-none"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  aria-label="Date to"
                  value={dateTo ?? ''}
                  onChange={(e) => onDateToChange?.(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-mono text-slate-700 focus:border-slate-900 focus:outline-none"
                />
              </div>
            )}

            {hasActiveFilters && onResetFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 flex items-start gap-2"
          >
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            {notice}
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        {loading && isEmpty ? (
          <table className="w-full text-left text-xs">
            <tbody>
              {Array.from({ length: 5 }).map((_, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  {Array.from({ length: columnCount }).map((__, colIdx) => (
                    <td key={colIdx} className="px-5 py-3.5">
                      <div className="h-3.5 w-full rounded bg-slate-100" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : isEmpty ? (
          <div className="px-6 py-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">{emptyTitle}</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">{emptyDescription}</p>
            {(hasActiveFilters || emptyAction) && (
              <div className="pt-2 flex items-center justify-center gap-2">
                {hasActiveFilters && onResetFilters && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
                {emptyAction}
              </div>
            )}
          </div>
        ) : (
          <div className="px-5 sm:px-6">{children}</div>
        )}
      </div>

      {pagination && onPageChange && (
        <div className="border-t border-slate-100 px-5 sm:px-6 py-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-600">
          <div className="flex items-center gap-3">
            <span className="font-mono tabular-nums">
              Showing {startItem}–{endItem} of {pagination.totalItems}
            </span>
            {onLimitChange && (
              <label className="inline-flex items-center gap-1.5">
                <span className="text-slate-500">Rows</span>
                <select
                  aria-label="Rows per page"
                  value={limit}
                  onChange={(e) => onLimitChange(Number(e.target.value))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-slate-800"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={40}>40</option>
                  <option value={100}>100</option>
                </select>
              </label>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!pagination.hasPrevPage || page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </button>
            <span className="px-2 font-mono tabular-nums text-slate-800">
              Page {pagination.page} of {Math.max(1, pagination.totalPages)}
            </span>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
