// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUserProfile, ReportsAnalyticsDto } from '@masq/api-contracts';
import { AdminApp } from '../apps/admin/src/AdminApp.tsx';

interface MockAuthState {
  user: AuthUserProfile | null;
  accessToken: string | null;
  authFetch: ReturnType<typeof vi.fn>;
  authFetchBlob: ReturnType<typeof vi.fn>;
  hasPermission: (perm: string) => boolean;
  hasRole: (role: string) => boolean;
}

const superAdminUser: AuthUserProfile = {
  id: 'user-super-1',
  employeeCode: 'MQT-EMP-001',
  fullName: 'Tariq Masood',
  email: 'admin@masqtrading.in',
  phone: '+919800000001',
  branchName: 'Noida HQ',
  maxPurchaseLimit: '1000000.00',
  roles: ['SUPER_ADMIN'],
  permissions: [
    'reports:read',
    'sellers:read',
    'sellers:write',
    'sellers:sensitive_read',
    'kyc:verify',
    'kyc:capture',
    'purchases:read_all',
    'purchases:approve',
    'catalog:read',
    'documents:read',
    'challans:read',
    'challans:manage',
    'employees:read',
    'employees:manage',
    'roles:read',
    'roles:manage',
    'audit:read',
    'settings:read',
    'settings:manage',
    'notifications:read',
  ],
};

const readOnlyUser: AuthUserProfile = {
  id: 'user-ro-1',
  employeeCode: 'MQT-EMP-009',
  fullName: 'Audit Viewer',
  email: 'viewer@masqtrading.in',
  phone: '+919800000009',
  branchName: 'Noida HQ',
  maxPurchaseLimit: '0.00',
  roles: ['READ_ONLY_STAFF'],
  permissions: [
    'reports:read',
    'sellers:read',
    'purchases:read_all',
    'catalog:read',
    'documents:read',
    'challans:read',
    'audit:read',
    'notifications:read',
  ],
};

let currentAuthState: MockAuthState;

vi.mock('../src/contexts/EnterpriseAuthContext.tsx', () => ({
  useEnterpriseAuth: () => currentAuthState,
}));

const sampleAnalytics: ReportsAnalyticsDto = {
  summary: {
    totalPurchases: 42,
    todaysPurchases: 5,
    todaysPurchaseValue: '185000.00',
    monthlyPurchases: 19,
    monthlyPurchaseValue: '640000.00',
    totalDevices: 87,
    totalPurchaseValue: '1250000.00',
    completedSpendTotal: '1120000.00',
    registeredSellers: 18,
    pendingVerification: 4,
    pendingVerificationPurchases: 1,
    pendingKycVerifications: 3,
    pendingApprovalPurchases: 2,
    completedPurchases: 36,
    receiptsGenerated: 35,
    challansGenerated: 14,
    verifiedKycCount: 15,
    unreadNotifications: 3,
    recentPurchases: [
      {
        id: 'pur-1',
        transactionNumber: 'MQT-PUR-2026-0042',
        sellerName: 'Kerala Mobile Hub',
        sellerCode: 'MQT-SEL-101',
        deviceCount: 2,
        totalAmount: '77500.00',
        status: 'COMPLETED',
        purchasedAt: '2026-12-07T08:15:00.000Z',
      },
    ],
  },
  byStatus: [{ status: 'COMPLETED', count: 36, totalAmount: '1120000.00' }],
  byPaymentMethod: [{ paymentMethod: 'BANK_TRANSFER', count: 28, totalAmount: '940000.00' }],
  byBrand: [{ brandName: 'Samsung', deviceCount: 44, totalAmount: '620000.00' }],
  dailyTrend: [{ date: '2026-12-07', count: 5, totalAmount: '185000.00' }],
};

function makeAuthFetchMock(overrides?: { failDevices?: boolean; emptyPurchases?: boolean }) {
  return vi.fn(async (url: string, options?: RequestInit) => {
    const meta = {
      requestId: 'req-1',
      timestamp: '2026-12-07T08:00:00.000Z',
      pagination: {
        page: 1,
        limit: 20,
        totalItems: 2,
        totalPages: 2,
        hasNextPage: true,
        hasPrevPage: false,
      },
    };

    if (url.startsWith('/api/v1/notifications/unread-count')) {
      return { success: true, data: { unreadCount: 3 }, meta };
    }
    if (url.startsWith('/api/v1/reports/analytics')) {
      return { success: true, data: sampleAnalytics, meta };
    }
    if (url.startsWith('/api/v1/devices/imeis')) {
      return {
        success: true,
        data: [
          {
            id: 'imei-1',
            imeiNumber: '356938035643809',
            slotIndex: 1,
            isValidLuhn: true,
            isPrimary: true,
            recordStatus: 'ACTIVE',
            duplicateDisposition: 'UNIQUE',
            overrideReason: null,
            overrideApprovedBy: null,
            deviceId: 'dev-1',
            deviceCode: 'MQT-DEV-0001',
            brandName: 'Samsung',
            modelName: 'Galaxy S24',
            storageSpec: '256GB',
            serialNumber: 'SN-101',
            conditionGrade: 'GRADE_A_MINT',
            purchase: {
              id: 'pur-1',
              transactionNumber: 'MQT-PUR-2026-0042',
              status: 'COMPLETED',
              purchasedAt: '2026-12-07T08:15:00.000Z',
              sellerName: 'Kerala Mobile Hub',
              sellerCode: 'MQT-SEL-101',
            },
            createdAt: '2026-12-07T08:15:00.000Z',
          },
        ],
        meta,
      };
    }
    if (url.startsWith('/api/v1/reports/filters')) {
      return {
        success: true,
        data: {
          sellers: [{ id: 'sel-1', sellerCode: 'MQT-SEL-101', fullName: 'Kerala Mobile Hub' }],
          parties: [{ id: 'pty-1', partyCode: 'MQT-PTY-01', legalName: 'Kerala Mobile Hub LLP' }],
          brands: [
            {
              id: 'brand-samsung',
              name: 'Samsung',
              models: [{ id: 'model-s24', name: 'Galaxy S24', storageSpec: '256GB' }],
            },
          ],
          employees: [{ id: 'emp-1', employeeCode: 'MQT-EMP-02', fullName: 'Arjun Nair', branchName: 'Noida HQ' }],
          statuses: ['DRAFT', 'PENDING_VERIFICATION', 'PENDING_APPROVAL', 'COMPLETED', 'REJECTED', 'CANCELLED', 'VOIDED'],
        },
        meta,
      };
    }
    if (url.startsWith('/api/v1/reports/daily')) {
      return {
        success: true,
        data: {
          rows: [
            {
              date: '2026-12-07',
              transactionCount: 5,
              deviceCount: 9,
              totalPurchaseValue: '245000.00',
              pendingTransactions: 1,
              completedTransactions: 4,
              excludedTransactions: 0,
              employeeSummary: [
                {
                  employeeId: 'emp-1',
                  employeeCode: 'MQT-EMP-02',
                  employeeName: 'Arjun Nair',
                  transactionCount: 5,
                  deviceCount: 9,
                  totalPurchaseValue: '245000.00',
                  pendingTransactions: 1,
                  completedTransactions: 4,
                },
              ],
            },
          ],
          totals: {
            daysCount: 1,
            transactionCount: 5,
            deviceCount: 9,
            totalPurchaseValue: '245000.00',
            pendingTransactions: 1,
            completedTransactions: 4,
            excludedTransactions: 0,
          },
        },
        meta,
      };
    }
    if (url.startsWith('/api/v1/reports/parties')) {
      return {
        success: true,
        data: [
          {
            partyKey: 'party:pty-1',
            partyId: 'pty-1',
            partyCode: 'MQT-PTY-01',
            sellerId: 'sel-1',
            sellerCode: 'MQT-SEL-101',
            partyName: 'Kerala Mobile Hub LLP',
            partyType: 'DEALER',
            contactPhone: '+919800001122',
            contactEmail: 'ops@keralamobiles.in',
            contactMasked: false,
            transactionCount: 4,
            deviceCount: 7,
            totalPurchaseValue: '195000.00',
            completedTransactions: 4,
            pendingTransactions: 0,
            firstPurchaseDate: '2026-11-15T09:00:00.000Z',
            latestPurchaseDate: '2026-12-07T10:30:00.000Z',
          },
        ],
        meta,
      };
    }
    if (url.startsWith('/api/v1/reports/brands')) {
      return {
        success: true,
        data: [
          {
            brandId: 'brand-samsung',
            brandName: 'Samsung',
            modelId: 'model-s24',
            modelName: 'Galaxy S24',
            storageSpec: '256GB',
            deviceCount: 6,
            transactionCount: 4,
            totalPurchaseValue: '240000.00',
            averagePurchasePrice: '40000.00',
          },
        ],
        meta,
      };
    }
    if (url.startsWith('/api/v1/reports/employees')) {
      return {
        success: true,
        data: [
          {
            employeeId: 'emp-1',
            employeeCode: 'MQT-EMP-02',
            employeeName: 'Arjun Nair',
            branchName: 'Noida HQ',
            purchaseCount: 5,
            deviceCount: 9,
            totalPurchaseValue: '245000.00',
            pendingTransactions: 1,
            completedTransactions: 4,
            excludedTransactions: 0,
          },
        ],
        meta,
      };
    }
    if (url.startsWith('/api/v1/reports/imeis')) {
      return {
        success: true,
        data: [
          {
            id: 'dev-1',
            imei1: '356938035643809',
            imei2: '352099001761481',
            serialNumber: 'SN-101',
            brandName: 'Samsung',
            modelName: 'Galaxy S24',
            storageSpec: '256GB',
            color: 'Black',
            conditionGrade: 'GRADE_A_MINT',
            deviceCode: 'MQT-DEV-0001',
            agreedUnitPrice: '40000.00',
            purchaseId: 'pur-1',
            transactionNumber: 'MQT-PUR-2026-0042',
            purchaseStatus: 'COMPLETED',
            purchasedAt: '2026-12-07T08:15:00.000Z',
            sellerName: 'Kerala Mobile Hub',
            sellerCode: 'MQT-SEL-101',
            employeeName: 'Arjun Nair',
            recordStatus: 'ACTIVE_INVENTORY',
            duplicateDisposition: 'CLEAR',
            isValidLuhn: true,
          },
        ],
        meta: {
          ...meta,
          pagination: { page: 1, limit: 20, totalItems: 1, totalPages: 1, hasNextPage: false, hasPrevPage: false },
        },
      };
    }
    if (url === '/api/v1/devices/dev-1') {
      return {
        success: true,
        data: {
          id: 'dev-1',
          deviceCode: 'MQT-DEV-0001',
          brandId: 'brand-samsung',
          brandName: 'Samsung',
          modelId: 'model-s24',
          modelName: 'Galaxy S24',
          storageSpec: '256GB',
          ramSpec: '8GB',
          color: 'Titanium Gray',
          serialNumber: 'SN-101',
          conditionGrade: 'GRADE_A_MINT',
          functionalChecks: { screen: true, battery: true },
          accessoriesIncluded: { originalBox: true },
          notes: 'Clean device',
          imeis: [
            {
              id: 'imei-1',
              slotIndex: 1,
              imeiNumber: '356938035643809',
              isValidLuhn: true,
              recordStatus: 'ACTIVE',
              duplicateDisposition: 'UNIQUE',
            },
          ],
          primaryImageUrl: null,
          imageCount: 0,
          images: [],
          purchase: {
            id: 'pur-1',
            transactionNumber: 'MQT-PUR-2026-0042',
            status: 'COMPLETED',
            purchasedAt: '2026-12-07T08:15:00.000Z',
            agreedUnitPrice: '41500.00',
            sellerName: 'Kerala Mobile Hub',
            sellerCode: 'MQT-SEL-101',
          },
          challanCount: 1,
          challans: [
            {
              id: 'ch-1',
              challanNumber: 'KRL-INW-2026-0001',
              status: 'DISPATCHED',
              challanDate: '2026-12-07T09:00:00.000Z',
              receivingPartyName: 'MAS Q TRADING',
              trackingReference: 'BD-9988',
            },
          ],
          createdAt: '2026-12-07T08:15:00.000Z',
        },
        meta,
      };
    }
    if (url.startsWith('/api/v1/devices')) {
      if (overrides?.failDevices) {
        return {
          success: false,
          error: { code: 'DB_TIMEOUT', message: 'Device ledger query timed out.' },
          meta,
        };
      }
      return {
        success: true,
        data: [
          {
            id: 'dev-1',
            deviceCode: 'MQT-DEV-0001',
            brandId: 'brand-samsung',
            brandName: 'Samsung',
            modelId: 'model-s24',
            modelName: 'Galaxy S24',
            storageSpec: '256GB',
            ramSpec: '8GB',
            color: 'Titanium Gray',
            serialNumber: 'SN-101',
            conditionGrade: 'GRADE_A_MINT',
            imeis: [
              {
                id: 'imei-1',
                slotIndex: 1,
                imeiNumber: '356938035643809',
                isValidLuhn: true,
                recordStatus: 'ACTIVE',
                duplicateDisposition: 'UNIQUE',
              },
            ],
            primaryImageUrl: null,
            imageCount: 0,
            purchase: {
              id: 'pur-1',
              transactionNumber: 'MQT-PUR-2026-0042',
              status: 'COMPLETED',
              purchasedAt: '2026-12-07T08:15:00.000Z',
              agreedUnitPrice: '41500.00',
              sellerName: 'Kerala Mobile Hub',
              sellerCode: 'MQT-SEL-101',
            },
            challanCount: 1,
            createdAt: '2026-12-07T08:15:00.000Z',
          },
        ],
        meta,
      };
    }
    if (url.startsWith('/api/v1/purchases')) {
      return {
        success: true,
        data: overrides?.emptyPurchases ? [] : [],
        meta: {
          ...meta,
          pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false },
        },
      };
    }
    if (url.startsWith('/api/v1/roles/') && url.endsWith('/permissions') && options?.method === 'PATCH') {
      return {
        success: true,
        data: {
          id: 'role-exec',
          code: 'PURCHASE_EXECUTIVE',
          name: 'Purchase Executive',
          description: 'Procurement staff',
          permissions: [
            { code: 'purchases:read_own', module: 'purchases', description: 'Read own purchases' },
            { code: 'reports:read', module: 'reports', description: 'Read reports' },
          ],
        },
        meta,
      };
    }
    if (url === '/api/v1/roles') {
      return {
        success: true,
        data: [
          {
            id: 'role-exec',
            code: 'PURCHASE_EXECUTIVE',
            name: 'Purchase Executive',
            description: 'Procurement staff',
            permissions: [{ code: 'purchases:read_own', module: 'purchases', description: 'Read own purchases' }],
          },
        ],
        meta,
      };
    }
    if (url === '/api/v1/permissions') {
      return {
        success: true,
        data: [
          { id: 'p1', code: 'purchases:read_own', module: 'purchases', description: 'Read own purchases' },
          { id: 'p2', code: 'reports:read', module: 'reports', description: 'Read reports' },
        ],
        meta,
      };
    }
    return {
      success: true,
      data: [],
      meta: {
        ...meta,
        pagination: { page: 1, limit: 20, totalItems: 0, totalPages: 1, hasNextPage: false, hasPrevPage: false },
      },
    };
  });
}

describe('Phase 10 — Admin Web Dashboard UI Modules, Live KPIs, Server-Side Table Controls & RBAC Gating', () => {
  beforeEach(() => {
    currentAuthState = {
      user: superAdminUser,
      accessToken: 'mock-access-token',
      authFetch: makeAuthFetchMock(),
      authFetchBlob: vi.fn(async () => new Blob(['header\n'], { type: 'text/csv' })),
      hasPermission: (perm: string) => superAdminUser.permissions.includes(perm),
      hasRole: (role: string) => superAdminUser.roles.includes(role),
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: [
            {
              id: 'brand-samsung',
              name: 'Samsung',
              slug: 'samsung',
              models: [{ id: 'model-s24', name: 'Galaxy S24', storageSpec: '256GB', ramSpec: '8GB' }],
            },
          ],
        }),
      })),
    );

    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock-url'), writable: true });
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), writable: true });
    }
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders all 16 mandatory sidebar modules and displays all 10 live database KPI values on Dashboard', async () => {
    render(<AdminApp />);

    const expectedModules = [
      'Dashboard',
      'Sellers / Parties',
      'Seller Verification',
      'Purchases',
      'Devices',
      'IMEI Records',
      'Purchase Receipts',
      'Delivery Challans',
      'Reports',
      'Employee Management',
      'Roles and Permissions',
      'Terms and Conditions',
      'Letterhead and Signature',
      'Notifications',
      'Audit Logs',
      'Settings',
    ];

    for (const label of expectedModules) {
      expect(screen.getByRole('button', { name: new RegExp(label) })).toBeInTheDocument();
    }

    await waitFor(() => {
      expect(screen.getByTestId('kpi-totalPurchases')).toHaveTextContent('42');
    });
    expect(screen.getByTestId('kpi-todaysPurchases')).toHaveTextContent('5');
    expect(screen.getByTestId('kpi-monthlyPurchases')).toHaveTextContent('19');
    expect(screen.getByTestId('kpi-totalDevices')).toHaveTextContent('87');
    expect(screen.getByTestId('kpi-totalPurchaseValue')).toHaveTextContent('12,50,000.00');
    expect(screen.getByTestId('kpi-registeredSellers')).toHaveTextContent('18');
    expect(screen.getByTestId('kpi-pendingVerification')).toHaveTextContent('4');
    expect(screen.getByTestId('kpi-completedPurchases')).toHaveTextContent('36');
    expect(screen.getByTestId('kpi-receiptsGenerated')).toHaveTextContent('35');
    expect(screen.getByTestId('kpi-challansGenerated')).toHaveTextContent('14');
  });

  it('supports server-side search, sorting, date filters, pagination, detail inspection, and CSV export in Devices', async () => {
    render(<AdminApp />);

    fireEvent.click(screen.getByRole('button', { name: /Devices/ }));

    await waitFor(() => {
      expect(screen.getByText('MQT-DEV-0001')).toBeInTheDocument();
    });

    // Search triggers server-side query param
    fireEvent.change(screen.getByPlaceholderText(/Search device code/i), { target: { value: 'S24' } });
    await waitFor(() => {
      expect(currentAuthState.authFetch).toHaveBeenCalledWith(expect.stringContaining('search=S24'));
    });

    // Date filter triggers dateFrom query param
    fireEvent.change(screen.getByLabelText('Date from'), { target: { value: '2026-12-01' } });
    await waitFor(() => {
      expect(currentAuthState.authFetch).toHaveBeenCalledWith(expect.stringContaining('dateFrom=2026-12-01'));
    });

    // Sortable header triggers sortBy & sortOrder
    fireEvent.click(screen.getByRole('button', { name: 'Condition' }));
    await waitFor(() => {
      expect(currentAuthState.authFetch).toHaveBeenCalledWith(expect.stringContaining('sortBy=conditionGrade'));
    });

    // Pagination Next page triggers page=2
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await waitFor(() => {
      expect(currentAuthState.authFetch).toHaveBeenCalledWith(expect.stringContaining('page=2'));
    });

    // Inspect Device opens detail view
    fireEvent.click(screen.getByRole('button', { name: /Inspect/i }));
    await waitFor(() => {
      expect(screen.getByText('Functional Checks & Accessories')).toBeInTheDocument();
      expect(screen.getByText(/KRL-INW-2026-0001/)).toBeInTheDocument();
    });

    // Export CSV calls authenticated blob downloader
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/i }));
    await waitFor(() => {
      expect(currentAuthState.authFetchBlob).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/reports/export?type=devices'),
      );
    });
  });

  it('saves updated Role Permissions via PATCH and renders error/empty states cleanly', async () => {
    render(<AdminApp />);

    // Navigate to Roles and Permissions and toggle reports:read checkbox
    fireEvent.click(screen.getByRole('button', { name: /Roles and Permissions/ }));
    await waitFor(() => {
      expect(screen.getByText('reports:read')).toBeInTheDocument();
    });

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]);
    fireEvent.click(screen.getByRole('button', { name: /Save PURCHASE_EXECUTIVE Permissions/i }));

    await waitFor(() => {
      expect(currentAuthState.authFetch).toHaveBeenCalledWith(
        '/api/v1/roles/role-exec/permissions',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    // Verify empty state in Purchases
    fireEvent.click(screen.getByRole('button', { name: /^Purchases$/ }));
    await waitFor(() => {
      expect(screen.getByText('No purchase transactions found')).toBeInTheDocument();
    });
  });

  it('renders API error alerts cleanly and hides restricted admin modules for Read-Only Staff', async () => {
    currentAuthState = {
      user: readOnlyUser,
      accessToken: 'ro-token',
      authFetch: makeAuthFetchMock({ failDevices: true }),
      authFetchBlob: vi.fn(async () => null),
      hasPermission: (perm: string) => readOnlyUser.permissions.includes(perm),
      hasRole: (role: string) => readOnlyUser.roles.includes(role),
    };

    render(<AdminApp />);

    expect(screen.queryByRole('button', { name: /Employee Management/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Roles and Permissions/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Settings$/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Letterhead and Signature/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Devices/ }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Device ledger query timed out.');
    });
  });

  it('renders Phase 12 Reports Workbench across Daily, Party, Brand, Employee, and IMEI views with filter & CSV/XLSX/PDF exports', async () => {
    render(<AdminApp />);

    fireEvent.click(screen.getByRole('button', { name: /^Reports$/ }));

    // Daily Reports tab is active by default
    await waitFor(() => {
      expect(screen.getByText('Daily Procurement & Employee Summary')).toBeInTheDocument();
      expect(screen.getByText('2026-12-07')).toBeInTheDocument();
      expect(screen.getByText(/Arjun Nair/)).toBeInTheDocument();
    });

    // Apply Today preset & export Excel (.xlsx)
    fireEvent.change(screen.getByLabelText('Report date preset'), { target: { value: 'today' } });
    await waitFor(() => {
      expect(currentAuthState.authFetch).toHaveBeenCalledWith(expect.stringContaining('/api/v1/reports/daily?preset=today'));
    });

    fireEvent.click(screen.getByRole('button', { name: /Export Excel/i }));
    await waitFor(() => {
      expect(currentAuthState.authFetchBlob).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/reports/export?type=daily&format=xlsx&preset=today'),
      );
    });

    // Switch through Party-wise, Brand-wise, Employee-wise, and IMEI tabs
    fireEvent.click(screen.getByRole('button', { name: 'Party-wise Reports' }));
    await waitFor(() => {
      expect(screen.getByText('Kerala Mobile Hub LLP')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Brand-wise Reports' }));
    await waitFor(() => {
      expect(screen.getByText('Galaxy S24')).toBeInTheDocument();
      expect(screen.getByText(/40,000\.00/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Employee-wise Reports' }));
    await waitFor(() => {
      expect(screen.getByText('Employee-Wise Procurement Performance')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'IMEI Reports' }));
    await waitFor(() => {
      expect(screen.getByText('356938035643809')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Export PDF/i }));
    await waitFor(() => {
      expect(currentAuthState.authFetchBlob).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/reports/export?type=imeis&format=pdf'),
      );
    });
  });
});
