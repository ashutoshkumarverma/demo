import crypto from 'node:crypto';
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

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-terms-receipts.db');
const testDbUrl = 'file:./test-terms-receipts.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-terms-receipts-vault');

// Minimal valid 1x1 PNG binary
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

describe('Phase 08 — Terms Versioning, Seller Signature Acceptance, Immutable PDF Receipts & Verification', () => {
  let adminToken = '';
  let execToken = '';
  let brandId = '';
  let modelId = '';
  let sellerId = '';
  let photoId = '';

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

    const boot = await apiCall<{ accessToken: string }>('/api/v1/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        fullName: 'Terms Admin',
        email: 'termsadmin@masqtrading.test',
        phone: '+919600000001',
        password: 'AdminPassword123',
      },
    });
    adminToken = boot.json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Field Buyer',
        email: 'fieldbuyer@masqtrading.test',
        phone: '+919600000002',
        password: 'BuyerPassword123',
        maxPurchaseLimit: 75000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    execToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'fieldbuyer@masqtrading.test', password: 'BuyerPassword123' },
      })
    ).json.data!.accessToken;

    const sellerRes = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: execToken,
      body: {
        sellerType: 'INDIVIDUAL',
        fullName: 'Kavita Rao',
        primaryPhone: '+919844455566',
        address: { line1: '45 Residency Rd', city: 'Bengaluru', state: 'Karnataka', postalCode: '560025' },
      },
    });
    sellerId = sellerRes.json.data!.id;

    // Verify seller KYC cleanly so purchases can complete
    const consent = await apiCall<{ id: string }>(`/api/v1/sellers/${sellerId}/verifications/consent`, {
      method: 'POST',
      token: execToken,
      body: { purpose: 'SELLER_IDENTITY_KYC', consentText: 'Seller consents to KYC verification.', consentAccepted: true },
    });
    const kyc = await apiCall<{ id: string }>(`/api/v1/sellers/${sellerId}/verifications/initiate`, {
      method: 'POST',
      token: execToken,
      body: { consentId: consent.json.data!.id, provider: 'SANDBOX_TEST_ADAPTER', documentType: 'AADHAAR_MASKED_LAST4', maskedLastFour: '7788' },
    });
    await apiCall(`/api/v1/sellers/${sellerId}/verifications/${kyc.json.data!.id}/complete`, {
      method: 'POST',
      token: adminToken,
      body: { mode: 'admin_review', outcome: 'VERIFIED' },
    });

    const photo = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: execToken,
      body: { category: 'DEVICE_IMAGE', fileName: 's24.png', mimeType: 'image/png', base64Data: VALID_PNG_BASE64 },
    });
    photoId = photo.json.data!.id;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('enforces immutable published/accepted Terms versions, blocks employee-only checkboxes, requires seller signature, generates verified PDF receipts, and tracks void/reissue lineage', async () => {
    // 1. Upload logo and customise Purchase Receipt letterhead template
    const logoUpload = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: adminToken,
      body: { category: 'COMPANY_LOGO', fileName: 'masq-logo.png', mimeType: 'image/png', base64Data: VALID_PNG_BASE64 },
    });
    expect(logoUpload.status).toBe(201);

    const tplList = await apiCall<Array<{ id: string; templateType: string }>>('/api/v1/documents/templates', {
      token: adminToken,
    });
    const receiptTpl = tplList.json.data!.find((t) => t.templateType === 'PURCHASE_RECEIPT')!;
    const tplPatch = await apiCall(`/api/v1/documents/templates/${receiptTpl.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        companyName: 'MAS Q TRADING PVT LTD',
        addressLine: '101 Commercial Street, Bengaluru 560001',
        taxNumber: '29AABCM1234F1Z5',
        logoFileId: logoUpload.json.data!.id,
      },
    });
    expect(tplPatch.status).toBe(200);

    // 2. Terms management: Purchase Executive blocked (403); Admin creates Draft -> Edits Draft -> Publishes -> Locked (409)
    const execTermsAttempt = await apiCall('/api/v1/terms', {
      method: 'POST',
      token: execToken,
      body: { versionCode: 'v9.9', title: 'Unauthorized', content: 'Unauthorized terms update attempt by staff.' },
    });
    expect(execTermsAttempt.status).toBe(403);

    const draftTerms = await apiCall<{ id: string; status: string }>('/api/v1/terms', {
      method: 'POST',
      token: adminToken,
      body: {
        versionCode: 'v2.0',
        title: 'MAS Q TRADING Standard Purchase Agreement v2.0',
        content:
          'Clause 1: Seller confirms sole legal ownership and lock-free status of device(s).\nClause 2: Handwritten signature confirms direct seller acceptance.',
        requiresSellerSignature: true,
        publishImmediately: false,
      },
    });
    expect(draftTerms.status).toBe(201);
    expect(draftTerms.json.data?.status).toBe('DRAFT');
    const v2Id = draftTerms.json.data!.id;

    const editDraft = await apiCall<{ title: string }>(`/api/v1/terms/${v2Id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { title: 'MAS Q TRADING Binding Purchase Agreement v2.0' },
    });
    expect(editDraft.status).toBe(200);

    const publishV2 = await apiCall<{ status: string; isActive: boolean }>(`/api/v1/terms/${v2Id}/publish`, {
      method: 'POST',
      token: adminToken,
      body: { activateImmediately: true },
    });
    expect(publishV2.status).toBe(200);
    expect(publishV2.json.data?.status).toBe('PUBLISHED');
    expect(publishV2.json.data?.isActive).toBe(true);

    const editPublishedAttempt = await apiCall(`/api/v1/terms/${v2Id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { content: 'Silently tampering published agreement text' },
    });
    expect(editPublishedAttempt.status).toBe(409);
    expect(editPublishedAttempt.json.error?.code).toBe('TERMS_VERSION_LOCKED');

    // 3. Employee-only checkbox rejected (400) and missing signature under v2.0 rejected (400)
    const baseDevice = {
      brandId,
      modelId,
      color: 'Cobalt Violet',
      serialNumber: 'SN-S24-8899',
      conditionGrade: 'GRADE_A_MINT',
      imei1: '356938035643809',
      imei2: '356938035643817',
      agreedUnitPrice: 41500,
      images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
    };

    const empOnlyCheckbox = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'UPI',
        paymentReference: 'UTR20261206',
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: false,
        acceptanceMode: 'EMPLOYEE_CHECKBOX_ONLY',
        acceptedByName: 'Kavita Rao',
        submitMode: 'SUBMIT',
        devices: [baseDevice],
      },
    });
    expect(empOnlyCheckbox.status).toBe(400);
    expect(empOnlyCheckbox.json.error?.code).toBe('SELLER_PERSONAL_ACCEPTANCE_REQUIRED');

    const missingSig = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'UPI',
        paymentReference: 'UTR20261206',
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Kavita Rao',
        submitMode: 'SUBMIT',
        devices: [baseDevice],
      },
    });
    expect(missingSig.status).toBe(400);
    expect(missingSig.json.error?.code).toBe('SELLER_SIGNATURE_REQUIRED');

    // 4. Complete purchase with Seller Signature PNG -> Automatically generates official PDF Receipt v1
    const completedRes = await apiCall<{
      id: string;
      transactionNumber: string;
      status: string;
      termsAcceptance: { versionCode: string; acceptanceMode: string; signatureContentUrl: string | null };
      receipts: Array<{
        id: string;
        receiptNumber: string;
        verificationCode: string;
        version: number;
        status: string;
        pdfSha256Checksum: string;
        contentUrl: string;
      }>;
    }>('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'UPI',
        paymentReference: 'UTR20261206',
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Kavita Rao',
        employeeConfirmationNote: 'Seller read full clauses on tablet and signed',
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        submitMode: 'SUBMIT',
        devices: [baseDevice],
      },
    });
    expect(completedRes.status).toBe(201);
    expect(completedRes.json.data?.status).toBe('COMPLETED');
    expect(completedRes.json.data?.termsAcceptance.versionCode).toBe('v2.0');
    expect(completedRes.json.data?.termsAcceptance.acceptanceMode).toBe('SELLER_SIGNATURE_CAPTURED');
    expect(completedRes.json.data?.termsAcceptance.signatureContentUrl).toBeTruthy();
    expect(completedRes.json.data?.receipts).toHaveLength(1);

    const purchaseId = completedRes.json.data!.id;
    const receiptV1 = completedRes.json.data!.receipts[0];
    expect(receiptV1.version).toBe(1);
    expect(receiptV1.status).toBe('ISSUED');

    // 5. Verify PDF binary header & checksum, unauth protection, search, verify lookup, and immutable reprint
    const unauthPdf = await fetch(`${baseUrl}${receiptV1.contentUrl}`);
    expect(unauthPdf.status).toBe(401);

    const authPdf = await fetch(`${baseUrl}${receiptV1.contentUrl}`, {
      headers: { Authorization: `Bearer ${execToken}` },
    });
    expect(authPdf.status).toBe(200);
    expect(authPdf.headers.get('content-type')).toBe('application/pdf');
    const pdfBytes = Buffer.from(await authPdf.arrayBuffer());
    expect(pdfBytes.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(crypto.createHash('sha256').update(pdfBytes).digest('hex')).toBe(receiptV1.pdfSha256Checksum);

    const verifyV1 = await apiCall<{ valid: boolean; checksumVerified: boolean }>(
      `/api/v1/receipts/verify?ref=${encodeURIComponent(receiptV1.verificationCode)}`,
      { token: execToken },
    );
    expect(verifyV1.status).toBe(200);
    expect(verifyV1.json.data?.valid).toBe(true);
    expect(verifyV1.json.data?.checksumVerified).toBe(true);

    const searchByImei = await apiCall<Array<{ id: string }>>('/api/v1/receipts?search=356938035643809', {
      token: execToken,
    });
    expect(searchByImei.status).toBe(200);
    expect(searchByImei.json.data?.some((r) => r.id === receiptV1.id)).toBe(true);

    const reprintRes = await apiCall<{ reprintCount: number; pdfSha256Checksum: string }>(
      `/api/v1/receipts/${receiptV1.id}/reprint`,
      { method: 'POST', token: execToken },
    );
    expect(reprintRes.status).toBe(200);
    expect(reprintRes.json.data?.reprintCount).toBe(1);
    expect(reprintRes.json.data?.pdfSha256Checksum).toBe(receiptV1.pdfSha256Checksum);

    // Calling POST /purchases/:id/receipts returns existing receipt without overwriting
    const idempotentIssue = await apiCall<{ id: string; pdfSha256Checksum: string }>(
      `/api/v1/purchases/${purchaseId}/receipts`,
      { method: 'POST', token: execToken },
    );
    expect(idempotentIssue.json.data?.id).toBe(receiptV1.id);
    expect(idempotentIssue.json.data?.pdfSha256Checksum).toBe(receiptV1.pdfSha256Checksum);

    // Acceptance records endpoint shows the recorded acceptance under v2.0
    const acceptancesList = await apiCall<Array<{ purchaseId: string; versionCode: string }>>(
      `/api/v1/terms/${v2Id}/acceptances`,
      { token: adminToken },
    );
    expect(acceptancesList.status).toBe(200);
    expect(acceptancesList.json.data?.some((a) => a.purchaseId === purchaseId && a.versionCode === 'v2.0')).toBe(true);

    // 6. Controlled correction voids original Receipt v1 (preserving its PDF) and reissues v2 upon completion
    const correctionDraft = await apiCall<{ id: string }>(`/api/v1/purchases/${purchaseId}/correct`, {
      method: 'POST',
      token: adminToken,
      body: { correctionReason: 'Fix seller payout reference and capture re-signed receipt' },
    });
    expect(correctionDraft.status).toBe(201);
    const replacementId = correctionDraft.json.data!.id;

    // Original v1 verification now shows invalid/VOIDED while PDF file remains intact
    const verifyV1AfterVoid = await apiCall<{ valid: boolean; checksumVerified: boolean; receipt: { status: string } }>(
      `/api/v1/receipts/verify?ref=${encodeURIComponent(receiptV1.verificationCode)}`,
      { token: adminToken },
    );
    expect(verifyV1AfterVoid.json.data?.valid).toBe(false);
    expect(verifyV1AfterVoid.json.data?.checksumVerified).toBe(true);
    expect(verifyV1AfterVoid.json.data?.receipt.status).toBe('VOIDED');

    // Accept agreement & sign on replacement draft -> Complete -> Auto-issues v2 CORRECTION_REISSUE
    const acceptReplacement = await apiCall(`/api/v1/purchases/${replacementId}/agreement/accept`, {
      method: 'POST',
      token: adminToken,
      body: {
        acceptedByName: 'Kavita Rao',
        sellerReviewedCompleteText: true,
        sellerSignatureBase64: VALID_PNG_DATA_URL,
      },
    });
    expect(acceptReplacement.status).toBe(200);

    await apiCall(`/api/v1/purchases/${replacementId}`, {
      method: 'PATCH',
      token: adminToken,
      body: { declarationConfirmed: true, paymentReference: 'UTR20261206-REV' },
    });

    const completedReplacement = await apiCall<{
      status: string;
      receipts: Array<{
        version: number;
        issueType: string;
        reissueOfReceiptNumber: string | null;
        verificationCode: string;
      }>;
    }>(`/api/v1/purchases/${replacementId}/status`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'APPROVE', reason: 'Corrected payment ref verified' },
    });
    expect(completedReplacement.status).toBe(200);
    expect(completedReplacement.json.data?.status).toBe('COMPLETED');
    expect(completedReplacement.json.data?.receipts).toHaveLength(1);
    expect(completedReplacement.json.data?.receipts[0].version).toBe(2);
    expect(completedReplacement.json.data?.receipts[0].issueType).toBe('CORRECTION_REISSUE');
    expect(completedReplacement.json.data?.receipts[0].reissueOfReceiptNumber).toBe(receiptV1.receiptNumber);
  });
});
