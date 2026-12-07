import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { runSeed } from '../prisma/seed.ts';
import { createApiRouter } from '../apps/api/src/app.module.ts';
import { disconnectPrisma } from '../apps/api/src/prisma/prisma.service.ts';

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-admin-dashboard.db');
const testDbUrl = 'file:./test-admin-dashboard.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-admin-dashboard-vault');

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);
const VALID_PNG_BASE64 = VALID_PNG_BYTES.toString('base64');
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

let server: http.Server;
let baseUrl = '';

async function apiCall<T>(
  route: string,
  options?: { method?: string; token?: string; body?: unknown },
): Promise<{
  status: number;
  json: {
    success: boolean;
    data?: T;
    meta?: { pagination?: { page: number; limit: number; totalItems: number; totalPages: number } };
    error?: { code: string; message: string };
  };
}> {
  const res = await fetch(`${baseUrl}${route}`, {
    method: options?.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const json = (await res.json()) as {
    success: boolean;
    data?: T;
    meta?: { pagination?: { page: number; limit: number; totalItems: number; totalPages: number } };
    error?: { code: string; message: string };
  };
  return { status: res.status, json };
}

describe('Phase 10 — Admin Dashboard APIs: Live KPIs, Analytics, Devices, IMEIs, Verifications, RBAC Matrix, & CSV Exports', () => {
  let superAdminToken = '';
  let exec1Token = '';
  let exec1UserId = '';
  let exec2Token = '';
  let accountantToken = '';
  let readOnlyToken = '';
  let samsungBrandId = '';
  let samsungModelId = '';
  let appleBrandId = '';
  let appleModelId = '';
  let verifiedSellerId = '';
  let pendingSellerId = '';
  let purchase1Id = '';
  let device1Id = '';
  let device2Id = '';
  let exec2DeviceId = '';

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    process.env.LOCAL_STORAGE_DIR = testStorageDir;
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;

    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });

    execFileSync('npx', ['prisma', 'migrate', 'deploy', '--schema=prisma/schema.prisma'], {
      env: { ...process.env, DATABASE_URL: testDbUrl },
      stdio: 'pipe',
    });

    const seedClient = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await seedClient.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
    await runSeed(seedClient);

    const samsung = await seedClient.brand.findUniqueOrThrow({ where: { slug: 'samsung' } });
    const s24 = await seedClient.deviceModel.findFirstOrThrow({ where: { brandId: samsung.id } });
    samsungBrandId = samsung.id;
    samsungModelId = s24.id;

    const apple = await seedClient.brand.findUniqueOrThrow({ where: { slug: 'apple' } });
    const iphone = await seedClient.deviceModel.findFirstOrThrow({ where: { brandId: apple.id } });
    appleBrandId = apple.id;
    appleModelId = iphone.id;

    await seedClient.$disconnect();

    const app = express();
    app.use(createApiRouter());
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const boot = await apiCall<{ accessToken: string }>('/api/v1/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        fullName: 'Super Admin',
        email: 'superadmin@masqtrading.test',
        phone: '+919800000001',
        password: 'AdminPassword123',
      },
    });
    expect(boot.status).toBe(201);
    superAdminToken = boot.json.data!.accessToken;

    const exec1Res = await apiCall<{ id: string }>('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Rohan Mehta',
        email: 'rohan@masqtrading.test',
        phone: '+919800000002',
        password: 'ExecPassword123',
        branchName: 'Noida HQ',
        maxPurchaseLimit: 250000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    expect(exec1Res.status).toBe(201);
    exec1UserId = exec1Res.json.data!.id;

    exec1Token = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'rohan@masqtrading.test', password: 'ExecPassword123' },
      })
    ).json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Vikram Singh',
        email: 'vikram@masqtrading.test',
        phone: '+919800000003',
        password: 'ExecPassword123',
        branchName: 'Delhi Branch',
        maxPurchaseLimit: 150000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    exec2Token = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'vikram@masqtrading.test', password: 'ExecPassword123' },
      })
    ).json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Ananya Accountant',
        email: 'accounts@masqtrading.test',
        phone: '+919800000004',
        password: 'AccountsPassword123',
        roleCodes: ['ACCOUNTANT'],
      },
    });
    accountantToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'accounts@masqtrading.test', password: 'AccountsPassword123' },
      })
    ).json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Neha ReadOnly',
        email: 'readonly@masqtrading.test',
        phone: '+919800000005',
        password: 'ViewerPassword123',
        roleCodes: ['READ_ONLY_STAFF'],
      },
    });
    readOnlyToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'readonly@masqtrading.test', password: 'ViewerPassword123' },
      })
    ).json.data!.accessToken;

    // Register verified seller + formula-injection-test seller (pending verification)
    const seller1 = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerType: 'DEALER',
        fullName: 'Metro Mobiles Noida',
        primaryPhone: '+919811112222',
        address: {
          line1: 'Sector 18 Market',
          city: 'Noida',
          state: 'Uttar Pradesh',
          postalCode: '201301',
        },
      },
    });
    expect(seller1.status).toBe(201);
    verifiedSellerId = seller1.json.data!.id;

    const consent1 = await apiCall<{ id: string }>(`/api/v1/sellers/${verifiedSellerId}/verifications/consent`, {
      method: 'POST',
      token: exec1Token,
      body: { purpose: 'SELLER_IDENTITY_KYC', consentText: 'Seller agrees to KYC verification check.', consentAccepted: true },
    });
    const kyc1 = await apiCall<{ id: string }>(`/api/v1/sellers/${verifiedSellerId}/verifications/initiate`, {
      method: 'POST',
      token: exec1Token,
      body: {
        consentId: consent1.json.data!.id,
        provider: 'SANDBOX_TEST_ADAPTER',
        documentType: 'AADHAAR_MASKED_LAST4',
        maskedLastFour: '1234',
      },
    });
    await apiCall(`/api/v1/sellers/${verifiedSellerId}/verifications/${kyc1.json.data!.id}/complete`, {
      method: 'POST',
      token: superAdminToken,
      body: { mode: 'admin_review', outcome: 'VERIFIED' },
    });

    const seller2 = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerType: 'INDIVIDUAL',
        fullName: '=CMD("calc") Formula Seller',
        primaryPhone: '+919833334444',
        address: {
          line1: '10 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
        },
      },
    });
    expect(seller2.status).toBe(201);
    pendingSellerId = seller2.json.data!.id;

    const consent2 = await apiCall<{ id: string }>(`/api/v1/sellers/${pendingSellerId}/verifications/consent`, {
      method: 'POST',
      token: exec1Token,
      body: { purpose: 'SELLER_IDENTITY_KYC', consentText: 'Seller agrees to manual KYC verification.', consentAccepted: true },
    });
    const kyc2 = await apiCall<{ id: string }>(`/api/v1/sellers/${pendingSellerId}/verifications/initiate`, {
      method: 'POST',
      token: exec1Token,
      body: {
        consentId: consent2.json.data!.id,
        provider: 'OFFICIALLY_ACCEPTED_ALT_ID',
        documentType: 'PASSPORT_MASKED',
        maskedLastFour: '7788',
        requestedOutcome: 'MANUAL_REVIEW_REQUIRED',
      },
    });
    expect(kyc2.status).toBe(201);

    // Register a party
    const partyRes = await apiCall<{ id: string; partyCode: string }>('/api/v1/parties', {
      method: 'POST',
      token: superAdminToken,
      body: {
        partyType: 'BUSINESS',
        legalName: 'Southern Logistics Partners LLP',
        tradeName: 'SLP Couriers',
        primaryPhone: '+919847000111',
        taxNumber: '32AABCS1234D1Z9',
      },
    });
    expect(partyRes.status).toBe(201);

    // Upload a device image
    const photoRes = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: exec1Token,
      body: { category: 'DEVICE_IMAGE', fileName: 'front.png', mimeType: 'image/png', base64Data: VALID_PNG_BASE64 },
    });
    const photoId = photoRes.json.data!.id;

    // Purchase 1 (COMPLETED by exec1 with 2 devices: Samsung & Apple)
    const p1 = await apiCall<{ id: string; items: Array<{ device: { id: string } }> }>('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: verifiedSellerId,
        paymentMethod: 'BANK_TRANSFER',
        paymentReference: 'NEFT20261207ADMIN',
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Metro Mobiles Noida',
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        submitMode: 'SUBMIT',
        devices: [
          {
            brandId: samsungBrandId,
            modelId: samsungModelId,
            color: 'Phantom Black',
            serialNumber: 'SN-ADMIN-101',
            conditionGrade: 'GRADE_A_MINT',
            imei1: '356938035643809',
            imei2: '356938035643817',
            agreedUnitPrice: 40000,
            images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
          },
          {
            brandId: appleBrandId,
            modelId: appleModelId,
            color: 'Natural Titanium',
            serialNumber: 'SN-ADMIN-102',
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '353912104839203',
            agreedUnitPrice: 55000,
            images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(p1.status).toBe(201);
    purchase1Id = p1.json.data!.id;
    device1Id = p1.json.data!.items[0].device.id;
    device2Id = p1.json.data!.items[1].device.id;

    // Generate Receipt & Challan for Purchase 1
    const receiptRes = await apiCall<{ id: string }>(`/api/v1/purchases/${purchase1Id}/receipts`, {
      method: 'POST',
      token: superAdminToken,
    });
    expect(receiptRes.status).toBe(201);

    const challanRes = await apiCall<{ id: string }>('/api/v1/challans', {
      method: 'POST',
      token: superAdminToken,
      body: {
        purchaseId: purchase1Id,
        purpose: 'INTER_STATE_INWARD_COURIER',
        dispatchingPartyName: 'Metro Mobiles Noida',
        fromLocation: 'Sector 18 Market, Noida, UP 201301',
        receivingPartyName: 'MAS Q TRADING',
        toLocation: 'Sector 63 Hub, Noida, UP 201301',
        destinationConfirmed: true,
        transportMode: 'COURIER',
        courierName: 'Delhivery',
        trackingReference: 'DLV-991100',
        handlerName: 'Ajay Sharma',
        items: [{ deviceId: device1Id, quantity: 1, declaredValue: 40000 }],
      },
    });
    expect(challanRes.status).toBe(201);

    // Purchase 2 (PENDING_APPROVAL by exec2 — high value > exec2 limit or draft -> submitted)
    const exec2Photo = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: exec2Token,
      body: { category: 'DEVICE_IMAGE', fileName: 'exec2.png', mimeType: 'image/png', base64Data: VALID_PNG_BASE64 },
    });
    const p2 = await apiCall<{ id: string; status: string; items: Array<{ device: { id: string } }> }>('/api/v1/purchases', {
      method: 'POST',
      token: exec2Token,
      body: {
        sellerId: verifiedSellerId,
        paymentMethod: 'UPI',
        paymentReference: 'UPI999888777',
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Metro Mobiles Noida',
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        submitMode: 'SUBMIT',
        devices: [
          {
            brandId: appleBrandId,
            modelId: appleModelId,
            color: 'Blue Titanium',
            serialNumber: 'SN-EXEC2-201',
            conditionGrade: 'GRADE_A_MINT',
            imei1: '490154203237518',
            agreedUnitPrice: 200000, // Exceeds exec2 150000 limit -> PENDING_APPROVAL
            images: [{ fileId: exec2Photo.json.data!.id, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(p2.status).toBe(201);
    expect(p2.json.data!.status).toBe('PENDING_APPROVAL');
    exec2DeviceId = p2.json.data!.items[0].device.id;
  }, 20_000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('computes all 10 live DB KPIs and analytics breakdowns with date-range filtering', async () => {
    const summaryRes = await apiCall<{
      totalPurchases: number;
      todaysPurchases: number;
      monthlyPurchases: number;
      totalDevices: number;
      totalPurchaseValue: string;
      registeredSellers: number;
      pendingVerification: number;
      completedPurchases: number;
      receiptsGenerated: number;
      challansGenerated: number;
    }>('/api/v1/reports/summary', { token: superAdminToken });

    expect(summaryRes.status).toBe(200);
    const s = summaryRes.json.data!;
    expect(s.totalPurchases).toBe(2);
    expect(s.todaysPurchases).toBe(2);
    expect(s.monthlyPurchases).toBe(2);
    expect(s.totalDevices).toBe(3);
    expect(s.totalPurchaseValue).toBe('295000.00');
    expect(s.registeredSellers).toBe(2);
    expect(s.pendingVerification).toBe(1);
    expect(s.completedPurchases).toBe(1);
    expect(s.receiptsGenerated).toBe(1);
    expect(s.challansGenerated).toBe(1);

    const analyticsRes = await apiCall<{
      byStatus: Array<{ status: string; count: number }>;
      byPaymentMethod: Array<{ paymentMethod: string; count: number }>;
      byBrand: Array<{ brandName: string; deviceCount: number; totalAmount: string }>;
      dailyTrend: Array<{ date: string; count: number }>;
    }>('/api/v1/reports/analytics', { token: accountantToken });

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.json.data?.byStatus.length).toBeGreaterThanOrEqual(2);
    expect(analyticsRes.json.data?.byPaymentMethod.some((m) => m.paymentMethod === 'BANK_TRANSFER')).toBe(true);
    expect(analyticsRes.json.data?.byBrand.find((b) => b.brandName === 'Apple')?.deviceCount).toBe(2);
    expect(analyticsRes.json.data?.dailyTrend.length).toBeGreaterThanOrEqual(1);

    // Date range in the future should return empty breakdowns
    const futureAnalytics = await apiCall<{
      byStatus: unknown[];
      byBrand: unknown[];
    }>('/api/v1/reports/analytics?dateFrom=2099-01-01&dateTo=2099-01-31', { token: superAdminToken });
    expect(futureAnalytics.status).toBe(200);
    expect(futureAnalytics.json.data?.byStatus).toHaveLength(0);
    expect(futureAnalytics.json.data?.byBrand).toHaveLength(0);
  });

  it('supports server-side pagination, filtering, RBAC scoping, and detail inspection on Devices, IMEIs, and Verifications', async () => {
    // 1. Admin Devices pagination & brand filtering
    const page1 = await apiCall<Array<{ id: string; deviceCode: string }>>(
      `/api/v1/devices?limit=1&page=1&sortBy=deviceCode&sortOrder=asc`,
      { token: superAdminToken },
    );
    expect(page1.status).toBe(200);
    expect(page1.json.data).toHaveLength(1);
    expect(page1.json.meta?.pagination?.totalItems).toBe(3);
    expect(page1.json.meta?.pagination?.totalPages).toBe(3);

    const appleDevices = await apiCall<Array<{ id: string; brandId: string }>>(
      `/api/v1/devices?brandId=${encodeURIComponent(appleBrandId)}&conditionGrade=GRADE_B_GOOD`,
      { token: superAdminToken },
    );
    expect(appleDevices.status).toBe(200);
    expect(appleDevices.json.data).toHaveLength(1);
    expect(appleDevices.json.data![0].id).toBe(device2Id);

    // 2. Device detail inspection
    const detail = await apiCall<{
      id: string;
      imeis: Array<{ imeiNumber: string }>;
      challans: Array<{ trackingReference: string | null }>;
      images: Array<{ contentUrl: string }>;
    }>(`/api/v1/devices/${device1Id}`, { token: superAdminToken });
    expect(detail.status).toBe(200);
    expect(detail.json.data?.imeis).toHaveLength(2);
    expect(detail.json.data?.challans[0].trackingReference).toBe('DLV-991100');
    expect(detail.json.data?.images).toHaveLength(1);

    // 3. Purchase Executive device scope isolation (exec1 cannot view exec2's device)
    const exec1Devices = await apiCall<Array<{ id: string }>>('/api/v1/devices', { token: exec1Token });
    expect(exec1Devices.status).toBe(200);
    expect(exec1Devices.json.data?.some((d) => d.id === exec2DeviceId)).toBe(false);

    const forbiddenDeviceDetail = await apiCall(`/api/v1/devices/${exec2DeviceId}`, { token: exec1Token });
    expect(forbiddenDeviceDetail.status).toBe(403);

    // 4. IMEI ledger search & Luhn filter
    const imeiSearch = await apiCall<Array<{ imeiNumber: string; isValidLuhn: boolean }>>(
      '/api/v1/devices/imeis?search=356938035643809&isValidLuhn=true',
      { token: superAdminToken },
    );
    expect(imeiSearch.status).toBe(200);
    expect(imeiSearch.json.data).toHaveLength(1);
    expect(imeiSearch.json.data![0].isValidLuhn).toBe(true);

    // 5. Seller KYC Verification Queue
    const verifQueue = await apiCall<Array<{ sellerId: string; status: string }>>(
      '/api/v1/sellers/verifications?status=MANUAL_REVIEW_REQUIRED',
      { token: superAdminToken },
    );
    expect(verifQueue.status).toBe(200);
    expect(verifQueue.json.data).toHaveLength(1);
    expect(verifQueue.json.data![0].sellerId).toBe(pendingSellerId);
  });

  it('enforces CSV export permissions, generates RFC-4180 CSVs across entities, and neutralizes spreadsheet formulas', async () => {
    // Purchase executive lacks reports:read -> 403
    const denied = await fetch(`${baseUrl}/api/v1/reports/export?type=purchases`, {
      headers: { Authorization: `Bearer ${exec1Token}` },
    });
    expect(denied.status).toBe(403);

    // Export sellers CSV & check formula neutralization on `=CMD("calc") Formula Seller`
    const sellersCsvRes = await fetch(`${baseUrl}/api/v1/reports/export?type=sellers`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    expect(sellersCsvRes.status).toBe(200);
    expect(sellersCsvRes.headers.get('content-type')).toContain('text/csv');
    expect(sellersCsvRes.headers.get('x-content-type-options')).toBe('nosniff');
    const sellersCsv = await sellersCsvRes.text();
    expect(sellersCsv).toContain(`"'=CMD(""calc"") Formula Seller"`);

    for (const exportType of ['purchases', 'devices', 'imeis', 'challans', 'receipts', 'audit-logs']) {
      const res = await fetch(`${baseUrl}/api/v1/reports/export?type=${exportType}`, {
        headers: { Authorization: `Bearer ${superAdminToken}` },
      });
      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body.length).toBeGreaterThan(20);
    }

    // Read-only staff lacks audit:read -> 403 on audit-logs export
    const viewerAuditExport = await fetch(`${baseUrl}/api/v1/reports/export?type=audit-logs`, {
      headers: { Authorization: `Bearer ${readOnlyToken}` },
    });
    expect(viewerAuditExport.status).toBe(403);
  });

  it('updates employee profile, assigns role permissions with instant token revocation, and manages notifications', async () => {
    // 1. Update employee branch and purchase limit
    const patchUser = await apiCall<{ branchName: string; maxPurchaseLimit: string }>(
      `/api/v1/users/${exec1UserId}`,
      {
        method: 'PATCH',
        token: superAdminToken,
        body: { branchName: 'Noida Sector 63 Hub', maxPurchaseLimit: 350000 },
      },
    );
    expect(patchUser.status).toBe(200);
    expect(patchUser.json.data?.branchName).toBe('Noida Sector 63 Hub');
    expect(patchUser.json.data?.maxPurchaseLimit).toBe('350000.00');

    // 2. Roles permissions matrix: SUPER_ADMIN cannot be modified (403)
    const rolesRes = await apiCall<Array<{ id: string; code: string; permissions: Array<{ code: string }> }>>(
      '/api/v1/roles',
      { token: superAdminToken },
    );
    expect(rolesRes.status).toBe(200);
    const superAdminRole = rolesRes.json.data!.find((r) => r.code === 'SUPER_ADMIN')!;
    const execRole = rolesRes.json.data!.find((r) => r.code === 'PURCHASE_EXECUTIVE')!;

    const lockRes = await apiCall(`/api/v1/roles/${superAdminRole.id}/permissions`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { permissionCodes: ['purchases:read_all'] },
    });
    expect(lockRes.status).toBe(403);
    expect(lockRes.json.error?.code).toBe('SUPER_ADMIN_IMMUTABLE');

    // Grant PURCHASE_EXECUTIVE `reports:read`, verify old exec1Token is invalidated (401), then fresh login works!
    const updatedPermCodes = Array.from(new Set([...execRole.permissions.map((p) => p.code), 'reports:read']));
    const grantRes = await apiCall<{ permissions: Array<{ code: string }> }>(
      `/api/v1/roles/${execRole.id}/permissions`,
      {
        method: 'PATCH',
        token: superAdminToken,
        body: { permissionCodes: updatedPermCodes },
      },
    );
    expect(grantRes.status).toBe(200);
    expect(grantRes.json.data?.permissions.some((p) => p.code === 'reports:read')).toBe(true);

    const staleTokenCheck = await apiCall('/api/v1/reports/summary', { token: exec1Token });
    expect(staleTokenCheck.status).toBe(401);

    const freshLogin = await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'rohan@masqtrading.test', password: 'ExecPassword123' },
    });
    expect(freshLogin.status).toBe(200);
    const grantedSummary = await apiCall('/api/v1/reports/summary', { token: freshLogin.json.data!.accessToken });
    expect(grantedSummary.status).toBe(200);

    // 3. Notifications unread-count + read-all
    const notifList = await apiCall<Array<{ id: string; isRead: boolean }>>('/api/v1/notifications', {
      token: superAdminToken,
    });
    expect(notifList.status).toBe(200);

    const unreadRes = await apiCall<{ unreadCount: number }>('/api/v1/notifications/unread-count', {
      token: superAdminToken,
    });
    expect(unreadRes.status).toBe(200);
    expect(typeof unreadRes.json.data?.unreadCount).toBe('number');

    const readAllRes = await apiCall<{ markedCount: number }>('/api/v1/notifications/read-all', {
      method: 'PATCH',
      token: superAdminToken,
    });
    expect(readAllRes.status).toBe(200);
    expect(readAllRes.json.data?.markedCount).toBeGreaterThanOrEqual(0);
  });
});
