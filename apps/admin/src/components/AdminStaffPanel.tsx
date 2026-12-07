import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  type PaginationMeta,
  type PermissionItemDto,
  type RoleSummary,
  type StaffUserRow,
  type UserAccountStatus,
} from '@masq/api-contracts';
import { Check, Edit3, Lock, Save, Shield, UserPlus, X } from 'lucide-react';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { formatDateTime, formatInr, statusBadgeClasses } from '../utils/format.ts';
import { DataTableShell, SortableTh } from './ui/DataTableShell.tsx';

interface AdminStaffPanelProps {
  mode?: 'employees' | 'roles';
}

export function AdminStaffPanel({ mode = 'employees' }: AdminStaffPanelProps) {
  const { authFetch, hasPermission, hasRole, user: currentUser } = useEnterpriseAuth();
  const canReadUsers = hasPermission('employees:read');
  const canManageUsers = hasPermission('employees:manage');
  const canReadRoles = hasPermission('roles:read');
  const canManageRoles = hasPermission('roles:manage');

  // Employees table state
  const [users, setUsers] = useState<StaffUserRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [loading, setLoading] = useState(false);

  // Create & Edit employee state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [branchName, setBranchName] = useState('Head Office');
  const [maxLimit, setMaxLimit] = useState('50000');
  const [password, setPassword] = useState('');
  const [selectedRole, setSelectedRole] = useState('PURCHASE_EXECUTIVE');

  const [editingUser, setEditingUser] = useState<StaffUserRow | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [editLimit, setEditLimit] = useState('');

  // Roles & Permissions matrix state
  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [allPermissions, setAllPermissions] = useState<PermissionItemDto[]>([]);
  const [activeRoleId, setActiveRoleId] = useState<string>('');
  const [draftPermissionCodes, setDraftPermissionCodes] = useState<string[]>([]);
  const [savingRole, setSavingRole] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    if (!canReadUsers) return;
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
      if (roleFilter) params.set('roleCode', roleFilter);
      if (search.trim()) params.set('search', search.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      const res = await authFetch<StaffUserRow[]>(`${API_ROUTES.V1.USERS}?${params.toString()}`);
      if (!res.success) {
        setError(res.error.message);
      } else {
        setUsers(res.data);
        setPagination(res.meta.pagination ?? null);
      }
    } finally {
      setLoading(false);
    }
  }, [authFetch, canReadUsers, dateFrom, dateTo, limit, page, roleFilter, search, sortBy, sortOrder, statusFilter]);

  const loadRolesMatrix = useCallback(async () => {
    if (!canReadRoles) return;
    setLoading(true);
    setError(null);
    try {
      const [rolesRes, permsRes] = await Promise.all([
        authFetch<RoleSummary[]>(API_ROUTES.V1.ROLES),
        authFetch<PermissionItemDto[]>(API_ROUTES.V1.PERMISSIONS),
      ]);
      if (!rolesRes.success) {
        setError(rolesRes.error.message);
        return;
      }
      setRoles(rolesRes.data);
      if (permsRes.success) setAllPermissions(permsRes.data);

      const chosen = rolesRes.data.find((r) => r.id === activeRoleId) ?? rolesRes.data[0];
      if (chosen) {
        setActiveRoleId(chosen.id);
        setDraftPermissionCodes(chosen.permissions.map((p) => p.code));
      }
    } finally {
      setLoading(false);
    }
  }, [activeRoleId, authFetch, canReadRoles]);

  useEffect(() => {
    if (mode === 'employees') {
      void loadStaff();
      if (canReadRoles && roles.length === 0) {
        void authFetch<RoleSummary[]>(API_ROUTES.V1.ROLES).then((res) => {
          if (res.success) setRoles(res.data);
        });
      }
    } else {
      void loadRolesMatrix();
    }
  }, [authFetch, canReadRoles, loadRolesMatrix, loadStaff, mode, roles.length]);

  async function handleStatusChange(userId: string, nextStatus: UserAccountStatus) {
    setError(null);
    setFeedback(null);
    const res = await authFetch<{ id: string; status: string }>(`${API_ROUTES.V1.USERS}/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setFeedback(`Staff status updated to ${res.data.status}.`);
    await loadStaff();
  }

  async function handleRoleChange(userId: string, nextRoleCode: string) {
    setError(null);
    setFeedback(null);
    const res = await authFetch<{ userId: string; roles: string[] }>(`${API_ROUTES.V1.USERS}/${userId}/roles`, {
      method: 'PATCH',
      body: JSON.stringify({ roleCodes: [nextRoleCode] }),
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setFeedback(`Assigned role ${nextRoleCode}. Existing sessions invalidated.`);
    await loadStaff();
  }

  async function handleCreateUser(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await authFetch<{ employeeCode: string; email: string }>(API_ROUTES.V1.USERS, {
      method: 'POST',
      body: JSON.stringify({
        fullName,
        email,
        phone,
        branchName,
        maxPurchaseLimit: Number(maxLimit) || 50000,
        password,
        roleCodes: [selectedRole],
      }),
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setFeedback(`Created staff account ${res.data.employeeCode} (${res.data.email}).`);
    setShowCreateForm(false);
    setFullName('');
    setEmail('');
    setPhone('');
    setPassword('');
    await loadStaff();
  }

  function startEditUser(staff: StaffUserRow) {
    setEditingUser(staff);
    setEditFullName(staff.fullName);
    setEditBranch(staff.branchName);
    setEditLimit(staff.maxPurchaseLimit);
  }

  async function handleSaveUserProfile(event: FormEvent) {
    event.preventDefault();
    if (!editingUser) return;
    setError(null);
    setFeedback(null);
    const res = await authFetch<StaffUserRow>(`${API_ROUTES.V1.USERS}/${editingUser.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        fullName: editFullName,
        branchName: editBranch,
        maxPurchaseLimit: Number(editLimit),
      }),
    });
    if (!res.success) {
      setError(res.error.message);
      return;
    }
    setFeedback(`Updated branch and purchase limit for ${res.data.employeeCode}.`);
    setEditingUser(null);
    await loadStaff();
  }

  function selectRoleForEditing(role: RoleSummary) {
    setActiveRoleId(role.id);
    setDraftPermissionCodes(role.permissions.map((p) => p.code));
    setError(null);
    setFeedback(null);
  }

  function togglePermissionCode(code: string) {
    setDraftPermissionCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  async function handleSaveRolePermissions() {
    if (!activeRoleId) return;
    setError(null);
    setFeedback(null);
    setSavingRole(true);
    try {
      const res = await authFetch<RoleSummary>(`${API_ROUTES.V1.ROLES}/${activeRoleId}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ permissionCodes: draftPermissionCodes }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setFeedback(`Updated permissions for ${res.data.code}. Active sessions for assigned users invalidated.`);
      await loadRolesMatrix();
    } finally {
      setSavingRole(false);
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

  const assignableRoleCodes = ['ADMIN', 'PURCHASE_EXECUTIVE', 'ACCOUNTANT', 'READ_ONLY_STAFF', 'SUPERVISOR'];
  if (hasRole('SUPER_ADMIN')) {
    assignableRoleCodes.unshift('SUPER_ADMIN');
  }

  if (mode === 'roles') {
    if (!canReadRoles) {
      return (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Your role does not include <span className="font-mono">roles:read</span> permission.
        </div>
      );
    }

    const activeRole = roles.find((r) => r.id === activeRoleId) ?? null;
    const isSuperAdminRole = activeRole?.code === 'SUPER_ADMIN';
    const permissionsByModule = allPermissions.reduce<Record<string, PermissionItemDto[]>>((acc, perm) => {
      acc[perm.module] = acc[perm.module] ?? [];
      acc[perm.module].push(perm);
      return acc;
    }, {});

    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-slate-800" />
              <div>
                <h2 className="text-base font-bold text-slate-900">Roles & Granular Permission Assignment</h2>
                <p className="text-xs text-slate-500">
                  Every permission is enforced on backend API routes. Updating a role automatically revokes active user tokens to apply changes immediately.
                </p>
              </div>
            </div>
            {canManageRoles && activeRole && !isSuperAdminRole && (
              <button
                type="button"
                disabled={savingRole || draftPermissionCodes.length === 0}
                onClick={() => void handleSaveRolePermissions()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5 text-amber-400" />
                <span>{savingRole ? 'Saving...' : `Save ${activeRole.code} Permissions`}</span>
              </button>
            )}
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {error}
            </div>
          )}
          {feedback && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {feedback}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => selectRoleForEditing(role)}
                className={`rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer ${
                  activeRole?.id === role.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span className="font-mono">{role.code}</span>{' '}
                <span className="opacity-75 font-mono">({role.permissions.length})</span>
              </button>
            ))}
          </div>

          {activeRole && (
            <div className="space-y-4 pt-2 border-t border-slate-100">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {activeRole.name} (<span className="font-mono">{activeRole.code}</span>)
                  </h3>
                  <p className="text-xs text-slate-500">{activeRole.description ?? 'System role'}</p>
                </div>
                {isSuperAdminRole && (
                  <span className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                    <Lock className="h-3.5 w-3.5" />
                    <span>SUPER_ADMIN permissions are locked</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {Object.entries(permissionsByModule).map(([moduleName, perms]) => (
                  <div key={moduleName} className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-700">{moduleName}</p>
                    <div className="space-y-2">
                      {perms.map((perm) => {
                        const checked = draftPermissionCodes.includes(perm.code);
                        const disabled = !canManageRoles || isSuperAdminRole;
                        return (
                          <label
                            key={perm.code}
                            className={`flex items-start gap-2 text-xs ${disabled ? 'opacity-80' : 'cursor-pointer'}`}
                          >
                            <input
                              type="checkbox"
                              disabled={disabled}
                              checked={checked}
                              onChange={() => togglePermissionCode(perm.code)}
                              className="mt-0.5 h-3.5 w-3.5"
                            />
                            <div>
                              <span className="font-mono font-semibold text-slate-900">{perm.code}</span>
                              {perm.description && (
                                <span className="block text-[11px] text-slate-500">{perm.description}</span>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!canReadUsers) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Your assigned role does not include <span className="font-mono text-slate-900">employees:read</span> permission.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {showCreateForm && canManageUsers && (
        <form
          onSubmit={handleCreateUser}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Create Employee Account</h3>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full Name"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Work Email"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Mobile (+91...)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums"
            />
            <input
              type="text"
              required
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              placeholder="Branch Name"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
            <input
              type="number"
              required
              min={0}
              value={maxLimit}
              onChange={(e) => setMaxLimit(e.target.value)}
              placeholder="Max Purchase Limit (INR)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums"
            />
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            >
              {assignableRoleCodes.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Initial Password (8+ chars)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Create Active Account
            </button>
          </div>
        </form>
      )}

      {editingUser && canManageUsers && (
        <form onSubmit={handleSaveUserProfile} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Edit Staff Profile · {editingUser.employeeCode}
            </h3>
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              value={editFullName}
              onChange={(e) => setEditFullName(e.target.value)}
              placeholder="Full Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={editBranch}
              onChange={(e) => setEditBranch(e.target.value)}
              placeholder="Branch Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="number"
              required
              min={0}
              value={editLimit}
              onChange={(e) => setEditLimit(e.target.value)}
              placeholder="Max Purchase Limit (INR)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Save Profile Update
            </button>
          </div>
        </form>
      )}

      <DataTableShell
        title="Employee Management & Access Control"
        subtitle="Create staff accounts, edit branch purchase limits, assign RBAC roles, and activate or suspend sessions."
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search name, employee code, email, phone, or branch..."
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
              aria-label="Filter by account status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Statuses</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="DEACTIVATED">Deactivated</option>
            </select>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
            >
              <option value="">All Roles</option>
              {assignableRoleCodes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </>
        }
        hasActiveFilters={Boolean(search || statusFilter || roleFilter || dateFrom || dateTo)}
        onResetFilters={() => {
          setSearch('');
          setStatusFilter('');
          setRoleFilter('');
          setDateFrom('');
          setDateTo('');
          setPage(1);
        }}
        onRefresh={() => void loadStaff()}
        headerActions={
          canManageUsers && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <UserPlus className="h-3.5 w-3.5 text-amber-400" />
              <span>{showCreateForm ? 'Close Form' : 'Add Employee'}</span>
            </button>
          )
        }
        loading={loading}
        error={error}
        notice={feedback}
        isEmpty={users.length === 0}
        emptyTitle="No staff records match filters"
        emptyDescription="Create active staff accounts or adjust search filters to inspect employee profiles."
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
              <SortableTh label="Employee" field="fullName" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <th className="py-2.5 pr-4 font-semibold">Contact & Last Login</th>
              <th className="py-2.5 pr-4 font-semibold">Role</th>
              <SortableTh
                label="Purchase Limit"
                field="maxPurchaseLimit"
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSort={handleSort}
              />
              <SortableTh label="Status" field="status" sortBy={sortBy} sortOrder={sortOrder} onSort={handleSort} />
              <th className="py-2.5 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((staff) => {
              const primaryRole = staff.roles[0]?.code ?? 'PURCHASE_EXECUTIVE';
              const isSelf = staff.id === currentUser?.id;
              return (
                <tr key={staff.id} className="hover:bg-slate-50/70">
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{staff.fullName}</div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {staff.employeeCode} · {staff.branchName}
                    </div>
                  </td>
                  <td className="py-3 pr-4 text-slate-700">
                    <div>{staff.email}</div>
                    <div className="font-mono text-[11px] tabular-nums text-slate-500">
                      {staff.phone} · Login: {formatDateTime(staff.lastLoginAt)}
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    {canManageRoles && !isSelf ? (
                      <select
                        aria-label={`Assign role for ${staff.fullName}`}
                        value={primaryRole}
                        onChange={(e) => void handleRoleChange(staff.id, e.target.value)}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono text-slate-800"
                      >
                        {assignableRoleCodes.map((code) => (
                          <option key={code} value={code}>
                            {code}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-mono text-slate-800">{primaryRole}</span>
                    )}
                  </td>
                  <td className="py-3 pr-4 font-mono tabular-nums text-slate-800">
                    {formatInr(staff.maxPurchaseLimit)}
                  </td>
                  <td className="py-3 pr-4">
                    <span
                      className={`inline-block rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClasses(
                        staff.status,
                      )}`}
                    >
                      {staff.status}
                    </span>
                  </td>
                  <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                    {canManageUsers && (
                      <button
                        type="button"
                        onClick={() => startEditUser(staff)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                    )}
                    {canManageUsers && !isSelf && staff.status !== 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(staff.id, 'ACTIVE')}
                        className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        <span>Activate</span>
                      </button>
                    )}
                    {canManageUsers && !isSelf && staff.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusChange(staff.id, 'SUSPENDED')}
                        className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                        <span>Suspend</span>
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTableShell>
    </div>
  );
}
