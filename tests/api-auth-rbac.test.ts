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

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-auth.db');
const testDbUrl = 'file:./test-auth.db';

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

describe('Phase 04 — Backend Authentication, Session Rotation & RBAC Integration', () => {
  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    delete process.env.ADMIN_BOOTSTRAP_PASSWORD;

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
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    if (fs.existsSync(testDbFile)) {
      fs.rmSync(testDbFile, { force: true });
    }
  });

  it('enforces first-run Super Admin bootstrap, pending registration gate, login, brute-force lockout, token rotation + reuse detection, logout, and RBAC', async () => {
    // 1. Bootstrap status needs setup
    const statusBefore = await apiCall<{ needsAdminSetup: boolean; otpConfigured: boolean }>(
      '/api/v1/auth/bootstrap-status',
    );
    expect(statusBefore.status).toBe(200);
    expect(statusBefore.json.data?.needsAdminSetup).toBe(true);
    expect(statusBefore.json.data?.otpConfigured).toBe(false);

    // 2. OTP unconfigured returns 501 (never fake OTP)
    const otpAttempt = await apiCall('/api/v1/auth/otp/request', {
      method: 'POST',
      body: { recipient: '+919876500001', channel: 'sms' },
    });
    expect(otpAttempt.status).toBe(501);
    expect(otpAttempt.json.error?.code).toBe('OTP_PROVIDER_NOT_CONFIGURED');

    // 3. Bootstrap initial Super Admin
    const bootRes = await apiCall<{ accessToken: string; refreshToken: string; user: { id: string; roles: string[] } }>(
      '/api/v1/auth/bootstrap-admin',
      {
        method: 'POST',
        body: {
          fullName: 'Root Owner',
          email: 'owner@masqtrading.test',
          phone: '+919876500001',
          password: 'OwnerPassword123',
        },
      },
    );
    expect(bootRes.status).toBe(201);
    expect(bootRes.json.data?.user.roles).toContain('SUPER_ADMIN');
    const superToken = bootRes.json.data!.accessToken;

    // Second bootstrap blocked with 409
    const bootAgain = await apiCall('/api/v1/auth/bootstrap-admin', {
      method: 'POST',
      body: {
        fullName: 'Attacker',
        email: 'bad@masqtrading.test',
        phone: '+919876500099',
        password: 'BadPassword123',
      },
    });
    expect(bootAgain.status).toBe(409);

    // 4. Employee self-registration creates PENDING_APPROVAL and blocks login
    const regRes = await apiCall<{ id: string; status: string }>('/api/v1/auth/register', {
      method: 'POST',
      body: {
        fullName: 'Field Buyer One',
        email: 'buyer1@masqtrading.test',
        phone: '+919876500002',
        password: 'BuyerPassword123',
        branchName: 'Andheri Branch',
      },
    });
    expect(regRes.status).toBe(201);
    expect(regRes.json.data?.status).toBe('PENDING_APPROVAL');
    const buyerId = regRes.json.data!.id;

    const pendingLogin = await apiCall('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'buyer1@masqtrading.test', password: 'BuyerPassword123' },
    });
    expect(pendingLogin.status).toBe(403);
    expect(pendingLogin.json.error?.code).toBe('ACCOUNT_PENDING_APPROVAL');

    // 5. Super Admin activates buyer & creates Accountant + Read-Only Staff
    const activateRes = await apiCall(`/api/v1/users/${buyerId}/status`, {
      method: 'PATCH',
      token: superToken,
      body: { status: 'ACTIVE' },
    });
    expect(activateRes.status).toBe(200);

    const accountantCreate = await apiCall('/api/v1/users', {
      method: 'POST',
      token: superToken,
      body: {
        fullName: 'Accounts Lead',
        email: 'accounts@masqtrading.test',
        phone: '+919876500003',
        password: 'AccountPassword123',
        roleCodes: ['ACCOUNTANT'],
      },
    });
    expect(accountantCreate.status).toBe(201);

    const readOnlyCreate = await apiCall('/api/v1/users', {
      method: 'POST',
      token: superToken,
      body: {
        fullName: 'Read Only Clerk',
        email: 'readonly@masqtrading.test',
        phone: '+919876500004',
        password: 'ReadPassword123',
        roleCodes: ['READ_ONLY_STAFF'],
      },
    });
    expect(readOnlyCreate.status).toBe(201);

    // 6. Buyer logs in via mobile number
    const buyerLogin = await apiCall<{ accessToken: string; refreshToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: '+919876500002', password: 'BuyerPassword123' },
    });
    expect(buyerLogin.status).toBe(200);
    const buyerAccess = buyerLogin.json.data!.accessToken;
    const buyerRefresh1 = buyerLogin.json.data!.refreshToken;

    // 7. RBAC checks on backend routes
    const buyerUsersAttempt = await apiCall('/api/v1/users', { token: buyerAccess });
    expect(buyerUsersAttempt.status).toBe(403);

    const buyerReportsAttempt = await apiCall('/api/v1/reports/summary', { token: buyerAccess });
    expect(buyerReportsAttempt.status).toBe(403);

    const accountantLogin = await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'accounts@masqtrading.test', password: 'AccountPassword123' },
    });
    const accountantToken = accountantLogin.json.data!.accessToken;
    expect((await apiCall('/api/v1/reports/summary', { token: accountantToken })).status).toBe(200);
    expect((await apiCall('/api/v1/audit-logs', { token: accountantToken })).status).toBe(200);
    expect(
      (
        await apiCall(`/api/v1/users/${buyerId}/status`, {
          method: 'PATCH',
          token: accountantToken,
          body: { status: 'SUSPENDED' },
        })
      ).status,
    ).toBe(403);

    const readOnlyLogin = await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'readonly@masqtrading.test', password: 'ReadPassword123' },
    });
    const readOnlyToken = readOnlyLogin.json.data!.accessToken;
    expect((await apiCall('/api/v1/sellers', { token: readOnlyToken })).status).toBe(200);
    expect(
      (
        await apiCall('/api/v1/sellers', {
          method: 'POST',
          token: readOnlyToken,
          body: {
            sellerType: 'INDIVIDUAL',
            fullName: 'Should Fail',
            primaryPhone: '+919899999999',
            address: { line1: 'Street 1', city: 'Mumbai', state: 'MH', postalCode: '400001' },
          },
        })
      ).status,
    ).toBe(403);

    // 8. Refresh token rotation + reuse detection
    const rotated = await apiCall<{ accessToken: string; refreshToken: string }>('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: buyerRefresh1 },
    });
    expect(rotated.status).toBe(200);
    const buyerAccess2 = rotated.json.data!.accessToken;
    expect(rotated.json.data!.refreshToken).not.toBe(buyerRefresh1);

    // Replaying old refreshToken triggers reuse detection and invalidates tokenVersion
    const replay = await apiCall('/api/v1/auth/refresh', {
      method: 'POST',
      body: { refreshToken: buyerRefresh1 },
    });
    expect(replay.status).toBe(401);
    expect(replay.json.error?.code).toBe('SESSION_COMPROMISED');

    // Previously valid buyerAccess2 must now be rejected because tokenVersion incremented
    const meAfterCompromise = await apiCall('/api/v1/auth/me', { token: buyerAccess2 });
    expect(meAfterCompromise.status).toBe(401);

    // 9. Logout session invalidation
    const accountantMeBefore = await apiCall('/api/v1/auth/me', { token: accountantToken });
    expect(accountantMeBefore.status).toBe(200);
    await apiCall('/api/v1/auth/logout', { method: 'POST', token: accountantToken, body: { logoutAll: true } });
    const accountantMeAfter = await apiCall('/api/v1/auth/me', { token: accountantToken });
    expect(accountantMeAfter.status).toBe(401);

    // 10. Brute-force lockout after 5 wrong passwords
    for (let i = 0; i < 5; i += 1) {
      const fail = await apiCall('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: 'readonly@masqtrading.test', password: 'WrongPassword1' },
      });
      expect(fail.status).toBe(401);
    }
    const lockedAttempt = await apiCall('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: 'readonly@masqtrading.test', password: 'ReadPassword123' },
    });
    expect(lockedAttempt.status).toBe(429);
    expect(lockedAttempt.json.error?.code).toBe('ACCOUNT_TEMPORARILY_LOCKED');
  }, 15_000);
});
