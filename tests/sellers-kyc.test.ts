import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { runSeed } from '../prisma/seed.ts';
import { createApiRouter } from '../apps/api/src/app.module.ts';
import { disconnectPrisma, getPrismaClient } from '../apps/api/src/prisma/prisma.service.ts';

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-sellers.db');
const testDbUrl = 'file:./test-sellers.db';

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

describe('Phase 05 — Seller Registration, Duplicate Detection, Privacy-Safe KYC & Retention', () => {
  let adminToken = '';
  let executiveToken = '';

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
    delete process.env.KYC_PROVIDER_BASE_URL;
    delete process.env.KYC_PROVIDER_API_KEY;

    if (fs.existsSync(testDbFile)) {
      fs.rmSync(testDbFile, { force: true });
    }
    execFileSync('npx', ['prisma', 'migrate', 'deploy', '--schema=prisma/schema.prisma'], {
      env: { ...process.env, DATABASE_URL: testDbUrl },
      stdio: 'pipe',
    });

    const seedClient = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await seedClient.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
    await runSeed(seedClient);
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
        fullName: 'KYC Admin',
        email: 'kycadmin@masqtrading.test',
        phone: '+919900000001',
        password: 'AdminPassword123',
      },
    });
    adminToken = boot.json.data!.accessToken;

    await apiCall('/api/v1/users', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Field Executive',
        email: 'fieldexec@masqtrading.test',
        phone: '+919900000002',
        password: 'ExecPassword123',
        roleCodes: ['PURCHASE_EXECUTIVE'],
      },
    });

    const execLogin = await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'fieldexec@masqtrading.test', password: 'ExecPassword123' },
    });
    executiveToken = execLogin.json.data!.accessToken;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    if (fs.existsSync(testDbFile)) {
      fs.rmSync(testDbFile, { force: true });
    }
  });

  it('registers sellers, prevents duplicates, enforces consent & plaintext-Aadhaar ban, distinguishes sandbox vs alt-ID RBAC, masks sensitive data, and enforces retention', async () => {
    // 1. KYC Provider status explicitly flags Sandbox Active
    const kycStatus = await apiCall<{ sandboxActive: boolean; warningBanner: string }>(
      '/api/v1/sellers/kyc-providers/status',
      { token: executiveToken },
    );
    expect(kycStatus.status).toBe(200);
    expect(kycStatus.json.data?.sandboxActive).toBe(true);
    expect(kycStatus.json.data?.warningBanner).toContain('SANDBOX');

    // 2. Register dealer seller by Purchase Executive
    const createRes = await apiCall<{ id: string; sellerCode: string }>('/api/v1/sellers', {
      method: 'POST',
      token: executiveToken,
      body: {
        sellerType: 'DEALER',
        fullName: 'Rohan Telecom',
        businessName: 'Rohan Mobile Hub',
        primaryPhone: '+919811122233',
        email: 'rohan@telecom.example',
        address: {
          line1: '18 Station Road',
          city: 'Pune',
          state: 'Maharashtra',
          postalCode: '411001',
        },
      },
    });
    expect(createRes.status).toBe(201);
    const sellerId = createRes.json.data!.id;

    // 3. Duplicate detection blocks duplicate phone and detects name+PIN match
    const dupPhone = await apiCall('/api/v1/sellers', {
      method: 'POST',
      token: executiveToken,
      body: {
        sellerType: 'INDIVIDUAL',
        fullName: 'Another Name',
        primaryPhone: '+919811122233',
        address: { line1: 'Line 1', city: 'Pune', state: 'MH', postalCode: '411001' },
      },
    });
    expect(dupPhone.status).toBe(409);
    expect(dupPhone.json.error?.code).toBe('DUPLICATE_SELLER_PHONE');

    const dupCheck = await apiCall<{ hasDuplicate: boolean; matches: Array<{ matchType: string }> }>(
      '/api/v1/sellers/check-duplicate?fullName=Rohan%20Telecom&postalCode=411001',
      { token: executiveToken },
    );
    expect(dupCheck.status).toBe(200);
    expect(dupCheck.json.data?.hasDuplicate).toBe(true);

    // 4. Sensitive data masking for Purchase Executive vs unmasked for Admin
    const execView = await apiCall<{
      sensitiveAccessGranted: boolean;
      primaryPhone: string;
      addresses: Array<{ line1: string }>;
    }>(`/api/v1/sellers/${sellerId}`, { token: executiveToken });
    expect(execView.status).toBe(200);
    expect(execView.json.data?.sensitiveAccessGranted).toBe(false);
    expect(execView.json.data?.primaryPhone).toContain('****');
    expect(execView.json.data?.addresses[0].line1).toContain('Restricted');

    const adminView = await apiCall<{
      sensitiveAccessGranted: boolean;
      primaryPhone: string;
      addresses: Array<{ line1: string }>;
    }>(`/api/v1/sellers/${sellerId}`, { token: adminToken });
    expect(adminView.status).toBe(200);
    expect(adminView.json.data?.sensitiveAccessGranted).toBe(true);
    expect(adminView.json.data?.primaryPhone).toBe('+919811122233');
    expect(adminView.json.data?.addresses[0].line1).toBe('18 Station Road');

    // 5. Edit seller records an immutable AuditLog entry
    const editRes = await apiCall(`/api/v1/sellers/${sellerId}`, {
      method: 'PATCH',
      token: adminToken,
      body: {
        address: { city: 'Nashik' },
        editReason: 'Dealer relocated primary branch',
      },
    });
    expect(editRes.status).toBe(200);

    const auditLogs = await apiCall<Array<{ action: string; entityId: string; reason: string }>>(
      `/api/v1/audit-logs?entityType=Seller`,
      { token: adminToken },
    );
    expect(auditLogs.status).toBe(200);
    expect(auditLogs.json.data?.some((a) => a.entityId === sellerId && a.action === 'SELLER_UPDATED')).toBe(true);

    // 6. Consent required before initiating KYC + plaintext 12-digit Aadhaar strictly blocked
    const consentRes = await apiCall<{ id: string }>(
      `/api/v1/sellers/${sellerId}/verifications/consent`,
      {
        method: 'POST',
        token: executiveToken,
        body: {
          purpose: 'SELLER_IDENTITY_KYC',
          consentText: 'Seller consents to verification for device procurement.',
          consentAccepted: true,
        },
      },
    );
    expect(consentRes.status).toBe(201);
    const consentId = consentRes.json.data!.id;

    const plaintextAttempt = await apiCall(`/api/v1/sellers/${sellerId}/verifications/initiate`, {
      method: 'POST',
      token: executiveToken,
      body: {
        consentId,
        provider: 'SANDBOX_TEST_ADAPTER',
        documentType: 'AADHAAR_MASKED_LAST4',
        maskedLastFour: '123456789012',
      },
    });
    expect(plaintextAttempt.status).toBe(400);
    expect(plaintextAttempt.json.error?.code).toBe('PLAINTEXT_AADHAAR_PROHIBITED');

    // 7. Initiate Sandbox KYC & complete simulation callback
    const initSandbox = await apiCall<{ id: string; maskedIdentifier: string; isSandboxVerification: boolean }>(
      `/api/v1/sellers/${sellerId}/verifications/initiate`,
      {
        method: 'POST',
        token: executiveToken,
        body: {
          consentId,
          provider: 'SANDBOX_TEST_ADAPTER',
          documentType: 'AADHAAR_MASKED_LAST4',
          maskedLastFour: '4321',
        },
      },
    );
    expect(initSandbox.status).toBe(201);
    expect(initSandbox.json.data?.maskedIdentifier).toBe('XXXX-XXXX-4321');
    expect(initSandbox.json.data?.isSandboxVerification).toBe(true);

    const completeSandbox = await apiCall<{ status: string }>(
      `/api/v1/sellers/${sellerId}/verifications/${initSandbox.json.data!.id}/complete`,
      {
        method: 'POST',
        token: executiveToken,
        body: { mode: 'provider_callback', outcome: 'VERIFIED' },
      },
    );
    expect(completeSandbox.status).toBe(200);
    expect(completeSandbox.json.data?.status).toBe('VERIFIED');

    // 8. Official Alternative ID requires Admin review (Purchase Executive blocked with 403)
    const initAltId = await apiCall<{ id: string; status: string }>(
      `/api/v1/sellers/${sellerId}/verifications/initiate`,
      {
        method: 'POST',
        token: executiveToken,
        body: {
          consentId,
          provider: 'OFFICIALLY_ACCEPTED_ALT_ID',
          documentType: 'PAN_CARD',
          maskedLastFour: '987F',
        },
      },
    );
    expect(initAltId.status).toBe(201);
    expect(initAltId.json.data?.status).toBe('MANUAL_REVIEW_REQUIRED');

    const execReviewAttempt = await apiCall(
      `/api/v1/sellers/${sellerId}/verifications/${initAltId.json.data!.id}/complete`,
      {
        method: 'POST',
        token: executiveToken,
        body: { mode: 'admin_review', outcome: 'VERIFIED' },
      },
    );
    expect(execReviewAttempt.status).toBe(403);

    const adminApproveAltId = await apiCall<{ status: string }>(
      `/api/v1/sellers/${sellerId}/verifications/${initAltId.json.data!.id}/complete`,
      {
        method: 'POST',
        token: adminToken,
        body: { mode: 'admin_review', outcome: 'VERIFIED', reviewerNotes: 'Original PAN verified' },
      },
    );
    expect(adminApproveAltId.status).toBe(200);
    expect(adminApproveAltId.json.data?.status).toBe('VERIFIED');

    // 9. Retention policy enforcement purges expired KYC payloads
    const prisma = getPrismaClient();
    await prisma.sellerVerification.update({
      where: { id: initSandbox.json.data!.id },
      data: { retentionUntil: new Date(Date.now() - 86_400_000) },
    });

    const retentionRes = await apiCall<{ purgedCount: number }>('/api/v1/sellers/retention/enforce', {
      method: 'POST',
      token: adminToken,
    });
    expect(retentionRes.status).toBe(200);
    expect(retentionRes.json.data?.purgedCount).toBe(1);

    const purgedRecord = await prisma.sellerVerification.findUniqueOrThrow({
      where: { id: initSandbox.json.data!.id },
    });
    expect(purgedRecord.status).toBe('EXPIRED');
    expect(purgedRecord.providerReferenceId).toBeNull();
  });
});
