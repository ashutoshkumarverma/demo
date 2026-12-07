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

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-e2e-integration.db');
const testDbUrl = 'file:./test-e2e-integration.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-e2e-integration-vault');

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
    error?: { code: string; message: string };
  };
  return { status: res.status, json };
}

describe('Phase 13 — End-to-End Full System Integration Lifecycle', () => {
  let adminToken = '';
  let employeeToken = '';
  let employeeId = '';
  let brandId = '';
  let modelId = '';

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
    brandId = samsung.id;
    modelId = s24.id;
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
  });

  afterAll(async () => {
    await disconnectPrisma();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('executes complete lifecycle: Bootstrap -> Employee Activation -> Seller KYC -> Purchase -> Agreement -> Approval -> Receipt PDF -> Challan PDF -> Void/Reissue -> Reports & Exports', async () => {
    // 1. Bootstrap Super Admin
    const boot = await apiCall<{ accessToken: string }>('/api/v1/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        fullName: 'MasQ Director',
        email: 'director@masqtrading.test',
        phone: '+919900110001',
        password: 'DirectorPassword123',
      },
    });
    expect(boot.status).toBe(201);
    adminToken = boot.json.data!.accessToken;

    // 2. Employee registers -> PENDING_APPROVAL -> Admin activates & updates limit
    const reg = await apiCall<{ id: string; status: string }>('/api/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Kiran Verma',
        email: 'kiran@masqtrading.test',
        phone: '+919900110002',
        password: 'KiranPassword123',
        branchName: 'Noida Sector 18',
      },
    });
    expect(reg.status).toBe(201);
    employeeId = reg.json.data!.id;

    const activate = await apiCall(`/api/v1/users/${employeeId}/status`, {
      method: 'PATCH',
      token: adminToken,
      body: { status: 'ACTIVE', reason: 'Onboarded to Noida procurement team' },
    });
    expect(activate.status).toBe(200);

    await apiCall(`/api/v1/users/${employeeId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { maxPurchaseLimit: 60000 },
    });

    // Employee logs in & rotates refresh token
    const login = await apiCall<{ accessToken: string; refreshToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: '+919900110002', password: 'KiranPassword123' },
    });
    expect(login.status).toBe(200);
    const refreshed = await apiCall<{ accessToken: string }>('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: login.json.data!.refreshToken },
    });
    expect(refreshed.status).toBe(200);
    employeeToken = refreshed.json.data!.accessToken;

    // 3. Register Inter-State Dealer Party (Kerala) + Seller + KYC Consent + Verification
    const party = await apiCall<{ id: string }>('/api/v1/parties', {
      method: 'POST',
      token: adminToken,
      body: {
        partyType: 'DEALER',
        legalName: 'Travancore Phone Exchange LLP',
        primaryPhone: '+919447556677',
        email: 'ops@travancorephones.in',
        taxNumber: '32AABCT4411D1Z9',
      },
    });
    expect(party.status).toBe(201);
    const partyId = party.json.data!.id;

    const seller = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: employeeToken,
      body: {
        sellerType: 'DEALER',
        fullName: 'Suresh Menon',
        businessName: 'Travancore Phone Exchange LLP',
        primaryPhone: '+919447556688',
        partyId,
        address: {
          line1: 'Convent Junction, Market Road',
          city: 'Ernakulam',
          state: 'Kerala',
          postalCode: '682011',
          isPrimary: true,
        },
      },
    });
    expect(seller.status).toBe(201);
    const sellerId = seller.json.data!.id;

    await apiCall(`/api/v1/sellers/${sellerId}/verifications/consent`, {
      method: 'POST',
      token: employeeToken,
      body: { purpose: 'Dealer KYC Verification', consentAccepted: true },
    });
    const kycInit = await apiCall<{ id: string }>(`/api/v1/sellers/${sellerId}/verifications/initiate`, {
      method: 'POST',
      token: employeeToken,
      body: { provider: 'SANDBOX_TEST_ADAPTER', documentType: 'GSTIN', documentNumber: '32AABCT4411D1Z9' },
    });
    expect(kycInit.status).toBe(201);
    await apiCall(`/api/v1/sellers/${sellerId}/verifications/${kycInit.json.data!.id}/complete`, {
      method: 'POST',
      token: adminToken,
      body: { status: 'VERIFIED' },
    });

    // 4. Upload device image + validate IMEI + create Draft Purchase (INR 75,000 -> exceeds 60k limit -> needs approval)
    const uploadImg = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: employeeToken,
      body: { category: 'DEVICE_IMAGE', fileName: 's24-front.png', mimeType: 'image/png', base64Data: VALID_PNG_DATA_URL },
    });
    expect(uploadImg.status).toBe(201);

    const imeiCheck = await apiCall<{ isLuhnValid: boolean; disposition: string }>('/api/v1/imei/validate', {
      method: 'POST',
      body: { imeiNumber: '356938035643809' },
    });
    expect(imeiCheck.status).toBe(200);
    expect(imeiCheck.json.data?.isLuhnValid).toBe(true);

    const draft = await apiCall<{ id: string; status: string; transactionNumber: string; items: Array<{ device: { id: string } }> }>(
      '/api/v1/purchases',
      {
        method: 'POST',
        token: employeeToken,
        body: {
          idempotencyKey: 'e2e-tx-001',
          sellerId,
          partyId,
          paymentMethod: 'BANK_TRANSFER',
          paymentReference: 'RTGS-KL-881',
          submitForCompletion: false,
          devices: [
            {
              brandId,
              modelId,
              color: 'Titanium Gray',
              serialNumber: 'E2E-SN-001',
              conditionGrade: 'GRADE_A_MINT',
              imei1: '356938035643809',
              agreedUnitPrice: 75000,
              functionalChecks: { screen: true, battery: true },
              images: [{ fileId: uploadImg.json.data!.id, slot: 'FRONT_SCREEN' }],
            },
          ],
        },
      },
    );
    expect(draft.status).toBe(201);
    const purchaseId = draft.json.data!.id;
    const deviceId = draft.json.data!.items[0].device.id;

    // 5. Capture Seller Agreement Acceptance + Signature + Employee Confirmation
    const accept = await apiCall(`/api/v1/purchases/${purchaseId}/agreement/accept`, {
      method: 'POST',
      token: employeeToken,
      body: {
        acceptedByName: 'Suresh Menon',
        sellerReviewedCompleteText: true,
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        employeeConfirmationNote: 'Seller personally signed on tablet after reading full agreement.',
      },
    });
    expect(accept.status).toBe(200);

    await apiCall(`/api/v1/purchases/${purchaseId}`, {
      method: 'PATCH',
      token: employeeToken,
      body: { declarationConfirmed: true },
    });

    // 6. Submit -> PENDING_APPROVAL -> Admin Approves -> COMPLETED -> Receipt PDF auto-generated
    const submitted = await apiCall<{ status: string }>(`/api/v1/purchases/${purchaseId}/status`, {
      method: 'POST',
      token: employeeToken,
      body: { action: 'SUBMIT' },
    });
    expect(submitted.status).toBe(200);
    expect(submitted.json.data!.status).toBe('PENDING_APPROVAL');

    const approved = await apiCall<{ status: string; receipts: Array<{ receiptNumber: string; verificationCode: string }> }>(
      `/api/v1/purchases/${purchaseId}/status`,
      {
        method: 'POST',
        token: adminToken,
        body: { action: 'APPROVE', reason: 'Approved inter-state lot' },
      },
    );
    expect(approved.status).toBe(200);
    expect(approved.json.data!.status).toBe('COMPLETED');
    expect(approved.json.data!.receipts).toHaveLength(1);

    const receiptVerify = await apiCall<{ valid: boolean; checksumVerified: boolean }>(
      `/api/v1/receipts/verify?ref=${approved.json.data!.receipts[0].verificationCode}`,
      { token: employeeToken },
    );
    expect(receiptVerify.status).toBe(200);
    expect(receiptVerify.json.data!.valid).toBe(true);
    expect(receiptVerify.json.data!.checksumVerified).toBe(true);

    // 7. Generate Inter-State Delivery Challan (Kerala -> Noida), Dispatch & Receive, Verify PDF Checksum
    const challan = await apiCall<{ id: string; challanNumber: string; verificationCode: string }>(
      '/api/v1/challans',
      {
        method: 'POST',
        token: employeeToken,
        body: {
          purpose: 'INTER_STATE_INWARD_COURIER',
          purchaseId,
          deviceIds: [deviceId],
          dispatchingPartyName: 'Travancore Phone Exchange LLP',
          fromLocation: 'Ernakulam, Kerala',
          receivingPartyName: 'Mas Q Trading Noida HQ',
          toLocation: 'Sector 63, Noida, UP',
          destinationConfirmed: true,
          transportMode: 'COURIER',
          courierName: 'BlueDart',
          trackingReference: 'BD-E2E-7712',
          handlerName: 'Courier Desk',
        },
      },
    );
    expect(challan.status).toBe(201);

    const dispatched = await apiCall<{ status: string }>(`/api/v1/challans/${challan.json.data!.id}/status`, {
      method: 'POST',
      token: employeeToken,
      body: { action: 'DISPATCH' },
    });
    expect(dispatched.status).toBe(200);
    expect(dispatched.json.data!.status).toBe('DISPATCHED');

    const received = await apiCall<{ status: string }>(`/api/v1/challans/${challan.json.data!.id}/status`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'MARK_RECEIVED' },
    });
    expect(received.status).toBe(200);
    expect(received.json.data!.status).toBe('RECEIVED');

    const verifyChallan = await apiCall<{ valid: boolean; checksumVerified: boolean }>(
      `/api/v1/challans/verify?ref=${challan.json.data!.challanNumber}`,
      { token: adminToken },
    );
    expect(verifyChallan.status).toBe(200);
    expect(verifyChallan.json.data!.valid).toBe(true);
    expect(verifyChallan.json.data!.checksumVerified).toBe(true);

    // 8. Verify Employee Dashboard & Admin Reports & Exports reflect exact INR 75,000
    const empDash = await apiCall<{ completedTransactions: number }>('/api/v1/purchases/dashboard', {
      token: employeeToken,
    });
    expect(empDash.status).toBe(200);
    expect(empDash.json.data!.completedTransactions).toBe(1);

    const dailyReport = await apiCall<{ totals: { totalPurchaseValue: string; completedTransactions: number } }>(
      '/api/v1/reports/daily?preset=today',
      { token: adminToken },
    );
    expect(dailyReport.status).toBe(200);
    expect(dailyReport.json.data!.totals.completedTransactions).toBe(1);
    expect(dailyReport.json.data!.totals.totalPurchaseValue).toBe('75000.00');

    const pdfExport = await fetch(`${baseUrl}/api/v1/reports/export?type=parties&format=pdf`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(pdfExport.status).toBe(200);
    expect(Buffer.from(await pdfExport.arrayBuffer()).subarray(0, 4).toString('ascii')).toBe('%PDF');

    // 9. Controlled Void-and-Reissue removes voided tx from active spend reports!
    const correctRes = await apiCall<{ voidedPurchaseId: string; replacementPurchase: { id: string; status: string } }>(
      `/api/v1/purchases/${purchaseId}/correct`,
      {
        method: 'POST',
        token: adminToken,
        body: { reason: 'Price adjustment required after physical QC inspection', cloneDevices: false },
      },
    );
    expect(correctRes.status).toBe(201);

    const afterVoidDaily = await apiCall<{ totals: { totalPurchaseValue: string; excludedTransactions: number } }>(
      '/api/v1/reports/daily?preset=today',
      { token: adminToken },
    );
    expect(afterVoidDaily.status).toBe(200);
    expect(afterVoidDaily.json.data!.totals.excludedTransactions).toBe(1);
    expect(afterVoidDaily.json.data!.totals.totalPurchaseValue).toBe('0.00');
  });
});
