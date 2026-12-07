// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AuthUserProfile,
  EmployeeDashboardSummaryDto,
  NotificationRowDto,
  PurchaseDetailDto,
  SellerSummaryRow,
} from '@masq/api-contracts';
import {
  clearOfflineDraftsForTest,
  createOfflineQueuedDraft,
  enqueueOfflineDraft,
  loadOfflineDrafts,
} from '../apps/mobile/src/domain/offline-draft-queue.ts';
import { extractImeiCandidatesFromOcr } from '../apps/mobile/src/domain/image-compressor.ts';
import { MobileApp } from '../apps/mobile/src/presentation/MobileApp.tsx';

interface MockAuthState {
  user: AuthUserProfile | null;
  authFetch: ReturnType<typeof vi.fn>;
  authFetchBlob: ReturnType<typeof vi.fn>;
  hasPermission: (perm: string) => boolean;
  hasRole: (role: string) => boolean;
  logout: ReturnType<typeof vi.fn>;
}

const fieldBuyerWithChallan: AuthUserProfile = {
  id: 'emp-1',
  employeeCode: 'MQT-EMP-011',
  fullName: 'Arjun Verma',
  email: 'arjun@masqtrading.in',
  phone: '+919876543211',
  branchName: 'Noida Sector 63',
  maxPurchaseLimit: '250000.00',
  roles: ['PURCHASE_EXECUTIVE'],
  permissions: [
    'sellers:read',
    'sellers:write',
    'kyc:capture',
    'purchases:create',
    'purchases:read_own',
    'catalog:read',
    'documents:read',
    'documents:write',
    'challans:manage',
    'notifications:read',
  ],
};

const fieldBuyerWithoutChallan: AuthUserProfile = {
  ...fieldBuyerWithChallan,
  id: 'emp-2',
  permissions: fieldBuyerWithChallan.permissions.filter((p) => p !== 'challans:manage'),
};

let currentAuth: MockAuthState;

vi.mock('../src/contexts/EnterpriseAuthContext.tsx', () => ({
  useEnterpriseAuth: () => currentAuth,
}));

const sampleSellers: SellerSummaryRow[] = [
  {
    id: 'sel-1',
    sellerCode: 'MQT-SEL-201',
    sellerType: 'INDIVIDUAL',
    fullName: 'Rahul Sharma',
    businessName: null,
    primaryPhone: '+919811112233',
    email: 'rahul@example.com',
    status: 'ACTIVE',
    city: 'Noida',
    state: 'Uttar Pradesh',
    postalCode: '201301',
    latestVerificationStatus: 'VERIFIED',
    latestVerificationProvider: 'SANDBOX_TEST_ADAPTER',
    latestMaskedIdentifier: 'XXXX1234',
    isSandboxVerification: true,
    purchaseCount: 1,
    verificationCount: 1,
    createdAt: '2026-12-07T07:00:00.000Z',
    updatedAt: '2026-12-07T07:05:00.000Z',
  },
];

const sampleDashboard: EmployeeDashboardSummaryDto = {
  todaysPurchases: 4,
  todaysPurchaseValue: '88500.00',
  pendingTasks: 2,
  pendingApprovals: 1,
  pendingVerifications: 1,
  draftCount: 1,
  completedTransactions: 12,
  unreadNotifications: 1,
  recentPurchases: [
    {
      id: 'pur-101',
      transactionNumber: 'MQT-PUR-2026-0101',
      sellerId: 'sel-1',
      sellerName: 'Rahul Sharma',
      sellerCode: 'MQT-SEL-201',
      sellerType: 'INDIVIDUAL',
      sellerVerificationStatus: 'VERIFIED',
      employeeId: 'emp-1',
      employeeName: 'Arjun Verma',
      employeeCode: 'MQT-EMP-011',
      branchName: 'Noida Sector 63',
      status: 'COMPLETED',
      deviceCount: 1,
      subtotalAmount: '25000.00',
      adjustmentAmount: '0.00',
      totalAmount: '25000.00',
      paymentMethod: 'UPI',
      paymentReference: 'UTR1234',
      termsAccepted: true,
      declarationConfirmed: true,
      purchasedAt: '2026-12-07T08:00:00.000Z',
      createdAt: '2026-12-07T08:00:00.000Z',
    },
  ],
};

const samplePurchaseDetail: PurchaseDetailDto = {
  id: 'pur-101',
  transactionNumber: 'MQT-PUR-2026-0101',
  idempotencyKey: 'idem-101',
  status: 'COMPLETED',
  branchName: 'Noida Sector 63',
  currencyCode: 'INR',
  subtotalAmount: '25000.00',
  adjustmentAmount: '0.00',
  adjustmentReason: null,
  taxAmount: '0.00',
  totalAmount: '25000.00',
  paymentMethod: 'UPI',
  paymentReference: 'UTR1234',
  declarationConfirmed: true,
  remarks: null,
  purchasedAt: '2026-12-07T08:00:00.000Z',
  approvedAt: '2026-12-07T08:02:00.000Z',
  voidedAt: null,
  voidReason: null,
  correctionOfPurchase: null,
  correctedReissues: [],
  createdAt: '2026-12-07T08:00:00.000Z',
  updatedAt: '2026-12-07T08:02:00.000Z',
  createdBy: {
    id: 'emp-1',
    employeeCode: 'MQT-EMP-011',
    fullName: 'Arjun Verma',
    branchName: 'Noida Sector 63',
  },
  approvedBy: { id: 'adm-1', employeeCode: 'MQT-EMP-001', fullName: 'Tariq Masood' },
  seller: {
    id: 'sel-1',
    sellerCode: 'MQT-SEL-201',
    fullName: 'Rahul Sharma',
    businessName: null,
    sellerType: 'INDIVIDUAL',
    primaryPhone: '+919811112233',
    status: 'ACTIVE',
    city: 'Noida',
    state: 'Uttar Pradesh',
    postalCode: '201301',
    latestVerificationStatus: 'VERIFIED',
    verifications: [],
  },
  items: [
    {
      id: 'item-1',
      agreedUnitPrice: '25000.00',
      itemRemarks: null,
      device: {
        id: 'dev-1',
        deviceCode: 'MQT-DEV-0101',
        brand: { id: 'brand-samsung', name: 'Samsung' },
        model: { id: 'model-s24', name: 'Galaxy S24', storageSpec: '256GB', ramSpec: '8GB' },
        color: 'Black',
        serialNumber: 'SN991',
        conditionGrade: 'GRADE_A_MINT',
        functionalChecks: { screenOk: true, batteryOk: true, cameraOk: true, accountLockCleared: true },
        accessoriesIncluded: {},
        notes: null,
        imeis: [
          {
            id: 'imei-1',
            slotIndex: 1,
            imeiNumber: '356938035643809',
            isValidLuhn: true,
            isPrimary: true,
            recordStatus: 'ACTIVE',
            duplicateDisposition: 'UNIQUE',
            overrideReason: null,
          },
        ],
        images: [],
      },
    },
  ],
  termsAcceptance: null,
  signatures: [],
  receipts: [],
  deliveryChallans: [],
  statusHistory: [],
  auditLogs: [],
};

const sampleNotifications: NotificationRowDto[] = [
  {
    id: 'notif-1',
    category: 'PURCHASE_APPROVED',
    title: 'Purchase Approved',
    message: 'MQT-PUR-2026-0101 approved for payout.',
    entityType: 'PURCHASE',
    entityId: 'pur-101',
    isRead: false,
    readAt: null,
    createdAt: '2026-12-07T08:05:00.000Z',
  },
];

function makeAuthFetchMock() {
  const meta = { requestId: 'req-1', timestamp: '2026-12-07T08:00:00.000Z' };
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/v1/purchases/dashboard') {
      return { success: true, data: sampleDashboard, meta };
    }
    if (url.startsWith('/api/v1/sellers/kyc-provider-status')) {
      return {
        success: true,
        data: { activeProvider: 'SANDBOX_TEST_ADAPTER', sandboxActive: true },
        meta,
      };
    }
    if (url.startsWith('/api/v1/sellers?')) {
      return { success: true, data: sampleSellers, meta };
    }
    if (url.startsWith('/api/v1/notifications/read-all') && init?.method === 'PATCH') {
      return { success: true, data: { updated: 1 }, meta };
    }
    if (url.startsWith('/api/v1/notifications')) {
      return { success: true, data: sampleNotifications, meta };
    }
    if (url === '/api/v1/purchases/active-terms') {
      return {
        success: true,
        data: {
          id: 'terms-1',
          versionCode: 'v2.0',
          title: 'MAS Q Standard Acquisition Terms',
          content: 'Seller warrants clear ownership of device.',
          contentHash: 'sha256-hash-sample',
          requiresSellerSignature: false,
          isActive: true,
        },
        meta,
      };
    }
    if (url === '/api/v1/purchases/pur-101') {
      return { success: true, data: samplePurchaseDetail, meta };
    }
    if (url === '/api/v1/purchases' && init?.method === 'POST') {
      return { success: true, data: samplePurchaseDetail, meta };
    }
    if (url.startsWith('/api/v1/purchases')) {
      return { success: true, data: sampleDashboard.recentPurchases, meta };
    }
    return { success: true, data: [], meta };
  });
}

describe('Phase 11 — Mobile Employee Application: Home Dashboard, 10-Step Wizard, Offline Queue & RBAC Challan', () => {
  beforeEach(() => {
    clearOfflineDraftsForTest();
    currentAuth = {
      user: fieldBuyerWithChallan,
      authFetch: makeAuthFetchMock(),
      authFetchBlob: vi.fn(async () => null),
      hasPermission: (p: string) => fieldBuyerWithChallan.permissions.includes(p),
      hasRole: (r: string) => fieldBuyerWithChallan.roles.includes(r),
      logout: vi.fn(async () => {}),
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
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    clearOfflineDraftsForTest();
  });

  it('extracts Luhn-valid IMEI candidates first from OCR text and enforces offline draft non-completion invariant', () => {
    const candidates = extractImeiCandidatesFromOcr('Bad: 111122223333445\nIMEI1: 3569 3803 5643 809');
    expect(candidates[0]).toBe('356938035643809');

    const queued = createOfflineQueuedDraft({
      idempotencyKey: 'pur_idem_99',
      sellerId: 'sel-1',
      sellerName: 'Rahul Sharma',
      paymentMethod: 'CASH',
      adjustmentAmount: 0,
      declarationConfirmed: true,
      termsAccepted: true,
      sellerReviewedCompleteText: true,
      acceptedByName: 'Rahul Sharma',
      submitMode: 'SUBMIT',
      devices: [],
      totalAmount: 25000,
    });
    expect(queued.isCompletedPurchase).toBe(false);
    expect(queued.status).toBe('OFFLINE_QUEUED_NOT_SUBMITTED');
    expect(queued.displayLabel).toBe('OFFLINE QUEUED · NOT COMPLETED');
  });

  it('renders Home Dashboard KPIs and navigates through the 10-step wizard + queues offline draft cleanly', async () => {
    render(<MobileApp />);

    await waitFor(() => {
      expect(screen.getByText("Today's Purchases")).toBeInTheDocument();
      expect(screen.getByText('Pending Tasks')).toBeInTheDocument();
      expect(screen.getByText('Completed Transactions')).toBeInTheDocument();
      expect(screen.getByText('MQT-PUR-2026-0101')).toBeInTheDocument();
    });

    // Click New Mobile Purchase (10-Step)
    fireEvent.click(screen.getByRole('button', { name: /New Mobile Purchase \(10-Step\)/i }));

    await waitFor(() => {
      expect(screen.getByText(/Step 1 of 10/i)).toBeInTheDocument();
    });

    // Step 1: Select Seller
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'sel-1' } });
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 2: Seller Verification Check
    expect(screen.getByText(/Step 2 of 10/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 3: Device Details
    expect(screen.getByText(/Step 3 of 10/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 4: IMEI Scanning
    expect(screen.getByText(/Step 4 of 10/i)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/IMEI-1 \(15 digits\)/i), {
      target: { value: '356938035643809' },
    });
    expect(screen.getByText(/Luhn checksum verified/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 5: Product Photos
    expect(screen.getByText(/Step 5 of 10/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 6: Purchase Amount
    expect(screen.getByText(/Step 6 of 10/i)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/e\.g\. 24500/i), {
      target: { value: '25000' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 7: Terms & Acceptance
    await waitFor(() => {
      expect(screen.getByText(/Step 7 of 10/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));

    // Step 8: Review & Declaration
    expect(screen.getByText(/Step 8 of 10/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Submission/i }));

    // Step 9: Queue Offline Draft -> shows explicit OFFLINE QUEUED · NOT COMPLETED
    expect(screen.getByText(/Step 9 of 10/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Queue Offline Draft/i }));

    expect(screen.getByText('OFFLINE QUEUED · NOT COMPLETED')).toBeInTheDocument();
    expect(loadOfflineDrafts()).toHaveLength(1);
    expect(loadOfflineDrafts()[0]?.isCompletedPurchase).toBe(false);

    // View Offline Sync Queue & trigger Sync All Now
    fireEvent.click(screen.getByRole('button', { name: /View Offline Sync Queue/i }));
    expect(screen.getByText(/Offline Queue \(1\) · Not Completed/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Sync All Now/i }));

    await waitFor(() => {
      expect(loadOfflineDrafts()).toHaveLength(0);
      expect(screen.getByText(/Synchronised 1 offline purchase draft/i)).toBeInTheDocument();
    });
  });

  it('shows Generate Delivery Challan only when user has challans:manage permission and supports Notifications + Account tabs', async () => {
    const firstRender = render(<MobileApp />);

    await waitFor(() => {
      expect(screen.getByText('MQT-PUR-2026-0101')).toBeInTheDocument();
    });

    // Open recent purchase -> Generate Delivery Challan visible
    fireEvent.click(screen.getByText('MQT-PUR-2026-0101'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Generate Delivery Challan/i })).toBeInTheDocument();
    });

    // Switch to Notifications and Account tabs
    fireEvent.click(screen.getByRole('button', { name: /Alerts/i }));
    await waitFor(() => {
      expect(screen.getByText('Purchase Approved')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /Mark All Read/i }));
    await waitFor(() => {
      expect(currentAuth.authFetch).toHaveBeenCalledWith(
        '/api/v1/notifications/read-all',
        expect.objectContaining({ method: 'PATCH' }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Account/i }));
    expect(screen.getByText('Employee Profile')).toBeInTheDocument();
    expect(screen.getByText('MQT-EMP-011 · Noida Sector 63')).toBeInTheDocument();

    firstRender.unmount();

    // Now render without challans:manage permission
    enqueueOfflineDraft(
      createOfflineQueuedDraft({
        idempotencyKey: 'off_check',
        sellerId: 'sel-1',
        sellerName: 'Rahul Sharma',
        paymentMethod: 'CASH',
        adjustmentAmount: 0,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Rahul Sharma',
        submitMode: 'SUBMIT',
        devices: [],
        totalAmount: 10000,
      }),
    );

    currentAuth = {
      ...currentAuth,
      user: fieldBuyerWithoutChallan,
      hasPermission: (p: string) => fieldBuyerWithoutChallan.permissions.includes(p),
    };

    render(<MobileApp />);
    await waitFor(() => {
      expect(screen.getByText('MQT-PUR-2026-0101')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('MQT-PUR-2026-0101'));
    await waitFor(() => {
      expect(screen.getByText('INR 25000.00')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Generate Delivery Challan/i })).not.toBeInTheDocument();
  });
});
