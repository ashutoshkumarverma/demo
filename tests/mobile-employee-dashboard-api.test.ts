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

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test-mobile-dashboard.db');
const testDbUrl = 'file:./test-mobile-dashboard.db';
const testStorageDir = path.resolve(process.cwd(), 'storage', 'test-mobile-dashboard-vault');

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

describe('Phase 11 — Employee Mobile Dashboard API (/api/v1/purchases/dashboard)', () => {
  let adminToken = '';
  let exec1Token = '';
  let exec2Token = '';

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
    const brandId = samsung.id;
    const modelId = s24.id;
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
        email: 'admin@masqtrading.in',
        phone: '+919800000010',
        password: 'Password@1234',
      },
    });
    adminToken = boot.json.data!.accessToken;

    const createUser = async (email: string, phone: string, name: string) => {
      const created = await apiCall<{ id: string }>('/api/v1/users', {
        method: 'POST',
        token: adminToken,
        body: {
          fullName: name,
          email,
          phone,
          password: 'Password@1234',
          branchName: 'Noida HQ',
          maxPurchaseLimit: 500000,
          roleCodes: ['PURCHASE_EXECUTIVE'],
        },
      });
      expect(created.status).toBe(201);
      const login = await apiCall<{ accessToken: string }>('/api/v1/auth/login', {
        method: 'POST',
        body: { identifier: email, password: 'Password@1234' },
      });
      return login.json.data!.accessToken;
    };

    exec1Token = await createUser('exec1@masqtrading.in', '+919800000011', 'Buyer One');
    exec2Token = await createUser('exec2@masqtrading.in', '+919800000012', 'Buyer Two');

    const sellerRes = await apiCall<{ id: string }>('/api/v1/sellers', {
      method: 'POST',
      token: exec1Token,
      body: {
        sellerType: 'INDIVIDUAL',
        fullName: 'Vikram Singh',
        primaryPhone: '+919899990001',
        address: { line1: 'Sector 18', city: 'Noida', state: 'Uttar Pradesh', postalCode: '201301' },
      },
    });
    const sellerId = sellerRes.json.data!.id;

    // Create 1 server draft purchase for Buyer One and 1 draft purchase for Buyer Two
    const p1 = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: exec1Token,
      body: {
        idempotencyKey: 'exec1-pur-1',
        sellerId,
        paymentMethod: 'CASH',
        submitMode: 'SAVE_DRAFT',
        devices: [
          {
            brandId,
            modelId,
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '356938035643809',
            agreedUnitPrice: 19000,
            functionalChecks: { screenOk: true, batteryOk: true, cameraOk: true, accountLockCleared: true },
          },
        ],
      },
    });
    expect(p1.status).toBe(201);

    const p2 = await apiCall('/api/v1/purchases', {
      method: 'POST',
      token: exec2Token,
      body: {
        idempotencyKey: 'exec2-pur-1',
        sellerId,
        paymentMethod: 'CASH',
        submitMode: 'SAVE_DRAFT',
        devices: [
          {
            brandId,
            modelId,
            conditionGrade: 'GRADE_B_GOOD',
            imei1: '353918056789015',
            agreedUnitPrice: 22000,
            functionalChecks: { screenOk: true, batteryOk: true, cameraOk: true, accountLockCleared: true },
          },
        ],
      },
    });
    expect(p2.status).toBe(201);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectPrisma();
    if (fs.existsSync(testDbFile)) fs.rmSync(testDbFile, { force: true });
    if (fs.existsSync(testStorageDir)) fs.rmSync(testStorageDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated requests with 401 and scopes employee dashboard metrics by role', async () => {
    const unauth = await apiCall('/api/v1/purchases/dashboard');
    expect(unauth.status).toBe(401);

    const exec1Dash = await apiCall<{
      todaysPurchases: number;
      draftCount: number;
      pendingTasks: number;
      recentPurchases: unknown[];
    }>('/api/v1/purchases/dashboard', { token: exec1Token });
    expect(exec1Dash.status).toBe(200);
    expect(exec1Dash.json.data?.todaysPurchases).toBe(1);
    expect(exec1Dash.json.data?.draftCount).toBe(1);
    expect(exec1Dash.json.data?.recentPurchases).toHaveLength(1);

    const adminDash = await apiCall<{
      todaysPurchases: number;
      draftCount: number;
      recentPurchases: unknown[];
    }>('/api/v1/purchases/dashboard', { token: adminToken });
    expect(adminDash.status).toBe(200);
    expect(adminDash.json.data?.todaysPurchases).toBe(2);
    expect(adminDash.json.data?.draftCount).toBe(2);
    expect(adminDash.json.data?.recentPurchases).toHaveLength(2);
  });
});
