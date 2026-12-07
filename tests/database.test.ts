import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { maskSensitiveIdentifier, validateImeiLuhn } from '../packages/shared-types/src/index.ts';
import { runSeed } from '../prisma/seed.ts';

const testDbFile = path.resolve(process.cwd(), 'prisma', 'test.db');
const testDbUrl = 'file:./test.db';

const prisma = new PrismaClient({
  datasources: { db: { url: testDbUrl } },
});

describe('MAS Q TRADING Database Schema & Relationship Verification', () => {
  const testRunSuffix = crypto.randomBytes(4).toString('hex');

  beforeAll(async () => {
    if (fs.existsSync(testDbFile)) {
      fs.rmSync(testDbFile, { force: true });
    }
    execFileSync('npx', ['prisma', 'migrate', 'deploy', '--schema=prisma/schema.prisma'], {
      env: { ...process.env, DATABASE_URL: testDbUrl },
      stdio: 'pipe',
    });
    await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON;');
    await runSeed(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    if (fs.existsSync(testDbFile)) {
      fs.rmSync(testDbFile, { force: true });
    }
  });

  it('validates Luhn IMEI algorithm and identifier masking rules', () => {
    expect(validateImeiLuhn('356938035643809').isLuhnValid).toBe(true);
    expect(validateImeiLuhn('356938035643800').isLuhnValid).toBe(false);
    expect(validateImeiLuhn('12345').isFormatValid).toBe(false);
    expect(maskSensitiveIdentifier('1234 5678 9012')).toBe('XXXX-XXXX-9012');
  });

  it('verifies seeded RBAC roles, permissions, terms, templates, and catalog', async () => {
    const [roles, permissions, activeTerms, templates, brands] = await Promise.all([
      prisma.role.findMany({ include: { rolePermissions: true } }),
      prisma.permission.count(),
      prisma.termsVersion.findFirst({ where: { isActive: true } }),
      prisma.documentTemplate.count(),
      prisma.brand.findMany({ include: { models: true } }),
    ]);

    expect(roles.length).toBeGreaterThanOrEqual(5);
    expect(permissions).toBeGreaterThanOrEqual(20);
    const superAdmin = roles.find((r) => r.code === 'SUPER_ADMIN');
    expect(superAdmin?.rolePermissions.length).toBe(permissions);
    expect(activeTerms?.versionCode).toBe('v1.0');
    expect(templates).toBeGreaterThanOrEqual(2);
    expect(brands.length).toBeGreaterThanOrEqual(3);
  });

  it('enforces foreign keys, multi-device purchases, multi-IMEI records, privacy-safe KYC, status history, terms, signatures, receipts, challans, and audit logs', async () => {
    const employeeRole = await prisma.role.findUniqueOrThrow({ where: { code: 'EMPLOYEE' } });
    const brand = await prisma.brand.findUniqueOrThrow({ where: { slug: 'apple' } });
    const model = await prisma.deviceModel.findFirstOrThrow({ where: { brandId: brand.id } });
    const activeTerms = await prisma.termsVersion.findFirstOrThrow({ where: { isActive: true } });
    const receiptTemplate = await prisma.documentTemplate.findUniqueOrThrow({
      where: { templateCode: 'TPL-RECEIPT-DEFAULT' },
    });

    const result = await prisma.$transaction(async (tx) => {
      // 1. Employee user + role assignment
      const employee = await tx.user.create({
        data: {
          employeeCode: `MQT-EMP-${testRunSuffix}`,
          fullName: 'Test Buyer',
          email: `buyer.${testRunSuffix}@masqtrading.local`,
          phone: `+9198000${testRunSuffix.slice(0, 5)}`,
          passwordHash: 'hashed_placeholder_for_test',
          status: 'ACTIVE',
        },
      });
      await tx.userRole.create({
        data: { userId: employee.id, roleId: employeeRole.id },
      });

      // 2. Party + Seller + Address + Privacy-Safe KYC + Consent
      const party = await tx.party.create({
        data: {
          partyCode: `MQT-PTY-${testRunSuffix}`,
          partyType: 'DEALER',
          legalName: `Metro Mobiles ${testRunSuffix}`,
          primaryPhone: `+9197000${testRunSuffix.slice(0, 5)}`,
        },
      });

      const seller = await tx.seller.create({
        data: {
          sellerCode: `MQT-SEL-${testRunSuffix}`,
          partyId: party.id,
          sellerType: 'DEALER',
          fullName: `Seller Rep ${testRunSuffix}`,
          primaryPhone: `+9196000${testRunSuffix.slice(0, 5)}`,
        },
      });

      await tx.sellerAddress.create({
        data: {
          sellerId: seller.id,
          addressType: 'BUSINESS',
          line1: 'Shop 12, Tech Plaza',
          city: 'Mumbai',
          state: 'Maharashtra',
          isPrimary: true,
        },
      });

      const verification = await tx.sellerVerification.create({
        data: {
          verificationRef: `MQT-KYC-${testRunSuffix}`,
          sellerId: seller.id,
          documentType: 'DIGILOCKER_NATIONAL_ID',
          verificationProvider: 'DIGILOCKER',
          providerReferenceId: `dl_tok_${testRunSuffix}`,
          maskedIdentifier: maskSensitiveIdentifier('987654321098'),
          status: 'VERIFIED',
          verifiedByUserId: employee.id,
          verifiedAt: new Date(),
        },
      });

      await tx.verificationConsent.create({
        data: {
          consentRef: `MQT-CON-${testRunSuffix}`,
          sellerId: seller.id,
          verificationId: verification.id,
          purpose: 'Used Mobile Procurement KYC Verification',
          consentText: 'Seller consents to tokenized identity verification.',
        },
      });

      // 3. Two independent devices + multiple IMEIs + file metadata
      const dev1 = await tx.device.create({
        data: {
          deviceCode: `MQT-DEV-1-${testRunSuffix}`,
          brandId: brand.id,
          modelId: model.id,
          conditionGrade: 'GRADE_A_MINT',
          functionalChecks: JSON.stringify({ screen: true, icloudCleared: true }),
        },
      });
      const dev2 = await tx.device.create({
        data: {
          deviceCode: `MQT-DEV-2-${testRunSuffix}`,
          brandId: brand.id,
          modelId: model.id,
          conditionGrade: 'GRADE_B_GOOD',
          functionalChecks: JSON.stringify({ screen: true, icloudCleared: true }),
        },
      });

      // One device with 2 IMEIs (IMEI-1 and IMEI-2)
      await tx.deviceImei.createMany({
        data: [
          { deviceId: dev1.id, slotIndex: 1, imeiNumber: '356938035643809', isValidLuhn: true, isPrimary: true },
          { deviceId: dev1.id, slotIndex: 2, imeiNumber: '356938035643817', isValidLuhn: true, isPrimary: false },
          { deviceId: dev2.id, slotIndex: 1, imeiNumber: '356938035643825', isValidLuhn: true, isPrimary: true },
        ],
      });

      // Also verify legitimate multi-record IMEI (same IMEI across historical repurchase record is NOT blocked by DB)
      const dev3Historical = await tx.device.create({
        data: {
          deviceCode: `MQT-DEV-3-${testRunSuffix}`,
          brandId: brand.id,
          modelId: model.id,
          conditionGrade: 'GRADE_B_GOOD',
          functionalChecks: JSON.stringify({ screen: true }),
        },
      });
      await tx.deviceImei.create({
        data: {
          deviceId: dev3Historical.id,
          slotIndex: 1,
          imeiNumber: '356938035643809',
          recordStatus: 'HISTORICAL_REPURCHASE',
          duplicateDisposition: 'LEGITIMATE_MULTI_RECORD',
          overrideReason: 'Resold and legitimately repurchased after 6 months',
          overrideApprovedById: employee.id,
        },
      });

      const sigFile = await tx.fileMetadata.create({
        data: {
          referenceNumber: `MQT-DOC-SIG-${testRunSuffix}`,
          category: 'SIGNATURE_PNG',
          storageKey: `signatures/${testRunSuffix}.png`,
          originalName: 'seller-sig.png',
          mimeType: 'image/png',
          sizeBytes: 1024,
          sha256Checksum: crypto.createHash('sha256').update('sig').digest('hex'),
          uploadedByUserId: employee.id,
        },
      });

      const imgFile = await tx.fileMetadata.create({
        data: {
          referenceNumber: `MQT-DOC-IMG-${testRunSuffix}`,
          category: 'DEVICE_IMAGE',
          storageKey: `devices/${testRunSuffix}.jpg`,
          originalName: 'front.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 2048,
          sha256Checksum: crypto.createHash('sha256').update('img').digest('hex'),
          uploadedByUserId: employee.id,
        },
      });

      await tx.deviceImage.create({
        data: { deviceId: dev1.id, fileId: imgFile.id, slot: 'FRONT_SCREEN', sortOrder: 1 },
      });

      // 4. Multi-device purchase + status history + terms acceptance + signature + receipt
      const purchase = await tx.purchase.create({
        data: {
          transactionNumber: `MQT-PUR-${testRunSuffix}`,
          sellerId: seller.id,
          partyId: party.id,
          createdByUserId: employee.id,
          status: 'COMPLETED',
          subtotalAmount: '57500.00',
          totalAmount: '57500.00',
          paymentMethod: 'BANK_TRANSFER',
        },
      });

      await tx.purchaseItem.createMany({
        data: [
          { purchaseId: purchase.id, deviceId: dev1.id, agreedUnitPrice: '31000.00' },
          { purchaseId: purchase.id, deviceId: dev2.id, agreedUnitPrice: '26500.00' },
        ],
      });

      await tx.purchaseStatusHistory.create({
        data: {
          purchaseId: purchase.id,
          fromStatus: 'DRAFT',
          toStatus: 'COMPLETED',
          changedByUserId: employee.id,
          reason: 'Completed with verified KYC and seller signature',
        },
      });

      await tx.termsAcceptance.create({
        data: {
          purchaseId: purchase.id,
          sellerId: seller.id,
          termsVersionId: activeTerms.id,
          acceptedByName: seller.fullName,
          snapshotHash: activeTerms.contentHash,
        },
      });

      await tx.digitalSignature.create({
        data: {
          signatureRef: `MQT-SIG-${testRunSuffix}`,
          purchaseId: purchase.id,
          signerRole: 'SELLER',
          signerName: seller.fullName,
          fileId: sigFile.id,
        },
      });

      const receiptFile = await tx.fileMetadata.create({
        data: {
          referenceNumber: `MQT-DOC-RCP-${testRunSuffix}`,
          category: 'PURCHASE_RECEIPT_PDF',
          storageKey: `receipts/${testRunSuffix}.pdf`,
          originalName: 'receipt.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 4096,
          sha256Checksum: crypto.createHash('sha256').update('pdf').digest('hex'),
          uploadedByUserId: employee.id,
        },
      });

      await tx.purchaseReceipt.create({
        data: {
          receiptNumber: `MQT-RCP-${testRunSuffix}`,
          verificationCode: `MQT-VER-${testRunSuffix}`,
          purchaseId: purchase.id,
          fileId: receiptFile.id,
          templateId: receiptTemplate.id,
          generatedByUserId: employee.id,
          pdfSha256Checksum: receiptFile.sha256Checksum,
        },
      });

      // 5. Delivery Challan + Challan Items
      const challan = await tx.deliveryChallan.create({
        data: {
          challanNumber: `MQT-DC-${testRunSuffix}`,
          purpose: 'DEALER_PICKUP',
          status: 'DISPATCHED',
          partyId: party.id,
          fromLocation: 'Dealer Shop',
          toLocation: 'MAS Q Head Office',
          handlerName: employee.fullName,
          createdByUserId: employee.id,
          dispatchedAt: new Date(),
        },
      });

      await tx.challanItem.createMany({
        data: [
          { challanId: challan.id, deviceId: dev1.id },
          { challanId: challan.id, deviceId: dev2.id },
        ],
      });

      // 6. Audit Log & Notification
      await tx.auditLog.create({
        data: {
          actorUserId: employee.id,
          actorRole: 'EMPLOYEE',
          action: 'PURCHASE_COMPLETED',
          entityType: 'Purchase',
          entityId: purchase.id,
          afterJson: JSON.stringify({ transactionNumber: purchase.transactionNumber }),
        },
      });

      await tx.notification.create({
        data: {
          recipientUserId: employee.id,
          type: 'PURCHASE_COMPLETED',
          title: 'Receipt Generated',
          message: `Receipt generated for ${purchase.transactionNumber}`,
          entityType: 'Purchase',
          entityId: purchase.id,
        },
      });

      return purchase.id;
    });

    const loadedPurchase = await prisma.purchase.findUniqueOrThrow({
      where: { id: result },
      include: {
        items: { include: { device: { include: { imeis: true, images: true } } } },
        statusHistory: true,
        termsAcceptance: { include: { termsVersion: true } },
        signatures: true,
        receipts: true,
        seller: { include: { verifications: true, addresses: true } },
      },
    });

    expect(loadedPurchase.items).toHaveLength(2);
    expect(loadedPurchase.totalAmount.toFixed(2)).toBe('57500.00');
    expect(loadedPurchase.items[0].device.imeis.length).toBeGreaterThanOrEqual(1);
    expect(loadedPurchase.termsAcceptance?.termsVersion.versionCode).toBe('v1.0');
    expect(loadedPurchase.signatures).toHaveLength(1);
    expect(loadedPurchase.receipts).toHaveLength(1);
    expect(loadedPurchase.seller.verifications[0].maskedIdentifier).toBe('XXXX-XXXX-1098');

    // Verify historical/multi-record IMEI business lookup sees 2 records for 356938035643809
    const imeiMatches = await prisma.deviceImei.findMany({
      where: { imeiNumber: '356938035643809' },
    });
    expect(imeiMatches.length).toBeGreaterThanOrEqual(2);
  });

  it('rejects broken foreign-key inserts (referential integrity enforced)', async () => {
    await expect(
      prisma.purchase.create({
        data: {
          transactionNumber: `MQT-BAD-${testRunSuffix}`,
          sellerId: 'non_existent_seller_id',
          createdByUserId: 'non_existent_user_id',
        },
      }),
    ).rejects.toThrow();
  });
});
