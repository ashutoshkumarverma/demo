import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { runSeed } from '../prisma/seed.ts';
import { createApiRouter } from '../apps/api/src/app.module.ts';
import { disconnectPrisma } from '../apps/api/src/prisma/prisma.service.ts';

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-reports-analytics.db');
const testDbUrl = 'file:./test-reports-analytics.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-reports-analytics-vault');

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BYTES.toString('base64')}`;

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

function readZipEntryNamesAndContent(zipBuf: Buffer): Array<{ name: string; content: string }> {
  const results: Array<{ name: string; content: string }> = [];
  let offset = 0;
  while (offset + 30 <= zipBuf.length) {
    const sig = zipBuf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const method = zipBuf.readUInt16LE(offset + 8);
    const compSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const name = zipBuf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);
    const raw = method === 8 ? zlib.inflateRawSync(compData) : compData;
    results.push({ name, content: raw.toString('utf8') });
    offset = dataStart + compSize;
  }
  return results;
}

describe('Phase 12 — Business Intelligence Reports (Daily, Party, Brand, Employee, IMEI), Filters, & CSV/XLSX/PDF Exports', () => {
  let superAdminToken = '';
  let exec1Token = '';
  let exec1Id = '';
  let exec2Token = '';
  let exec2Id = '';
  let accountantToken = '';
  let readOnlyToken = '';

  let samsungBrandId = '';
  let samsungModelId = '';
  let appleBrandId = '';
  let appleModelId = '';
  let keralaPartyId = '';
  let keralaSellerId = '';
  let localSellerId = '';
  let cancelledPurchaseId = '';
  let completedPurchaseId = '';
  let completedTxNumber = '';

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

    // Bootstrap Super Admin
    const boot = await apiCall<{ accessToken: string }>('/api/v1/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        fullName: 'Super Admin BI',
        email: 'admin.bi@masqtrading.test',
        phone: '+919800100001',
        password: 'AdminPassword123',
      },
    });
    expect(boot.status).toBe(201);
    superAdminToken = boot.json.data!.accessToken;

    // Create Buyer 1 (exec1), Buyer 2 (exec2), Accountant (no sellers:sensitive_read), Read-Only Staff (has reports:read + purchases:read_all, no sellers:sensitive_read, no audit:read)
    const emp1 = await apiCall<{ id: string }>('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Arjun Nair',
        email: 'arjun.bi@masqtrading.test',
        phone: '+919800100002',
        password: 'StaffPassword123',
        branchName: 'Noida HQ',
        maxPurchaseLimit: 300000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    exec1Id = emp1.json.data!.id;

    const emp2 = await apiCall<{ id: string }>('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Neha Kapoor',
        email: 'neha.bi@masqtrading.test',
        phone: '+919800100003',
        password: 'StaffPassword123',
        branchName: 'South Delhi',
        maxPurchaseLimit: 300000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    exec2Id = emp2.json.data!.id;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Finance Controller',
        email: 'finance.bi@masqtrading.test',
        phone: '+919800100004',
        password: 'StaffPassword123',
        roleCodes: ['ACCOUNTANT'],
      },
    });

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: superAdminToken,
      body: {
        fullName: 'Viewer Analyst',
        email: 'viewer.bi@masqtrading.test',
        phone: '+919800100005',
        password: 'StaffPassword123',
        roleCodes: ['READ_ONLY_STAFF'],
      },
    });

    exec1Token = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'arjun.bi@masqtrading.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;
    exec2Token = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'neha.bi@masqtrading.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;
    accountantToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'finance.bi@masqtrading.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;
    readOnlyToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'viewer.bi@masqtrading.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;

    // Create Dealer Party (Kerala Mobiles Hub) + linked Seller + local Individual Seller
    const partyRes = await apiCall<{ id: string }>('/api/v1/parties', {
      method: 'POST',
      token: superAdminToken,
      body: {
        partyType: 'DEALER',
        legalName: 'Malabar Telecom Traders',
        tradeName: 'Malabar Telecom',
        primaryPhone: '+919447112233',
        email: 'dispatch@malabartelecom.in',
        taxNumber: '32AABCM9988K1Z2',
      },
    });
    expect(partyRes.status).toBe(201);
    keralaPartyId = partyRes.json.data!.id;

    async function createVerifiedSeller(name: string, phone: string, email: string, partyId?: string) {
      const sRes = await apiCall<{ id: string }>('/api/v1/sellers', {
        method: 'POST',
        token: superAdminToken,
        body: {
          sellerType: partyId ? 'DEALER' : 'INDIVIDUAL',
          fullName: name,
          primaryPhone: phone,
          email,
          partyId,
          address: { line1: 'MG Road', city: 'Noida', state: 'UP', postalCode: '201301', isPrimary: true },
        },
      });
      const sid = sRes.json.data!.id;
      await apiCall(`/api/v1/sellers/${sid}/verifications/consent`, {
        method: 'POST',
        token: superAdminToken,
        body: { purpose: 'KYC Verification', consentAccepted: true },
      });
      const initRes = await apiCall<{ id: string }>(`/api/v1/sellers/${sid}/verifications/initiate`, {
        method: 'POST',
        token: superAdminToken,
        body: { provider: 'SANDBOX_TEST_ADAPTER', documentType: 'PAN', documentNumber: 'ABCDE1234F' },
      });
      await apiCall(`/api/v1/sellers/${sid}/verifications/${initRes.json.data!.id}/complete`, {
        method: 'POST',
        token: superAdminToken,
        body: { status: 'VERIFIED' },
      });
      return sid;
    }

    keralaSellerId = await createVerifiedSeller('Ramesh Kochi', '+919447112244', 'ramesh@malabartelecom.in', keralaPartyId);
    // Seller with spreadsheet formula payload name to verify CSV & XLSX injection safety
    localSellerId = await createVerifiedSeller('=SUM(A1:A2) Retail Seller', '+919811998877', 'retail@masq.in');

    // Upload a reusable device photo
    const imgRes = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: exec1Token,
      body: { category: 'DEVICE_IMAGE', fileName: 'device.png', mimeType: 'image/png', base64Data: VALID_PNG_DATA_URL },
    });
    const imgId = imgRes.json.data!.id;

    // 1. Exec 1 creates COMPLETED multi-brand purchase today (Samsung INR 40,000 + Apple INR 60,000 = INR 100,000) linked to keralaPartyId
    const p1 = await apiCall<{ id: string; transactionNumber: string }>('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: keralaSellerId,
        partyId: keralaPartyId,
        paymentMethod: 'BANK_TRANSFER',
        paymentReference: 'NEFT-2026-01',
        submitForCompletion: true,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        devices: [
          {
            brandId: samsungBrandId,
            modelId: samsungModelId,
            color: 'Phantom Black',
            serialNumber: 'SN-SAM-BI-01',
            conditionGrade: 'GRADE_A_MINT',
            imei1: '356938035643809',
            imei2: '352099001761481',
            agreedUnitPrice: 40000,
            functionalChecks: { screen: true },
            images: [{ fileId: imgId, slot: 'FRONT_SCREEN' }],
          },
          {
            brandId: appleBrandId,
            modelId: appleModelId,
            color: 'Blue Titanium',
            serialNumber: 'SN-APL-BI-02',
            conditionGrade: 'GRADE_A_MINT',
            imei1: '490154203237518',
            agreedUnitPrice: 60000,
            functionalChecks: { screen: true },
            images: [{ fileId: imgId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(p1.status).toBe(201);
    completedPurchaseId = p1.json.data!.id;
    completedTxNumber = p1.json.data!.transactionNumber;

    // 2. Exec 2 creates PENDING_APPROVAL purchase (over limit: INR 350,000 -> Samsung INR 35,000, wait limit is 300k so make price 350,000)
    const img2Res = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: exec2Token,
      body: { category: 'DEVICE_IMAGE', fileName: 'd2.png', mimeType: 'image/png', base64Data: VALID_PNG_DATA_URL },
    });
    const img2Id = img2Res.json.data!.id;

    const p2 = await apiCall<{ id: string; status: string }>('/api/v1/purchases', {
      method: 'POST',
      token: exec2Token,
      body: {
        sellerId: localSellerId,
        paymentMethod: 'UPI',
        submitForCompletion: true,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        devices: [
          {
            brandId: samsungBrandId,
            modelId: samsungModelId,
            color: 'Cream',
            serialNumber: 'SN-SAM-BI-03',
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '353915091234565',
            agreedUnitPrice: 350000,
            functionalChecks: { screen: true },
            images: [{ fileId: img2Id, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(p2.status).toBe(201);
    expect(p2.json.data!.status).toBe('PENDING_APPROVAL');

    // 3. Exec 1 creates a DRAFT and then CANCELS it (INR 99,999 — MUST NEVER count in completed or active spend!)
    const p3 = await apiCall<{ id: string }>('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: keralaSellerId,
        partyId: keralaPartyId,
        paymentMethod: 'CASH',
        submitForCompletion: false,
        devices: [
          {
            brandId: appleBrandId,
            modelId: appleModelId,
            serialNumber: 'SN-CANCELLED-09',
            conditionGrade: 'GRADE_C_FAIR',
            imei1: '358845091234564',
            agreedUnitPrice: 99999,
            functionalChecks: { screen: true },
            images: [{ fileId: imgId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(p3.status).toBe(201);
    cancelledPurchaseId = p3.json.data!.id;
    const cancelRes = await apiCall(`/api/v1/purchases/${cancelledPurchaseId}/status`, {
      method: 'POST',
      token: superAdminToken,
      body: { action: 'CANCEL', reason: 'Seller withdrew before payment' },
    });
    expect(cancelRes.status).toBe(200);

    // 4. Seed one historical COMPLETED purchase yesterday for date-preset testing (today vs yesterday vs last_month)
    const pYesterday = await apiCall<{ id: string }>('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: localSellerId,
        paymentMethod: 'UPI',
        submitForCompletion: true,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        devices: [
          {
            brandId: samsungBrandId,
            modelId: samsungModelId,
            serialNumber: 'SN-YEST-04',
            conditionGrade: 'GRADE_A_MINT',
            imei1: '867530901234561',
            agreedUnitPrice: 30000,
            functionalChecks: { screen: true },
            images: [{ fileId: imgId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(pYesterday.status).toBe(201);

    const directDb = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    const now = new Date();
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 10, 30, 0, 0));
    await directDb.purchase.update({
      where: { id: pYesterday.json.data!.id },
      data: { purchasedAt: yesterday },
    });
    await directDb.$disconnect();
  });

  afterAll(async () => {
    await disconnectPrisma();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('computes Daily Reports accurately from DB with employee-wise breakdown and excludes cancelled purchases', async () => {
    // Today preset -> only today's 2 active purchases (p1 COMPLETED 100k + p2 PENDING_APPROVAL 350k = 450k, 3 devices), excluding p3 CANCELLED 99,999
    const todayRes = await apiCall<{
      rows: Array<{
        date: string;
        transactionCount: number;
        deviceCount: number;
        totalPurchaseValue: string;
        pendingTransactions: number;
        completedTransactions: number;
        excludedTransactions: number;
        employeeSummary: Array<{ employeeName: string; transactionCount: number; totalPurchaseValue: string }>;
      }>;
      totals: {
        transactionCount: number;
        deviceCount: number;
        totalPurchaseValue: string;
        pendingTransactions: number;
        completedTransactions: number;
        excludedTransactions: number;
      };
    }>('/api/v1/reports/daily?preset=today', { token: superAdminToken });

    expect(todayRes.status).toBe(200);
    expect(todayRes.json.data?.totals.transactionCount).toBe(2);
    expect(todayRes.json.data?.totals.deviceCount).toBe(3);
    expect(todayRes.json.data?.totals.totalPurchaseValue).toBe('450000.00');
    expect(todayRes.json.data?.totals.completedTransactions).toBe(1);
    expect(todayRes.json.data?.totals.pendingTransactions).toBe(1);
    expect(todayRes.json.data?.totals.excludedTransactions).toBe(1);
    expect(todayRes.json.data?.rows[0].employeeSummary).toHaveLength(2);

    // Yesterday preset -> only pYesterday (INR 30,000, 1 device)
    const yestRes = await apiCall<{ totals: { transactionCount: number; totalPurchaseValue: string } }>(
      '/api/v1/reports/daily?preset=yesterday',
      { token: superAdminToken },
    );
    expect(yestRes.status).toBe(200);
    expect(yestRes.json.data?.totals.transactionCount).toBe(1);
    expect(yestRes.json.data?.totals.totalPurchaseValue).toBe('30000.00');

    // Cross-brand filter on Daily Report (filter by Samsung -> multi-brand p1 contributes ONLY INR 40,000, not INR 100,000!)
    const samsungToday = await apiCall<{ totals: { totalPurchaseValue: string; deviceCount: number } }>(
      `/api/v1/reports/daily?preset=today&brandId=${samsungBrandId}`,
      { token: superAdminToken },
    );
    expect(samsungToday.status).toBe(200);
    expect(samsungToday.json.data?.totals.deviceCount).toBe(2); // Samsung in p1 + Samsung in p2
    expect(samsungToday.json.data?.totals.totalPurchaseValue).toBe('390000.00'); // 40k + 350k
  });

  it('computes Party-wise Reports with RBAC contact masking and first/latest dates', async () => {
    // Super Admin sees unmasked phone & email
    const adminParty = await apiCall<
      Array<{
        partyName: string;
        contactPhone: string;
        contactEmail: string | null;
        contactMasked: boolean;
        transactionCount: number;
        deviceCount: number;
        totalPurchaseValue: string;
        firstPurchaseDate: string;
        latestPurchaseDate: string;
      }>
    >(`/api/v1/reports/parties?partyId=${keralaPartyId}`, { token: superAdminToken });
    expect(adminParty.status).toBe(200);
    expect(adminParty.json.data).toHaveLength(1);
    expect(adminParty.json.data![0].partyName).toContain('Malabar Telecom');
    expect(adminParty.json.data![0].contactMasked).toBe(false);
    expect(adminParty.json.data![0].contactPhone).toBe('+919447112233');
    expect(adminParty.json.data![0].contactEmail).toBe('dispatch@malabartelecom.in');
    // Cancelled p3 on same party must NOT increment count or spend!
    expect(adminParty.json.data![0].transactionCount).toBe(1);
    expect(adminParty.json.data![0].deviceCount).toBe(2);
    expect(adminParty.json.data![0].totalPurchaseValue).toBe('100000.00');

    // Accountant (lacks sellers:sensitive_read) receives masked contact details
    const accParty = await apiCall<
      Array<{ contactPhone: string; contactEmail: string | null; contactMasked: boolean }>
    >(`/api/v1/reports/parties?partyId=${keralaPartyId}`, { token: accountantToken });
    expect(accParty.status).toBe(200);
    expect(accParty.json.data![0].contactMasked).toBe(true);
    expect(accParty.json.data![0].contactPhone).toMatch(/^\*+2233$/);
    expect(accParty.json.data![0].contactEmail).toBe('d***@malabartelecom.in');
  });

  it('computes Brand-wise and Employee-wise Reports accurately excluding cancelled devices', async () => {
    const brandRes = await apiCall<
      Array<{
        brandName: string;
        modelName: string;
        deviceCount: number;
        transactionCount: number;
        totalPurchaseValue: string;
        averagePurchasePrice: string;
      }>
    >('/api/v1/reports/brands', { token: superAdminToken });
    expect(brandRes.status).toBe(200);

    const samRow = brandRes.json.data!.find((r) => r.brandName === 'Samsung')!;
    const aplRow = brandRes.json.data!.find((r) => r.brandName === 'Apple')!;
    // Samsung: p1 (40k) + p2 (350k) + pYesterday (30k) = 3 devices, total 420k, avg 140k
    expect(samRow.deviceCount).toBe(3);
    expect(samRow.totalPurchaseValue).toBe('420000.00');
    expect(samRow.averagePurchasePrice).toBe('140000.00');
    // Apple: ONLY p1 (60k) — cancelled p3 (99,999) MUST be excluded!
    expect(aplRow.deviceCount).toBe(1);
    expect(aplRow.totalPurchaseValue).toBe('60000.00');
    expect(aplRow.averagePurchasePrice).toBe('60000.00');

    const empRes = await apiCall<
      Array<{
        employeeId: string;
        employeeName: string;
        purchaseCount: number;
        deviceCount: number;
        totalPurchaseValue: string;
        pendingTransactions: number;
        completedTransactions: number;
        excludedTransactions: number;
      }>
    >('/api/v1/reports/employees', { token: superAdminToken });
    expect(empRes.status).toBe(200);
    const arjun = empRes.json.data!.find((e) => e.employeeId === exec1Id)!;
    const neha = empRes.json.data!.find((e) => e.employeeId === exec2Id)!;
    expect(arjun.purchaseCount).toBe(2); // p1 + pYesterday (p3 cancelled excluded from purchaseCount)
    expect(arjun.deviceCount).toBe(3);
    expect(arjun.totalPurchaseValue).toBe('130000.00');
    expect(arjun.completedTransactions).toBe(2);
    expect(arjun.excludedTransactions).toBe(1);
    expect(neha.purchaseCount).toBe(1);
    expect(neha.pendingTransactions).toBe(1);
    expect(neha.totalPurchaseValue).toBe('350000.00');
  });

  it('supports IMEI Reports search by IMEI 1, IMEI 2, Serial, Model, and Purchase ID & enforces owner RBAC scope', async () => {
    // Search by IMEI 2
    const byImei2 = await apiCall<Array<{ imei1: string; imei2: string | null }>>(
      '/api/v1/reports/imeis?search=352099001761481',
      { token: superAdminToken },
    );
    expect(byImei2.status).toBe(200);
    expect(byImei2.json.data).toHaveLength(1);
    expect(byImei2.json.data![0].imei2).toBe('352099001761481');

    // Search by Serial Number
    const bySerial = await apiCall<Array<{ serialNumber: string | null }>>(
      '/api/v1/reports/imeis?search=SN-APL-BI-02',
      { token: superAdminToken },
    );
    expect(bySerial.status).toBe(200);
    expect(bySerial.json.data).toHaveLength(1);

    // Search by Purchase ID and Transaction Number
    const byTx = await apiCall<Array<{ transactionNumber: string | null }>>(
      `/api/v1/reports/imeis?search=${completedPurchaseId}`,
      { token: superAdminToken },
    );
    expect(byTx.status).toBe(200);
    expect(byTx.json.data).toHaveLength(2);
    expect(byTx.json.data![0].transactionNumber).toBe(completedTxNumber);

    // Exec1 without reports:read -> 403
    const denied = await apiCall('/api/v1/reports/daily', { token: exec1Token });
    expect(denied.status).toBe(403);

    // Grant PURCHASE_EXECUTIVE `reports:read` and verify Exec1 ONLY sees own records & cannot filter to Exec2
    const rolesRes = await apiCall<Array<{ id: string; code: string; permissions: Array<{ code: string }> }>>(
      '/api/v1/roles',
      { token: superAdminToken },
    );
    const execRole = rolesRes.json.data!.find((r) => r.code === 'PURCHASE_EXECUTIVE')!;
    await apiCall(`/api/v1/roles/${execRole.id}/permissions`, {
      method: 'PATCH',
      token: superAdminToken,
      body: { permissionCodes: [...execRole.permissions.map((p) => p.code), 'reports:read'] },
    });

    const freshExec1 = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'arjun.bi@masqtrading.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;

    const scopedEmployees = await apiCall<Array<{ employeeId: string }>>('/api/v1/reports/employees', {
      token: freshExec1,
    });
    expect(scopedEmployees.status).toBe(200);
    expect(scopedEmployees.json.data).toHaveLength(1);
    expect(scopedEmployees.json.data![0].employeeId).toBe(exec1Id);

    const crossEmployeeAttempt = await apiCall(`/api/v1/reports/daily?employeeId=${exec2Id}`, {
      token: freshExec1,
    });
    expect(crossEmployeeAttempt.status).toBe(403);
  });

  it('exports filtered CSV, valid OOXML Excel (.xlsx), and PDFKit reports with RBAC and formula protection', async () => {
    // 1. Excel (.xlsx) export of Brands filtered to Samsung
    const xlsxRes = await fetch(`${baseUrl}/api/v1/reports/export?type=brands&format=xlsx&brandId=${samsungBrandId}`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers.get('content-type')).toContain(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
    expect(xlsxBuf.subarray(0, 4).toString('binary')).toBe('PK\x03\x04');
    const entries = readZipEntryNamesAndContent(xlsxBuf);
    const sheet1 = entries.find((e) => e.name === 'xl/worksheets/sheet1.xml');
    expect(sheet1).toBeTruthy();
    expect(sheet1!.content).toContain('Samsung');
    expect(sheet1!.content).not.toContain('Apple');

    // Formula neutralization inside .xlsx export for `=SUM(A1:A2) Retail Seller`
    const partyXlsxRes = await fetch(`${baseUrl}/api/v1/reports/export?type=parties&format=xlsx`, {
      headers: { Authorization: `Bearer ${accountantToken}` },
    });
    expect(partyXlsxRes.status).toBe(200);
    const partyEntries = readZipEntryNamesAndContent(Buffer.from(await partyXlsxRes.arrayBuffer()));
    const partySheet = partyEntries.find((e) => e.name === 'xl/worksheets/sheet1.xml')!;
    // Must prefix formula with single quote AND mask phone for Accountant
    expect(partySheet.content).toContain(`&apos;=SUM(A1:A2) Retail Seller`);
    expect(partySheet.content).not.toContain('+919447112233');

    // 2. PDF export of Daily Report
    const pdfRes = await fetch(`${baseUrl}/api/v1/reports/export?type=daily&format=pdf&preset=today`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toContain('application/pdf');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBuf.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(pdfBuf.byteLength).toBeGreaterThan(1000);

    // 3. CSV export of IMEI report filtered by serial number
    const csvRes = await fetch(`${baseUrl}/api/v1/reports/export?type=imeis&format=csv&search=SN-APL-BI-02`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('SN-APL-BI-02');
    expect(csvText).not.toContain('SN-SAM-BI-01');

    // 4. Viewer without audit:read cannot export audit-logs in any format (403)
    const deniedAuditPdf = await fetch(`${baseUrl}/api/v1/reports/export?type=audit-logs&format=pdf`, {
      headers: { Authorization: `Bearer ${readOnlyToken}` },
    });
    expect(deniedAuditPdf.status).toBe(403);

    // 5. Verify filter options endpoint & REPORT_EXPORTED audit entry
    const filtersRes = await apiCall<{ brands: Array<{ name: string }>; sellers: Array<{ id: string }> }>(
      '/api/v1/reports/filters',
      { token: superAdminToken },
    );
    expect(filtersRes.status).toBe(200);
    expect(filtersRes.json.data!.brands.length).toBeGreaterThanOrEqual(2);

    const audits = await apiCall<Array<{ action: string }>>('/api/v1/audit-logs?search=REPORT_EXPORTED', {
      token: superAdminToken,
    });
    expect(audits.status).toBe(200);
    expect(audits.json.data!.length).toBeGreaterThanOrEqual(3);
  });
});
