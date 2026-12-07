import { useCallback, useEffect, useState, type ComponentType } from 'react';
import { API_ROUTES } from '@masq/api-contracts';
import {
  BarChart3,
  Bell,
  FileCheck2,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  Menu,
  QrCode,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Stamp,
  Truck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useEnterpriseAuth } from '../../../src/contexts/EnterpriseAuthContext.tsx';
import { AdminDeliveryChallansPanel } from './components/AdminDeliveryChallansPanel.tsx';
import { AdminDevicesPanel } from './components/AdminDevicesPanel.tsx';
import { AdminGovernancePanel } from './components/AdminGovernancePanel.tsx';
import { AdminImeiRecordsPanel } from './components/AdminImeiRecordsPanel.tsx';
import { AdminLetterheadSignaturePanel } from './components/AdminLetterheadSignaturePanel.tsx';
import { AdminNotificationsPanel } from './components/AdminNotificationsPanel.tsx';
import { AdminOverviewPanel } from './components/AdminOverviewPanel.tsx';
import { AdminPurchasesPanel } from './components/AdminPurchasesPanel.tsx';
import { AdminReportsPanel } from './components/AdminReportsPanel.tsx';
import { AdminSellersPanel } from './components/AdminSellersPanel.tsx';
import { AdminStaffPanel } from './components/AdminStaffPanel.tsx';
import { AdminTermsReceiptsPanel } from './components/AdminTermsReceiptsPanel.tsx';

export type AdminModuleId =
  | 'dashboard'
  | 'sellers_parties'
  | 'seller_verification'
  | 'purchases'
  | 'devices'
  | 'imei_records'
  | 'purchase_receipts'
  | 'delivery_challans'
  | 'reports'
  | 'employees'
  | 'roles_permissions'
  | 'terms_conditions'
  | 'letterhead_signature'
  | 'notifications'
  | 'audit_logs'
  | 'settings';

interface SidebarModuleItem {
  id: AdminModuleId;
  label: string;
  group: 'Overview' | 'Procurement' | 'Documents & Compliance' | 'Administration';
  icon: ComponentType<{ className?: string }>;
  visible: boolean;
}

export function AdminApp() {
  const { user, authFetch, hasPermission } = useEnterpriseAuth();
  const [activeModule, setActiveModule] = useState<AdminModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const canReadNotifications = hasPermission('notifications:read');

  const refreshUnreadCount = useCallback(async () => {
    if (!canReadNotifications) {
      setUnreadNotifications(0);
      return;
    }
    try {
      const res = await authFetch<{ unreadCount: number }>(`${API_ROUTES.V1.NOTIFICATIONS}/unread-count`);
      if (res.success) {
        setUnreadNotifications(res.data.unreadCount);
      }
    } catch {
      // ignore transient network check
    }
  }, [authFetch, canReadNotifications]);

  useEffect(() => {
    void refreshUnreadCount();
  }, [refreshUnreadCount]);

  const canReadDevices =
    hasPermission('purchases:read_all') ||
    hasPermission('purchases:read_own');

  const modules: SidebarModuleItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      group: 'Overview',
      icon: LayoutDashboard,
      visible: true,
    },
    {
      id: 'reports',
      label: 'Reports',
      group: 'Overview',
      icon: BarChart3,
      visible: hasPermission('reports:read'),
    },
    {
      id: 'sellers_parties',
      label: 'Sellers / Parties',
      group: 'Procurement',
      icon: Users,
      visible: hasPermission('sellers:read'),
    },
    {
      id: 'seller_verification',
      label: 'Seller Verification',
      group: 'Procurement',
      icon: ShieldCheck,
      visible: hasPermission('sellers:read'),
    },
    {
      id: 'purchases',
      label: 'Purchases',
      group: 'Procurement',
      icon: ShoppingBag,
      visible: hasPermission('purchases:read_all') || hasPermission('purchases:read_own'),
    },
    {
      id: 'devices',
      label: 'Devices',
      group: 'Procurement',
      icon: Smartphone,
      visible: canReadDevices,
    },
    {
      id: 'imei_records',
      label: 'IMEI Records',
      group: 'Procurement',
      icon: QrCode,
      visible: canReadDevices,
    },
    {
      id: 'purchase_receipts',
      label: 'Purchase Receipts',
      group: 'Documents & Compliance',
      icon: FileCheck2,
      visible: hasPermission('purchases:read_all') || hasPermission('documents:read'),
    },
    {
      id: 'delivery_challans',
      label: 'Delivery Challans',
      group: 'Documents & Compliance',
      icon: Truck,
      visible: hasPermission('challans:read') || hasPermission('challans:manage'),
    },
    {
      id: 'terms_conditions',
      label: 'Terms and Conditions',
      group: 'Documents & Compliance',
      icon: ScrollText,
      visible: hasPermission('settings:read'),
    },
    {
      id: 'letterhead_signature',
      label: 'Letterhead and Signature',
      group: 'Documents & Compliance',
      icon: Stamp,
      visible: hasPermission('settings:manage'),
    },
    {
      id: 'employees',
      label: 'Employee Management',
      group: 'Administration',
      icon: UserCog,
      visible: hasPermission('employees:read'),
    },
    {
      id: 'roles_permissions',
      label: 'Roles and Permissions',
      group: 'Administration',
      icon: Shield,
      visible: hasPermission('roles:read'),
    },
    {
      id: 'notifications',
      label: 'Notifications',
      group: 'Administration',
      icon: Bell,
      visible: canReadNotifications,
    },
    {
      id: 'audit_logs',
      label: 'Audit Logs',
      group: 'Administration',
      icon: History,
      visible: hasPermission('audit:read'),
    },
    {
      id: 'settings',
      label: 'Settings',
      group: 'Administration',
      icon: Settings,
      visible: hasPermission('settings:read'),
    },
  ];

  const visibleModules = modules.filter((m) => m.visible);
  const currentModule = visibleModules.find((m) => m.id === activeModule) ?? visibleModules[0];
  const groups: Array<SidebarModuleItem['group']> = [
    'Overview',
    'Procurement',
    'Documents & Compliance',
    'Administration',
  ];

  function selectModule(id: string) {
    const match = visibleModules.find((m) => m.id === id);
    if (match) {
      setActiveModule(match.id);
      setMobileMenuOpen(false);
    }
  }

  function renderSidebarNav() {
    return (
      <nav aria-label="Admin Sidebar Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {groups.map((group) => {
          const groupItems = visibleModules.filter((m) => m.group === group);
          if (groupItems.length === 0) return null;
          return (
            <div key={group} className="space-y-1">
              <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{group}</p>
              {groupItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentModule.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => selectModule(item.id)}
                    className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0 truncate">
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadNotifications > 0 && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-bold tabular-nums ${
                          isActive ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {unreadNotifications}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50 text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-slate-200 bg-white">
        <div className="px-4 py-4 border-b border-slate-100">
          <p className="text-[11px] font-bold uppercase tracking-widest text-amber-600">Enterprise Console</p>
          <p className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
            {user?.branchName ?? 'Head Office'} · {user?.roles.join(', ')}
          </p>
        </div>
        {renderSidebarNav()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-72 max-w-full bg-white border-r border-slate-200 flex flex-col">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-amber-600">MAS Q TRADING</p>
                <p className="text-xs font-semibold text-slate-900">Admin Navigation</p>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg border border-slate-300 p-1.5 text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarNav()}
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-slate-200 bg-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {currentModule.group}
              </p>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 truncate">
                {currentModule.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canReadNotifications && (
              <button
                type="button"
                onClick={() => selectModule('notifications')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5 text-slate-600" />
                <span className="hidden sm:inline">Alerts</span>
                {unreadNotifications > 0 && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-900 tabular-nums">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            )}
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">OpenAPI Docs</span>
              <span className="sm:hidden">API</span>
            </a>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">
            {currentModule.id === 'dashboard' && <AdminOverviewPanel onNavigateModule={selectModule} />}
            {currentModule.id === 'sellers_parties' && <AdminSellersPanel mode="sellers_parties" />}
            {currentModule.id === 'seller_verification' && <AdminSellersPanel mode="verification_queue" />}
            {currentModule.id === 'purchases' && <AdminPurchasesPanel />}
            {currentModule.id === 'devices' && <AdminDevicesPanel />}
            {currentModule.id === 'imei_records' && <AdminImeiRecordsPanel />}
            {currentModule.id === 'purchase_receipts' && <AdminTermsReceiptsPanel mode="receipts" />}
            {currentModule.id === 'delivery_challans' && <AdminDeliveryChallansPanel mode="history" />}
            {currentModule.id === 'reports' && <AdminReportsPanel />}
            {currentModule.id === 'employees' && <AdminStaffPanel mode="employees" />}
            {currentModule.id === 'roles_permissions' && <AdminStaffPanel mode="roles" />}
            {currentModule.id === 'terms_conditions' && <AdminTermsReceiptsPanel mode="terms" />}
            {currentModule.id === 'letterhead_signature' && <AdminLetterheadSignaturePanel />}
            {currentModule.id === 'notifications' && (
              <AdminNotificationsPanel onUnreadCountChanged={() => void refreshUnreadCount()} />
            )}
            {currentModule.id === 'audit_logs' && <AdminGovernancePanel mode="audit" />}
            {currentModule.id === 'settings' && <AdminGovernancePanel mode="settings" />}
          </div>
        </main>
      </div>
    </div>
  );
}
