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

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-purchases.db');
const testDbUrl = 'file:./test-purchases.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-purchases-vault');

// Minimal valid 1x1 PNG binary
const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]).toString('base64');

let server: http.Server;
let baseUrl = '';

async function apiCall<T>(
  route: string,
  options?: { method?: string; token?: string; body?: unknown },
): Promise<{ status: number; json: { success: boolean; data?: T; error?: { code: string; message: string } } }> {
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

describe('Phase 07 — Purchase Management, Multi-Device Transactions, Photo Vault & Controlled Correction', () => {
  let adminToken = '';
  let execToken = '';
  let readOnlyToken = '';
  let brandId = '';
  let modelId = '';
  let sellerId = '';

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

    const apple = await seedClient.brand.findUniqueOrThrow({ where: { slug: 'apple' } });
    const iphone = await seedClient.deviceModel.findFirstOrThrow({ where: { brandId: apple.id } });
    brandId = apple.id;
    modelId = iphone.id;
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
        fullName: 'Purchase Admin',
        email: 'puradmin@masqtrading.test',
        phone: '+919700000001',
        password: 'AdminPassword123',
      },
    });
    adminToken = boot.json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Buyer Exec',
        email: 'buyerexec@masqtrading.test',
        phone: '+919700000002',
        password: 'ExecPassword123',
        maxPurchaseLimit: 50000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    execToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'buyerexec@masqtrading.test', password: 'ExecPassword123' },
      })
    ).json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Read Only Viewer',
        email: 'viewer@masqtrading.test',
        phone: '+919700000003',
        password: 'ViewerPassword123',
        roleCodes: ['READ_ONLY_STAFF'],
      },
    });
    readOnlyToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'viewer@masqtrading.test', password: 'ViewerPassword123' },
      })
    ).json.data!.accessToken;

    const sellerRes = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: execToken,
      body: {
        sellerType: 'INDIVIDUAL',
        fullName: 'Arjun Verma',
        primaryPhone: '+919822233344',
        address: { line1: '21 MG Road', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001' },
      },
    });
    sellerId = sellerRes.json.data!.id;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('validates photo uploads, blocks incomplete/unauthorised submissions, executes multi-device atomic transactions with idempotency, enforces KYC/approval gates, and supports controlled corrections', async () => {
    // 1. Magic-byte signature check rejects spoofed PNG
    const spoofedUpload = await apiCall('/api/v1/documents/upload', {
      method: 'POST',
      token: execToken,
      body: {
        category: 'DEVICE_IMAGE',
        fileName: 'evil.png',
        mimeType: 'image/png',
        base64Data: Buffer.from('<script>alert(1)</script>').toString('base64'),
      },
    });
    expect(spoofedUpload.status).toBe(400);
    expect(spoofedUpload.json.error?.code).toBe('INVALID_FILE_SIGNATURE');

    // 2. Valid PNG upload succeeds and streams only to authenticated callers
    const validUpload = await apiCall<{ id: string; contentUrl: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: execToken,
      body: {
        category: 'DEVICE_IMAGE',
        fileName: 'iphone-front.png',
        mimeType: 'image/png',
        base64Data: VALID_PNG_BASE64,
      },
    });
    expect(validUpload.status).toBe(201);
    const photoId = validUpload.json.data!.id;

    const unauthBlob = await fetch(`${baseUrl}${validUpload.json.data!.contentUrl}`);
    expect(unauthBlob.status).toBe(401);

    const authBlob = await fetch(`${baseUrl}${validUpload.json.data!.contentUrl}`, {
      headers: { Authorization: `Bearer ${execToken}` },
    });
    expect(authBlob.status).toBe(200);
    expect(authBlob.headers.get('content-type')).toBe('image/png');

    // 3. Unauthorised adjustment by PURCHASE_EXECUTIVE rejected with 403
    const badAdj = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'CASH',
        adjustmentAmount: -500,
        adjustmentReason: 'Unauthorized discount',
        submitMode: 'SAVE_DRAFT',
        devices: [
          {
            brandId,
            modelId,
            conditionGrade: 'GRADE_A_MINT',
            imei1: '356938035643809',
            agreedUnitPrice: 30000,
            images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(badAdj.status).toBe(403);

    // 4. Intra-purchase duplicate IMEI rejected
    const intraDup = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'CASH',
        submitMode: 'SAVE_DRAFT',
        devices: [
          { brandId, modelId, conditionGrade: 'GRADE_A_MINT', imei1: '356938035643809', agreedUnitPrice: 25000, images: [] },
          { brandId, modelId, conditionGrade: 'GRADE_B_GOOD', imei1: '356938035643809', agreedUnitPrice: 22000, images: [] },
        ],
      },
    });
    expect(intraDup.status).toBe(400);
    expect(intraDup.json.error?.code).toBe('INTRA_PURCHASE_DUPLICATE');

    // 5. Submit without mandatory photos blocked
    const noPhotoSubmit = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'CASH',
        declarationConfirmed: true,
        termsAccepted: true,
        submitMode: 'SUBMIT',
        devices: [
          { brandId, modelId, conditionGrade: 'GRADE_A_MINT', imei1: '356938035643809', agreedUnitPrice: 30000, images: [] },
        ],
      },
    });
    expect(noPhotoSubmit.status).toBe(400);
    expect(noPhotoSubmit.json.error?.code).toBe('MANDATORY_DEVICE_PHOTOS_MISSING');

    // 6. Multi-device purchase submitted while Seller KYC is NOT_STARTED -> PENDING_VERIFICATION + Idempotency check
    const idempKey = 'idem_test_purchase_001';
    const multiPayload = {
      idempotencyKey: idempKey,
      sellerId,
      paymentMethod: 'UPI',
      paymentReference: 'UPI99887766',
      declarationConfirmed: true,
      termsAccepted: true,
      acceptedByName: 'Arjun Verma',
      submitMode: 'SUBMIT',
      devices: [
        {
          brandId,
          modelId,
          color: 'Midnight',
          serialNumber: 'SN-DEV-01',
          conditionGrade: 'GRADE_A_MINT',
          imei1: '356938035643809',
          imei2: '356938035643817',
          agreedUnitPrice: 32000,
          images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
        },
        {
          brandId,
          modelId,
          color: 'Starlight',
          serialNumber: 'SN-DEV-02',
          conditionGrade: 'GRADE_B_GOOD',
          imei1: '356938035643825',
          agreedUnitPrice: 28000,
          images: [{ fileId: photoId, slot: 'BACK_PANEL' }],
        },
      ],
    };

    const createdRes = await apiCall<{ id: string; transactionNumber: string; status: string; totalAmount: string; items: unknown[] }>(
      '/api/v1/purchases',
      { method: 'POST', token: execToken, body: multiPayload },
    );
    expect(createdRes.status).toBe(201);
    expect(createdRes.json.data?.status).toBe('PENDING_VERIFICATION');
    expect(createdRes.json.data?.totalAmount).toBe('60000.00');
    expect(createdRes.json.data?.items).toHaveLength(2);
    const purchaseId = createdRes.json.data!.id;

    // Duplicate submission with same idempotencyKey returns existing purchase cleanly
    const replayRes = await apiCall<{ id: string; transactionNumber: string }>('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: multiPayload,
    });
    expect(replayRes.status).toBe(201);
    expect(replayRes.json.data?.id).toBe(purchaseId);

    // Trying to confirm COMPLETED before KYC verified fails
    const confirmBeforeKyc = await apiCall(`/api/v1/purchases/${purchaseId}/status`, {
      method: 'POST',
      token: execToken,
      body: { action: 'CONFIRM' },
    });
    expect(confirmBeforeKyc.status).toBe(400);
    expect(confirmBeforeKyc.json.error?.code).toBe('SELLER_KYC_NOT_VERIFIED');

    // 7. Complete Seller KYC -> Submit routes to PENDING_APPROVAL (60,000 > 50,000 limit)
    const consent = await apiCall<{ id: string }>(`/api/v1/sellers/${sellerId}/verifications/consent`, {
      method: 'POST',
      token: execToken,
      body: { purpose: 'SELLER_IDENTITY_KYC', consentText: 'Seller consents to verification check.', consentAccepted: true },
    });
    expect(consent.status).toBe(201);
    const kycInit = await apiCall<{ id: string }>(`/api/v1/sellers/${sellerId}/verifications/initiate`, {
      method: 'POST',
      token: execToken,
      body: { consentId: consent.json.data!.id, provider: 'SANDBOX_TEST_ADAPTER', documentType: 'AADHAAR_MASKED_LAST4', maskedLastFour: '1122' },
    });
    expect(kycInit.status).toBe(201);
    await apiCall(`/api/v1/sellers/${sellerId}/verifications/${kycInit.json.data!.id}/complete`, {
      method: 'POST',
      token: adminToken,
      body: { mode: 'admin_review', outcome: 'VERIFIED' },
    });

    const submitOverLimit = await apiCall<{ status: string }>(`/api/v1/purchases/${purchaseId}/status`, {
      method: 'POST',
      token: execToken,
      body: { action: 'SUBMIT' },
    });
    expect(submitOverLimit.status).toBe(200);
    expect(submitOverLimit.json.data?.status).toBe('PENDING_APPROVAL');

    // Employee cannot self-approve
    const execApproveAttempt = await apiCall(`/api/v1/purchases/${purchaseId}/status`, {
      method: 'POST',
      token: execToken,
      body: { action: 'APPROVE' },
    });
    expect(execApproveAttempt.status).toBe(403);

    // Admin approves -> COMPLETED
    const adminApprove = await apiCall<{ status: string; statusHistory: unknown[]; termsAcceptance: { versionCode: string } }>(
      `/api/v1/purchases/${purchaseId}/status`,
      { method: 'POST', token: adminToken, body: { action: 'APPROVE', reason: 'Verified and within dealer pricing' } },
    );
    expect(adminApprove.status).toBe(200);
    expect(adminApprove.json.data?.status).toBe('COMPLETED');
    expect(adminApprove.json.data?.termsAcceptance.versionCode).toBe('v1.0');
    expect(adminApprove.json.data?.statusHistory.length).toBeGreaterThanOrEqual(3);

    // 8. Completed purchase cannot be edited directly (409) & Read-Only cannot approve/correct
    const editCompleted = await apiCall(`/api/v1/purchases/${purchaseId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { remarks: 'Illegal direct tamper' },
    });
    expect(editCompleted.status).toBe(409);
    expect(editCompleted.json.error?.code).toBe('PURCHASE_IMMUTABLE');

    const readOnlyCorrect = await apiCall(`/api/v1/purchases/${purchaseId}/correct`, {
      method: 'POST',
      token: readOnlyToken,
      body: { correctionReason: 'Unauthorized correction' },
    });
    expect(readOnlyCorrect.status).toBe(403);

    // 9. Controlled correction by Admin voids original & creates linked DRAFT replacement
    const corrected = await apiCall<{
      id: string;
      status: string;
      correctionOfPurchase: { id: string; status: string };
      items: Array<{ device: { images: unknown[]; imeis: unknown[] } }>;
    }>(`/api/v1/purchases/${purchaseId}/correct`, {
      method: 'POST',
      token: adminToken,
      body: { correctionReason: 'Correct agreed unit price on device #2' },
    });
    expect(corrected.status).toBe(201);
    expect(corrected.json.data?.status).toBe('DRAFT');
    expect(corrected.json.data?.correctionOfPurchase.id).toBe(purchaseId);
    expect(corrected.json.data?.items).toHaveLength(2);
    expect(corrected.json.data?.items[0].device.images).toHaveLength(1);

    const originalAfter = await apiCall<{ status: string }>(`/api/v1/purchases/${purchaseId}`, {
      token: adminToken,
    });
    expect(originalAfter.json.data?.status).toBe('VOIDED');
  });
});
