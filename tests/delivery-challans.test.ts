import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import express from 'express';
import { PDFDocument as PdfLibDocument, rgb } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { runSeed } from '../prisma/seed.ts';
import { createApiRouter } from '../apps/api/src/app.module.ts';
import { disconnectPrisma } from '../apps/api/src/prisma/prisma.service.ts';

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-challans.db');
const testDbUrl = 'file:./test-challans.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-challans-vault');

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

async function buildSampleLetterheadPdfBase64(): Promise<string> {
  const doc = await PdfLibDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  page.drawRectangle({
    x: 24,
    y: 785,
    width: 547.28,
    height: 36,
    color: rgb(0.95, 0.96, 0.99),
  });
  page.drawRectangle({
    x: 24,
    y: 22,
    width: 547.28,
    height: 3,
    color: rgb(0.06, 0.2, 0.45),
  });
  const bytes = await doc.save();
  return Buffer.from(bytes).toString('base64');
}

describe('Phase 09 — Delivery Challan Generation, PDF Letterhead Overlay, Configurability & History Verification', () => {
  let adminToken = '';
  let execToken = '';
  let readOnlyToken = '';
  let brandId = '';
  let modelId = '';
  let sellerId = '';
  let photoId = '';
  let purchaseId = '';
  let device1Id = '';
  let device2Id = '';
  let unrelatedDeviceId = '';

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
        fullName: 'Challan Admin',
        email: 'challanadmin@masqtrading.test',
        phone: '+919700000001',
        password: 'AdminPassword123',
      },
    });
    adminToken = boot.json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Noida Receiving Exec',
        email: 'exec@masqtrading.test',
        phone: '+919700000002',
        password: 'ExecPassword123',
        maxPurchaseLimit: 200000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    execToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'exec@masqtrading.test', password: 'ExecPassword123' },
      })
    ).json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Audit Viewer',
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

    // Register & verify dealer in Kochi, Kerala
    const sellerRes = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: execToken,
      body: {
        sellerType: 'DEALER',
        fullName: 'Kerala Mobile Hub',
        primaryPhone: '+919847011223',
        address: {
          line1: '18 MG Road, Ravipuram',
          city: 'Kochi',
          state: 'Kerala',
          postalCode: '682016',
        },
      },
    });
    sellerId = sellerRes.json.data!.id;

    const consent = await apiCall<{ id: string }>(`/api/v1/sellers/${sellerId}/verifications/consent`, {
      method: 'POST',
      token: execToken,
      body: { purpose: 'SELLER_IDENTITY_KYC', consentText: 'Dealer consents to KYC verification.', consentAccepted: true },
    });
    const kyc = await apiCall<{ id: string }>(`/api/v1/sellers/${sellerId}/verifications/initiate`, {
      method: 'POST',
      token: execToken,
      body: {
        consentId: consent.json.data!.id,
        provider: 'SANDBOX_TEST_ADAPTER',
        documentType: 'AADHAAR_MASKED_LAST4',
        maskedLastFour: '4321',
      },
    });
    await apiCall(`/api/v1/sellers/${sellerId}/verifications/${kyc.json.data!.id}/complete`, {
      method: 'POST',
      token: adminToken,
      body: { mode: 'admin_review', outcome: 'VERIFIED' },
    });

    const photo = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: execToken,
      body: { category: 'DEVICE_IMAGE', fileName: 'device.png', mimeType: 'image/png', base64Data: VALID_PNG_BASE64 },
    });
    photoId = photo.json.data!.id;

    // Complete a 2-device inter-state purchase + a separate purchase for unrelated device check
    const purchase1 = await apiCall<{
      id: string;
      items: Array<{ device: { id: string } }>;
    }>('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'BANK_TRANSFER',
        paymentReference: 'NEFT20261206KRL',
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Kerala Mobile Hub',
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        submitMode: 'SUBMIT',
        devices: [
          {
            brandId,
            modelId,
            color: 'Titanium Gray',
            serialNumber: 'SN-KRL-001',
            conditionGrade: 'GRADE_A_MINT',
            imei1: '356938035643809',
            imei2: '356938035643817',
            agreedUnitPrice: 41500,
            images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
          },
          {
            brandId,
            modelId,
            color: 'Onyx Black',
            serialNumber: 'SN-KRL-002',
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '353912104839203',
            agreedUnitPrice: 36000,
            images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(purchase1.status).toBe(201);
    purchaseId = purchase1.json.data!.id;
    device1Id = purchase1.json.data!.items[0].device.id;
    device2Id = purchase1.json.data!.items[1].device.id;

    const purchase2 = await apiCall<{ items: Array<{ device: { id: string } }> }>('/api/v1/purchases', {
      method: 'POST',
      token: execToken,
      body: {
        sellerId,
        paymentMethod: 'BANK_TRANSFER',
        paymentReference: 'NEFT20261206OTH',
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        acceptedByName: 'Kerala Mobile Hub',
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        submitMode: 'SUBMIT',
        devices: [
          {
            brandId,
            modelId,
            color: 'Amber Yellow',
            serialNumber: 'SN-OTH-999',
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '490154203237518',
            agreedUnitPrice: 30000,
            images: [{ fileId: photoId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(purchase2.status).toBe(201);
    unrelatedDeviceId = purchase2.json.data!.items[0].device.id;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('configures PDF letterhead & signatory templates, enforces validation/RBAC, overlays vector challan PDFs, and manages lifecycle/verification', async () => {
    // 1. Upload preloaded PDF letterhead, PNG logo, and PNG signature specimen
    const letterheadPdfBase64 = await buildSampleLetterheadPdfBase64();
    const lhUpload = await apiCall<{ id: string; mimeType: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: adminToken,
      body: {
        category: 'LETTERHEAD_ASSET',
        fileName: 'masq-noida-letterhead.pdf',
        mimeType: 'application/pdf',
        base64Data: letterheadPdfBase64,
      },
    });
    expect(lhUpload.status).toBe(201);
    expect(lhUpload.json.data?.mimeType).toBe('application/pdf');

    const logoUpload = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: adminToken,
      body: { category: 'COMPANY_LOGO', fileName: 'masq-logo.png', mimeType: 'image/png', base64Data: VALID_PNG_BASE64 },
    });
    expect(logoUpload.status).toBe(201);

    const sigUpload = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: adminToken,
      body: { category: 'SIGNATURE_PNG', fileName: 'auth-sign.png', mimeType: 'image/png', base64Data: VALID_PNG_BASE64 },
    });
    expect(sigUpload.status).toBe(201);

    // 2. Create custom Delivery Challan template with Kerala->Noida numbering & required custom field
    const customTplRes = await apiCall<{ id: string; templateCode: string; numberingFormat: string }>(
      '/api/v1/documents/templates',
      {
        method: 'POST',
        token: adminToken,
        body: {
          templateCode: 'TPL-CHALLAN-KRL-INWARD',
          name: 'Kerala Inward Courier Challan',
          templateType: 'DELIVERY_CHALLAN',
          challanDocType: 'INTER_STATE_INWARD_COURIER',
          numberingFormat: 'KRL-INW-{YYYY}-{SEQ}',
          companyName: 'MAS Q TRADING',
          tagline: 'Noida Central Acquisition Desk',
          addressLine: 'B-42, Sector 63, Noida, Uttar Pradesh 201301',
          taxNumber: '09AABCM9999K1Z2',
          authorisedSignatoryName: 'Tariq Masood',
          authorisedSignatoryTitle: 'Operations Director (Noida)',
          signatureMode: 'VISUAL_SPECIMEN_IMAGE',
          logoFileId: logoUpload.json.data!.id,
          letterheadFileId: lhUpload.json.data!.id,
          signatureFileId: sigUpload.json.data!.id,
          fieldConfig: {
            showPurchaseRef: true,
            showShipmentRef: true,
            showCourierTracking: true,
            showDeclaredValue: true,
            showTaxNotice: true,
            showImeiSerial: true,
            showColor: true,
            customFields: [{ key: 'eWayBillRef', label: 'e-Way Bill / Consignment Docket Ref', required: true }],
          },
          isDefault: true,
        },
      },
    );
    expect(customTplRes.status).toBe(201);
    const customTemplateId = customTplRes.json.data!.id;

    // 3. Enforce destination confirmation, required custom fields, purchase device ownership & RBAC
    const missingConfirm = await apiCall('/api/v1/challans', {
      method: 'POST',
      token: execToken,
      body: {
        purchaseId,
        templateId: customTemplateId,
        purpose: 'INTER_STATE_INWARD_COURIER',
        dispatchingPartyName: 'Kerala Mobile Hub',
        fromLocation: '18 MG Road, Kochi, Kerala 682016',
        receivingPartyName: 'MAS Q TRADING',
        toLocation: 'B-42, Sector 63, Noida, UP 201301',
        destinationConfirmed: false,
        transportMode: 'COURIER',
        courierName: 'Blue Dart',
        trackingReference: 'BD-KRL-998877',
        handlerName: 'Ramesh Nair',
        customFields: { eWayBillRef: 'EWB-3210004455' },
        items: [{ deviceId: device1Id, quantity: 1 }],
      },
    });
    expect(missingConfirm.status).toBe(400);
    expect(missingConfirm.json.error?.code).toBe('DESTINATION_CONFIRMATION_REQUIRED');

    const missingCustom = await apiCall('/api/v1/challans', {
      method: 'POST',
      token: execToken,
      body: {
        purchaseId,
        templateId: customTemplateId,
        purpose: 'INTER_STATE_INWARD_COURIER',
        dispatchingPartyName: 'Kerala Mobile Hub',
        fromLocation: '18 MG Road, Kochi, Kerala 682016',
        receivingPartyName: 'MAS Q TRADING',
        toLocation: 'B-42, Sector 63, Noida, UP 201301',
        destinationConfirmed: true,
        transportMode: 'COURIER',
        handlerName: 'Ramesh Nair',
        items: [{ deviceId: device1Id, quantity: 1 }],
      },
    });
    expect(missingCustom.status).toBe(400);
    expect(missingCustom.json.error?.code).toBe('CUSTOM_FIELD_REQUIRED');

    const readOnlyAttempt = await apiCall('/api/v1/challans', {
      method: 'POST',
      token: readOnlyToken,
      body: {
        purchaseId,
        templateId: customTemplateId,
        purpose: 'INTER_STATE_INWARD_COURIER',
        dispatchingPartyName: 'Kerala Mobile Hub',
        fromLocation: '18 MG Road, Kochi, Kerala 682016',
        receivingPartyName: 'MAS Q TRADING',
        toLocation: 'B-42, Sector 63, Noida, UP 201301',
        destinationConfirmed: true,
        transportMode: 'COURIER',
        handlerName: 'Ramesh Nair',
        customFields: { eWayBillRef: 'EWB-3210004455' },
        items: [{ deviceId: device1Id, quantity: 1 }],
      },
    });
    expect(readOnlyAttempt.status).toBe(403);

    const wrongDevice = await apiCall('/api/v1/challans', {
      method: 'POST',
      token: execToken,
      body: {
        purchaseId,
        templateId: customTemplateId,
        purpose: 'INTER_STATE_INWARD_COURIER',
        dispatchingPartyName: 'Kerala Mobile Hub',
        fromLocation: '18 MG Road, Kochi, Kerala 682016',
        receivingPartyName: 'MAS Q TRADING',
        toLocation: 'B-42, Sector 63, Noida, UP 201301',
        destinationConfirmed: true,
        transportMode: 'COURIER',
        handlerName: 'Ramesh Nair',
        customFields: { eWayBillRef: 'EWB-3210004455' },
        items: [{ deviceId: unrelatedDeviceId, quantity: 1 }],
      },
    });
    expect(wrongDevice.status).toBe(400);
    expect(wrongDevice.json.error?.code).toBe('DEVICE_NOT_IN_PURCHASE');

    // 4. Generate dispatched Delivery Challan selecting 1 of 2 devices on PDF letterhead
    const createdRes = await apiCall<{
      id: string;
      challanNumber: string;
      verificationCode: string;
      status: string;
      signatureMode: string;
      customFields: Record<string, string>;
      pdfSha256Checksum: string;
      contentUrl: string;
      items: Array<{ deviceId: string; imei1: string; quantity: number; declaredValue: string | null }>;
    }>('/api/v1/challans', {
      method: 'POST',
      token: execToken,
      body: {
        purchaseId,
        templateId: customTemplateId,
        purpose: 'INTER_STATE_INWARD_COURIER',
        shipmentReference: 'SHIP-KRL-NOIDA-01',
        dispatchingPartyName: 'Kerala Mobile Hub',
        fromLocation: '18 MG Road, Kochi, Kerala 682016',
        receivingPartyName: 'MAS Q TRADING',
        toLocation: 'B-42, Sector 63, Noida, UP 201301',
        destinationConfirmed: true,
        transportMode: 'COURIER',
        courierName: 'Blue Dart',
        trackingReference: 'BD-KRL-998877',
        handlerName: 'Ramesh Nair',
        handlerPhone: '+919847099887',
        dispatchImmediately: true,
        customFields: { eWayBillRef: 'EWB-3210004455' },
        items: [{ deviceId: device1Id, quantity: 1, declaredValue: 41500 }],
      },
    });
    expect(createdRes.status).toBe(201);
    const challan = createdRes.json.data!;
    expect(challan.challanNumber).toMatch(/^KRL-INW-\d{4}-0001$/);
    expect(challan.status).toBe('DISPATCHED');
    expect(challan.signatureMode).toBe('VISUAL_SPECIMEN_IMAGE');
    expect(challan.customFields.eWayBillRef).toBe('EWB-3210004455');
    expect(challan.items).toHaveLength(1);
    expect(challan.items[0].deviceId).toBe(device1Id);
    expect(challan.items[0].imei1).toBe('356938035643809');
    expect(challan.items[0].quantity).toBe(1);
    expect(challan.items[0].declaredValue).toBe('41500.00');

    // 5. Verify binary PDF vault access control, SHA-256 integrity & PDF structure
    const unauthPdf = await fetch(`${baseUrl}${challan.contentUrl}`);
    expect(unauthPdf.status).toBe(401);

    const authPdf = await fetch(`${baseUrl}${challan.contentUrl}`, {
      headers: { Authorization: `Bearer ${execToken}` },
    });
    expect(authPdf.status).toBe(200);
    expect(authPdf.headers.get('content-type')).toBe('application/pdf');
    const pdfBytes = Buffer.from(await authPdf.arrayBuffer());
    expect(pdfBytes.subarray(0, 4).toString('ascii')).toBe('%PDF');
    expect(crypto.createHash('sha256').update(pdfBytes).digest('hex')).toBe(challan.pdfSha256Checksum);

    const parsedPdf = await PdfLibDocument.load(pdfBytes);
    expect(parsedPdf.getPageCount()).toBeGreaterThanOrEqual(1);

    // 6. Search by tracking reference & IMEI, verify SHA-256 checksum, log reprint, and mark received
    const searchTracking = await apiCall<Array<{ id: string }>>('/api/v1/challans?search=BD-KRL-998877', {
      token: execToken,
    });
    expect(searchTracking.status).toBe(200);
    expect(searchTracking.json.data?.some((c) => c.id === challan.id)).toBe(true);

    const searchImei = await apiCall<Array<{ id: string }>>('/api/v1/challans?search=356938035643809', {
      token: execToken,
    });
    expect(searchImei.status).toBe(200);
    expect(searchImei.json.data?.some((c) => c.id === challan.id)).toBe(true);

    const verifyRes = await apiCall<{ valid: boolean; checksumVerified: boolean }>(
      `/api/v1/challans/verify?ref=${encodeURIComponent(challan.verificationCode)}`,
      { token: execToken },
    );
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.json.data?.valid).toBe(true);
    expect(verifyRes.json.data?.checksumVerified).toBe(true);

    const reprintRes = await apiCall<{ reprintCount: number }>(`/api/v1/challans/${challan.id}/reprint`, {
      method: 'POST',
      token: execToken,
    });
    expect(reprintRes.status).toBe(200);
    expect(reprintRes.json.data?.reprintCount).toBe(1);

    const receiveRes = await apiCall<{ status: string; receivedAt: string | null }>(
      `/api/v1/challans/${challan.id}/status`,
      {
        method: 'POST',
        token: adminToken,
        body: { action: 'MARK_RECEIVED' },
      },
    );
    expect(receiveRes.status).toBe(200);
    expect(receiveRes.json.data?.status).toBe('RECEIVED');
    expect(receiveRes.json.data?.receivedAt).toBeTruthy();

    // 7. Create a DRAFT challan for device2 and verify CANCEL lifecycle + verification response
    const draftRes = await apiCall<{ id: string; challanNumber: string; status: string }>('/api/v1/challans', {
      method: 'POST',
      token: execToken,
      body: {
        purchaseId,
        templateId: customTemplateId,
        purpose: 'INTER_STATE_INWARD_COURIER',
        dispatchingPartyName: 'Kerala Mobile Hub',
        fromLocation: '18 MG Road, Kochi, Kerala 682016',
        receivingPartyName: 'MAS Q TRADING',
        toLocation: 'B-42, Sector 63, Noida, UP 201301',
        destinationConfirmed: true,
        transportMode: 'HAND_DELIVERY',
        handlerName: 'Ameen Khan',
        dispatchImmediately: false,
        customFields: { eWayBillRef: 'EWB-DRAFT-002' },
        items: [{ deviceId: device2Id, quantity: 1 }],
      },
    });
    expect(draftRes.status).toBe(201);
    expect(draftRes.json.data?.status).toBe('DRAFT');
    expect(draftRes.json.data?.challanNumber).toMatch(/^KRL-INW-\d{4}-0002$/);

    const badCancel = await apiCall(`/api/v1/challans/${draftRes.json.data!.id}/status`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'CANCEL', reason: 'no' },
    });
    expect(badCancel.status).toBe(400);
    expect(badCancel.json.error?.code).toBe('CANCELLATION_REASON_REQUIRED');

    const cancelled = await apiCall<{ status: string }>(`/api/v1/challans/${draftRes.json.data!.id}/status`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'CANCEL', reason: 'Consignment rescheduled by Kerala dispatch team' },
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.json.data?.status).toBe('CANCELLED');

    const verifyCancelled = await apiCall<{ valid: boolean; checksumVerified: boolean }>(
      `/api/v1/challans/verify?ref=${encodeURIComponent(draftRes.json.data!.challanNumber)}`,
      { token: adminToken },
    );
    expect(verifyCancelled.status).toBe(200);
    expect(verifyCancelled.json.data?.valid).toBe(false);
    expect(verifyCancelled.json.data?.checksumVerified).toBe(true);
  }, 15_000);
});
