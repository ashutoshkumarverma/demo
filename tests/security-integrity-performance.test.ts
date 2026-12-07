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

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-sec-perf.db');
const testDbUrl = 'file:./test-sec-perf.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-sec-perf-vault');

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

function generateValidLuhnImei(seed14: string): string {
  const digits = seed14.split('').map(Number);
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    let d = digits[i];
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${seed14}${check}`;
}

describe('Phase 13 — Security PoC Verification, Concurrency Integrity & Bulk Performance Benchmarks', () => {
  let adminToken = '';
  let exec1Token = '';
  let exec2Token = '';
  let exec2Id = '';
  let exec2RefreshToken = '';
  let supervisorToken = '';
  let readOnlyToken = '';
  let brandId = '';
  let modelId = '';
  let verifiedSellerId = '';

  let exec1DeviceImgId = '';
  let exec1KycDocId = '';
  let exec1PurchaseId = '';
  let exec1DeviceId = '';
  let exec1ReceiptId = '';
  let exec1ReceiptCode = '';
  let exec1ChallanId = '';
  let exec1ChallanNumber = '';
  let exec1ChallanPdfFileId = '';
  let templateSigFileId = '';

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

    adminToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/bootstrap-admin', {
        method: 'POST',
        body: {
          fullName: 'Sec Admin',
          email: 'secadmin@masq.test',
          phone: '+919700000001',
          password: 'SecAdminPassword123',
        },
      })
    ).json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Buyer One',
        email: 'buyer1@masq.test',
        phone: '+919700000002',
        password: 'StaffPassword123',
        maxPurchaseLimit: 200000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    const b2 = await apiCall<{ id: string }>('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Buyer Two',
        email: 'buyer2@masq.test',
        phone: '+919700000003',
        password: 'StaffPassword123',
        maxPurchaseLimit: 200000,
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });
    exec2Id = b2.json.data!.id;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Floor Supervisor',
        email: 'sup@masq.test',
        phone: '+919700000004',
        password: 'StaffPassword123',
        roleCodes: ['SUPERVISOR'],
      },
    });

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Read Only Auditor',
        email: 'ro@masq.test',
        phone: '+919700000005',
        password: 'StaffPassword123',
        roleCodes: ['READ_ONLY_STAFF'],
      },
    });

    exec1Token = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'buyer1@masq.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;

    const b2Login = await apiCall<{ accessToken: string; refreshToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'buyer2@masq.test', password: 'StaffPassword123' },
    });
    exec2Token = b2Login.json.data!.accessToken;
    exec2RefreshToken = b2Login.json.data!.refreshToken;

    supervisorToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'sup@masq.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;

    readOnlyToken = (
      await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'ro@masq.test', password: 'StaffPassword123' },
      })
    ).json.data!.accessToken;

    // Verified Seller
    const sRes = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: adminToken,
      body: {
        sellerType: 'INDIVIDUAL',
        fullName: 'Protected Seller',
        primaryPhone: '+919700000099',
        address: { line1: 'Sector 15', city: 'Noida', state: 'UP', postalCode: '201301', isPrimary: true },
      },
    });
    verifiedSellerId = sRes.json.data!.id;
    await apiCall(`/api/v1/sellers/${verifiedSellerId}/verifications/consent`, {
      method: 'POST',
      token: adminToken,
      body: { purpose: 'KYC', consentAccepted: true },
    });
    const kyc = await apiCall<{ id: string }>(`/api/v1/sellers/${verifiedSellerId}/verifications/initiate`, {
      method: 'POST',
      token: adminToken,
      body: { provider: 'SANDBOX_TEST_ADAPTER', documentType: 'PAN', documentNumber: 'ABCDE1234F' },
    });
    await apiCall(`/api/v1/sellers/${verifiedSellerId}/verifications/${kyc.json.data!.id}/complete`, {
      method: 'POST',
      token: adminToken,
      body: { status: 'VERIFIED' },
    });

    // Admin uploads signatory specimen and binds to default challan template
    const sigUpload = await apiCall<{ id: string }>('/api/v1/documents/upload', {
      method: 'POST',
      token: adminToken,
      body: { category: 'SIGNATURE_PNG', fileName: 'director-sig.png', mimeType: 'image/png', base64Data: VALID_PNG_DATA_URL },
    });
    templateSigFileId = sigUpload.json.data!.id;
    const templates = await apiCall<Array<{ id: string; templateType: string }>>('/api/v1/documents/templates', {
      token: adminToken,
    });
    const dcTpl = templates.json.data!.find((t) => t.templateType === 'DELIVERY_CHALLAN')!;
    await apiCall(`/api/v1/documents/templates/${dcTpl.id}`, {
      method: 'PATCH',
      token: adminToken,
      body: { signatureFileId: templateSigFileId },
    });

    // Exec 1 uploads private device image & private KYC doc, creates COMPLETED purchase + receipt + challan
    exec1DeviceImgId = (
      await apiCall<{ id: string }>('/api/v1/documents/upload', {
        method: 'POST',
        token: exec1Token,
        body: { category: 'DEVICE_IMAGE', fileName: 'p1.png', mimeType: 'image/png', base64Data: VALID_PNG_DATA_URL },
      })
    ).json.data!.id;

    exec1KycDocId = (
      await apiCall<{ id: string }>('/api/v1/documents/upload', {
        method: 'POST',
        token: exec1Token,
        body: { category: 'KYC_DOCUMENT', fileName: 'kyc-secret.png', mimeType: 'image/png', base64Data: VALID_PNG_DATA_URL },
      })
    ).json.data!.id;

    const p1 = await apiCall<{
      id: string;
      items: Array<{ device: { id: string } }>;
      receipts: Array<{ id: string; verificationCode: string }>;
    }>('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: verifiedSellerId,
        paymentMethod: 'UPI',
        submitForCompletion: true,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        devices: [
          {
            brandId,
            modelId,
            conditionGrade: 'GRADE_A_MINT',
            imei1: '356938035643809',
            agreedUnitPrice: 25000,
            functionalChecks: { screen: true },
            images: [{ fileId: exec1DeviceImgId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(p1.status).toBe(201);
    exec1PurchaseId = p1.json.data!.id;
    exec1DeviceId = p1.json.data!.items[0].device.id;
    exec1ReceiptId = p1.json.data!.receipts[0].id;
    exec1ReceiptCode = p1.json.data!.receipts[0].verificationCode;

    const c1 = await apiCall<{ id: string; challanNumber: string; fileId: string }>('/api/v1/challans', {
      method: 'POST',
      token: exec1Token,
      body: {
        purpose: 'BRANCH_TRANSFER',
        purchaseId: exec1PurchaseId,
        deviceIds: [exec1DeviceId],
        dispatchingPartyName: 'Noida Store',
        fromLocation: 'Noida',
        receivingPartyName: 'Delhi Hub',
        toLocation: 'Delhi',
        destinationConfirmed: true,
        transportMode: 'HAND_DELIVERY',
        handlerName: 'Buyer One',
      },
    });
    expect(c1.status).toBe(201);
    exec1ChallanId = c1.json.data!.id;
    exec1ChallanNumber = c1.json.data!.challanNumber;
    exec1ChallanPdfFileId = c1.json.data!.fileId;
  });

  afterAll(async () => {
    await disconnectPrisma();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('PoC Security Verification: blocks Document Vault IDOR, Challan/Receipt IDOR, and Template Signatory leaks', async () => {
    // Exec 1 (owner) CAN download own device image
    const ownerRes = await fetch(`${baseUrl}/api/v1/documents/files/${exec1DeviceImgId}/content`, {
      headers: { Authorization: `Bearer ${exec1Token}` },
    });
    expect(ownerRes.status).toBe(200);

    // PoC 1: Exec 2 (different Purchase Executive with challans:read + purchases:read_own) CANNOT read Exec 1's device image, KYC doc, or challan PDF
    for (const fileId of [exec1DeviceImgId, exec1KycDocId, exec1ChallanPdfFileId]) {
      const idorRes = await fetch(`${baseUrl}/api/v1/documents/files/${fileId}/content`, {
        headers: { Authorization: `Bearer ${exec2Token}` },
      });
      expect(idorRes.status).toBe(403);
    }

    // PoC 2: Floor Supervisor (has documents:read + purchases:read_own, lacks purchases:read_all) CANNOT read Exec 1's files, challan, or receipt!
    const supFileRes = await fetch(`${baseUrl}/api/v1/documents/files/${exec1DeviceImgId}/content`, {
      headers: { Authorization: `Bearer ${supervisorToken}` },
    });
    expect(supFileRes.status).toBe(403);

    const supChallanRes = await apiCall(`/api/v1/challans/${exec1ChallanId}`, { token: supervisorToken });
    expect(supChallanRes.status).toBe(403);

    const exec2ChallanVerify = await apiCall(`/api/v1/challans/verify?ref=${exec1ChallanNumber}`, { token: exec2Token });
    expect(exec2ChallanVerify.status).toBe(403);

    const supReceiptVerify = await apiCall(`/api/v1/receipts/verify?ref=${exec1ReceiptCode}`, { token: supervisorToken });
    expect(supReceiptVerify.status).toBe(403);

    const supReprint = await apiCall(`/api/v1/receipts/${exec1ReceiptId}/reprint`, { method: 'POST', token: supervisorToken });
    expect(supReprint.status).toBe(403);

    // PoC 3: Low-privilege staff cannot download raw Authorised Signatory template signature PNG
    const sigLeakRes = await fetch(`${baseUrl}/api/v1/documents/files/${templateSigFileId}/content`, {
      headers: { Authorization: `Bearer ${exec2Token}` },
    });
    expect(sigLeakRes.status).toBe(403);
  });

  it('PoC Security Verification: blocks Agreement Acceptance bypass, REJECTED direct edits, weak passwords, SQLi, and fake magic bytes', async () => {
    // Create a draft, then verify PATCH /purchases/:id rejects `termsAccepted: true`
    const draft = await apiCall<{ id: string }>('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: verifiedSellerId,
        paymentMethod: 'CASH',
        submitForCompletion: false,
        devices: [
          {
            brandId,
            modelId,
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '490154203237518',
            agreedUnitPrice: 21000,
            functionalChecks: { screen: true },
            images: [{ fileId: exec1DeviceImgId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    const draftId = draft.json.data!.id;

    // PoC 4: Attempt to bypass seller signature/review via PATCH /purchases/:id { termsAccepted: true }
    const bypassRes = await apiCall(`/api/v1/purchases/${draftId}`, {
      method: 'PATCH',
      token: exec1Token,
      body: { termsAccepted: true, acceptedByName: 'Bypassed Name' },
    });
    expect(bypassRes.status).toBe(400);
    expect(bypassRes.json.error?.code).toBe('USE_AGREEMENT_ENDPOINT');

    // Submit & Reject -> verify REJECTED purchase cannot be edited directly via PATCH
    await apiCall(`/api/v1/purchases/${draftId}/status`, { method: 'POST', token: exec1Token, body: { action: 'SUBMIT' } });
    // Force a rejection on another transaction via Admin or check REJECT after pending
    const highDraft = await apiCall<{ id: string }>('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: verifiedSellerId,
        paymentMethod: 'CASH',
        submitForCompletion: true,
        declarationConfirmed: true,
        termsAccepted: true,
        sellerReviewedCompleteText: true,
        sellerSignatureBase64: VALID_PNG_DATA_URL,
        devices: [
          {
            brandId,
            modelId,
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '353915091234565',
            agreedUnitPrice: 250000,
            functionalChecks: { screen: true },
            images: [{ fileId: exec1DeviceImgId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    await apiCall(`/api/v1/purchases/${highDraft.json.data!.id}/status`, {
      method: 'POST',
      token: adminToken,
      body: { action: 'REJECT', reason: 'Price too high for condition' },
    });
    const editRejected = await apiCall(`/api/v1/purchases/${highDraft.json.data!.id}`, {
      method: 'PATCH',
      token: exec1Token,
      body: { remarks: 'Tamper after rejection' },
    });
    expect(editRejected.status).toBe(409);

    // PoC 5: Weak password rejected by POST /users
    const weakPw = await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Weak Pw User',
        email: 'weak@masq.test',
        phone: '+919700000088',
        password: 'password123',
        roleCodes: ['READ_ONLY_STAFF'],
      },
    });
    expect(weakPw.status).toBe(400);

    // PoC 6: Invalid partyId and invalid sellerSignatureFileId rejected cleanly with 400 (not 500)
    const badParty = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerId: verifiedSellerId,
        partyId: 'non-existent-party-id',
        paymentMethod: 'CASH',
        devices: [
          {
            brandId,
            modelId,
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '358845091234564',
            agreedUnitPrice: 12000,
            functionalChecks: { screen: true },
            images: [{ fileId: exec1DeviceImgId, slot: 'FRONT_SCREEN' }],
          },
        ],
      },
    });
    expect(badParty.status).toBe(400);
    expect(badParty.json.error?.code).toBe('INVALID_PARTY');

    // PoC 7: Magic-byte spoofing (HTML/JS pretending to be PNG) rejected 400
    const spoofRes = await apiCall('/api/v1/documents/upload', {
      method: 'POST',
      token: exec1Token,
      body: {
        category: 'DEVICE_IMAGE',
        fileName: 'xss.png',
        mimeType: 'image/png',
        base64Data: Buffer.from('<script>alert(1)</script>').toString('base64'),
      },
    });
    expect(spoofRes.status).toBe(400);
    expect(spoofRes.json.error?.code).toBe('INVALID_FILE_SIGNATURE');

    // PoC 8: SQL injection probe in search query safely handled (parameterized Prisma)
    const sqliRes = await apiCall(`/api/v1/purchases?search=${encodeURIComponent(`' OR 1=1; DROP TABLE users;--`)}`, {
      token: adminToken,
    });
    expect(sqliRes.status).toBe(200);
    expect(Array.isArray(sqliRes.json.data)).toBe(true);

    // PoC 9: Role change on User immediately revokes BOTH access token AND refresh token!
    const rolePatch = await apiCall(`/api/v1/users/${exec2Id}/roles`, {
      method: 'PATCH',
      token: adminToken,
      body: { roleCodes: ['READ_ONLY_STAFF'] },
    });
    expect(rolePatch.status).toBe(200);

    const staleAccess = await apiCall('/api/v1/purchases', { token: exec2Token });
    expect(staleAccess.status).toBe(401);

    const staleRefresh = await apiCall('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: exec2RefreshToken },
    });
    expect(staleRefresh.status).toBe(401);

    // PoC 10: Cross-role privilege check on audit logs
    const roAudit = await apiCall('/api/v1/audit-logs', { token: readOnlyToken });
    expect(roAudit.status).toBe(403);
  });

  it('guarantees idempotency under concurrent duplicate POST /purchases and benchmarks 120+ record bulk BI queries', async () => {
    const idempKey = 'concurrent-idemp-999';
    const payload = {
      idempotencyKey: idempKey,
      sellerId: verifiedSellerId,
      paymentMethod: 'UPI',
      submitForCompletion: false,
      devices: [
        {
          brandId,
          modelId,
          conditionGrade: 'GRADE_A_MINT',
          imei1: '867530901234561',
          agreedUnitPrice: 31000,
          functionalChecks: { screen: true },
          images: [{ fileId: exec1DeviceImgId, slot: 'FRONT_SCREEN' }],
        },
      ],
    };

    const [r1, r2] = await Promise.all([
      apiCall<{ id: string }>('/api/v1/purchases', { method: 'POST', token: exec1Token, body: payload }),
      apiCall<{ id: string }>('/api/v1/purchases', { method: 'POST', token: exec1Token, body: payload }),
    ]);
    expect([200, 201]).toContain(r1.status);
    expect([200, 201]).toContain(r2.status);
    expect(r1.json.data!.id).toBe(r2.json.data!.id);

    // Seed 120 purchases + 150 devices directly for bulk dataset & latency benchmarking
    const prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    const adminUser = await prisma.user.findFirstOrThrow({ where: { email: 'secadmin@masq.test' } });
    const appleBrand = await prisma.brand.findUniqueOrThrow({ where: { slug: 'apple' } });
    const appleModel = await prisma.deviceModel.findFirstOrThrow({ where: { brandId: appleBrand.id } });

    const seedStart = performance.now();
    await prisma.$transaction(async (tx) => {
      for (let idx = 0; idx < 120; idx += 1) {
        const isApple = idx % 2 === 0;
        const imei = generateValidLuhnImei(`35990011${String(idx).padStart(6, '0')}`);
        const dayOffset = idx % 10;
        const pDate = new Date(Date.now() - dayOffset * 86_400_000);
        const purchase = await tx.purchase.create({
          data: {
            transactionNumber: `MQT-PERF-${String(idx).padStart(4, '0')}`,
            sellerId: verifiedSellerId,
            createdByUserId: adminUser.id,
            branchName: 'Noida HQ',
            status: idx % 10 === 0 ? 'CANCELLED' : idx % 5 === 0 ? 'PENDING_APPROVAL' : 'COMPLETED',
            subtotalAmount: '32000.00',
            adjustmentAmount: '0.00',
            totalAmount: '32000.00',
            paymentMethod: idx % 2 === 0 ? 'UPI' : 'BANK_TRANSFER',
            declarationConfirmed: true,
            purchasedAt: pDate,
          },
        });
        const device = await tx.device.create({
          data: {
            deviceCode: `MQT-PERF-DEV-${String(idx).padStart(4, '0')}`,
            brandId: isApple ? appleBrand.id : brandId,
            modelId: isApple ? appleModel.id : modelId,
            color: 'Black',
            serialNumber: `PERF-SN-${idx}`,
            conditionGrade: 'GRADE_A_MINT',
            functionalChecks: '{"screen":true}',
          },
        });
        await tx.deviceImei.create({
          data: {
            deviceId: device.id,
            slotIndex: 1,
            imeiNumber: imei,
            isValidLuhn: true,
            isPrimary: true,
            recordStatus: 'ACTIVE_INVENTORY',
            duplicateDisposition: 'CLEAR',
          },
        });
        await tx.purchaseItem.create({
          data: {
            purchaseId: purchase.id,
            deviceId: device.id,
            agreedUnitPrice: '32000.00',
          },
        });
      }
    });
    const seedMs = Math.round(performance.now() - seedStart);
    await prisma.$disconnect();
    expect(seedMs).toBeLessThan(10_000);

    // Benchmark key reporting and list endpoints against 120+ records
    const timings: Record<string, number> = {};
    const endpoints = [
      ['purchasesList', '/api/v1/purchases?page=1&limit=25'],
      ['dailyReport', '/api/v1/reports/daily'],
      ['partyReport', '/api/v1/reports/parties'],
      ['brandReport', '/api/v1/reports/brands'],
      ['employeeReport', '/api/v1/reports/employees'],
      ['imeiReport', '/api/v1/reports/imeis?search=PERF-SN-50'],
    ] as const;

    for (const [label, route] of endpoints) {
      const t0 = performance.now();
      const res = await apiCall(route, { token: adminToken });
      timings[label] = Math.round(performance.now() - t0);
      expect(res.status).toBe(200);
      expect(timings[label]).toBeLessThan(1500);
    }

    const tXlsx = performance.now();
    const xlsxRes = await fetch(`${baseUrl}/api/v1/reports/export?type=purchases&format=xlsx`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const xlsxMs = Math.round(performance.now() - tXlsx);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxMs).toBeLessThan(2000);
  });
});
