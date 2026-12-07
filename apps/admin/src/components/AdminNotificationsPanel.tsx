import { useCallback, useEffect, useState } from 'react';
import { API_ROUTES, type NotificationRowDto, type PaginationMeta } from '@masq/api-contracts';
import { Check, CheckCheck } from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { formatDateTime } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

interface AdminNotificationsPanelProps {
  onUnreadCountChanged?: () => void;
}

export function AdminNotificationsPanel({ onUnreadCountChanged }: AdminNotificationsPanelProps) {
  const { authFetch, hasPermission } = useEnterpriseAuth();
  const canRead = hasPermission('notifications:read');

  const [items, setItems] = useState<NotificationRowDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [search, setSearch] = useState('');
  const [readFilter, setReadFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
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
      if (readFilter) params.set('isRead', readFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch<NotificationRowDto[]>(
        `${API_ROUTES.V1.NOTIFICATIONS}?${params.toString()}`,
      );
      if (!res.success) {
        setError(res.error.message);
      } else {
        setItems(res.data);
        setPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, canRead, dateFrom, dateTo, limit, page, readFilter, search, sortBy, sortOrder]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function handleMarkRead(id: string) {
    setError(null);
    setBusy(true);
    try {
      const res = await authFetch<{ id: string; isRead: boolean }>(
        `${API_ROUTES.V1.NOTIFICATIONS}/${id}/read`,
        { method: 'PATCH' },
      );
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      await loadNotifications();
      onUnreadCountChanged?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkAllRead() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<{ markedCount: number }>(API_ROUTES.V1.NOTIFICATIONS_READ_ALL, {
        method: 'PATCH',
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setNotice(`Marked ${res.data.markedCount} notification(s) as read.`);
      await loadNotifications();
      onUnreadCountChanged?.();
    } finally {
      setBusy(false);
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

  function resetFilters() {
    setSearch('');
    setReadFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  if (!canRead) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your role does not include <span className="font-mono">notifications:read</span> access.
      </div>
    );
  }

  return (
    <DataTableShell
      title="Operational Notifications Inbox"
      subtitle="Workflow alerts, KYC status notifications, and compliance notices addressed to your account."
      search={search}
      onSearchChange={(val) => {
        setSearch(val);
        setPage(1);
      }}
      searchPlaceholder="Search title, category, or message..."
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
          aria-label="Filter by read status"
          value={readFilter}
          onChange={(e) => {
            setReadFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
        >
          <option value="">All Notifications</option>
          <option value="false">Unread Only</option>
          <option value="true">Read Only</option>
        </select>
      }
      hasActiveFilters={Boolean(search || readFilter || dateFrom || dateTo)}
      onResetFilters={resetFilters}
      onRefresh={() => void loadNotifications()}
      headerActions={
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleMarkAllRead()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          <span>Mark All Read</span>
        </button>
      }
      loading={loading}
      error={error}
      notice={notice}
      isEmpty={items.length === 0}
      emptyTitle="No notifications in inbox"
      emptyDescription="You have no notifications matching the selected filters."
      pagination={pagination}
      page={page}
      limit={limit}
      onPageChange={setPage}
      onLimitChange={(nextLimit) => {
        setLimit(nextLimit);
        setPage(1);
      }}
      columnCount={5}
    >
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 uppercase text-slate-500">
            <SortableTh label="Status" field="isRead" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
            <SortableTh label="Category" field="category" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
            <th className="py-2.5 pr-4 font-semibold">Message</th>
            <SortableTh label="Received" field="createdAt" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
            <th className="py-2.5 text-right font-semibold">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((n) => (
            <tr key={n.id} className={n.isRead ? 'hover:bg-slate-50/70' : 'bg-amber-50/30 hover:bg-amber-50/50'}>
              <td className="py-3 pr-4">
                <span
                  className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${
                    n.isRead
                      ? 'border-slate-200 bg-slate-50 text-slate-600'
                      : 'border-amber-200 bg-amber-50 text-amber-800'
                  }`}
                >
                  {n.isRead ? 'READ' : 'UNREAD'}
                </span>
              </td>
              <td className="py-3 pr-4 font-mono text-slate-800">{n.category}</td>
              <td className="py-3 pr-4 max-w-md">
                <div className="font-semibold text-slate-900">{n.title}</div>
                <div className="text-slate-600 mt-0.5">{n.message}</div>
              </td>
              <td className="py-3 pr-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                {formatDateTime(n.createdAt)}
              </td>
              <td className="py-3 text-right">
                {!n.isRead && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleMarkRead(n.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Mark Read</span>
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </DataTableShell>
  );
}
