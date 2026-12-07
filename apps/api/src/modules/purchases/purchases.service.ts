import crypto from 'node:crypto';
import type {
  AcceptanceModeType,
  ConditionGradeType,
  DeviceImageSlotType,
  PaymentMethodType,
  PurchaseStatusType,
} from '@masq/api-contracts';
import { ImeiDuplicateStatus, validateImeiLuhn } from '@masq/shared-types';
import { loadEnvironment } from '../../../../../infrastructure/env/env.schema.ts';
import { createStorageProvider } from '../../../../../infrastructure/storage/storage.provider.ts';
import { AppHttpError } from '../../common/api-response.ts';
import { buildPaginationMeta, parseDateRange, parseListQuery } from '../../common/pagination.ts';
import { sanitizeText, validateUploadMetadata } from '../../common/sanitize.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import type { AuthenticatedPrincipal } from '../auth/auth.guard.ts';
import { verifyMagicBytes } from '../documents/documents.controller.ts';
import { ReceiptsService } from '../receipts/receipts.service.ts';
import { TermsService } from '../terms/terms.service.ts';

export interface PurchaseDeviceInput {
  brandId: string;
  modelId: string;
  color?: string;
  serialNumber?: string;
  conditionGrade: ConditionGradeType;
  functionalChecks: Record<string, boolean>;
  accessoriesIncluded?: Record<string, boolean>;
  notes?: string;
  imei1: string;
  imei2?: string;
  agreedUnitPrice: number;
  itemRemarks?: string;
  images: Array<{
    fileId: string;
    slot: DeviceImageSlotType;
  }>;
  imeiOverrideReason?: string;
}

export interface CreatePurchaseInput {
  idempotencyKey?: string;
  sellerId: string;
  partyId?: string;
  branchName?: string;
  paymentMethod: PaymentMethodType;
  paymentReference?: string;
  adjustmentAmount?: number;
  adjustmentReason?: string;
  remarks?: string;
  declarationConfirmed?: boolean;
  termsAccepted?: boolean;
  sellerReviewedCompleteText?: boolean;
  acceptanceMode?: string;
  acceptedByName?: string;
  employeeConfirmationNote?: string;
  sellerSignatureBase64?: string;
  sellerSignatureFileId?: string;
  employeeSignatureBase64?: string;
  submitMode?: 'SAVE_DRAFT' | 'SUBMIT';
  devices: PurchaseDeviceInput[];
}

function generateTransactionNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MQT-PUR-${y}${m}${d}-${rand}`;
}

export class PurchasesService {
  private readonly termsService = new TermsService();
  private readonly receiptsService = new ReceiptsService();

  private async storeSignatureImage(
    base64Input: string,
    signerName: string,
    signerRole: 'SELLER' | 'EMPLOYEE',
    principal: AuthenticatedPrincipal,
  ) {
    const mimeMatch = base64Input.match(/^data:(image\/(?:png|jpeg));base64,/i);
    const mimeType = (mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png') as 'image/png' | 'image/jpeg';
    const stripped = base64Input.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, '').trim();
    const buf = Buffer.from(stripped, 'base64');

    const metaCheck = validateUploadMetadata(mimeType, buf.byteLength);
    if (!metaCheck.valid || !verifyMagicBytes(mimeType, buf)) {
      throw new AppHttpError(
        400,
        'INVALID_SIGNATURE_IMAGE',
        `Signature for ${signerRole} must be a valid PNG or JPEG image.`,
      );
    }

    const env = loadEnvironment();
    const storage = createStorageProvider('local', env.LOCAL_STORAGE_DIR);
    const now = new Date();
    const monthPrefix = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const ext = mimeType === 'image/jpeg' ? 'jpg' : 'png';
    const stored = await storage.saveObject(`signature_png/${monthPrefix}/${crypto.randomUUID()}.${ext}`, buf);

    const prisma = getPrismaClient();
    const fileMeta = await prisma.fileMetadata.create({
      data: {
        referenceNumber: `MQT-DOC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        category: 'SIGNATURE_PNG',
        storageDriver: stored.storageDriver,
        storageKey: stored.storageKey,
        originalName: `${signerRole.toLowerCase()}-signature-${sanitizeText(signerName).replace(/\s+/g, '_')}.${ext}`,
        mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        uploadedByUserId: principal.id,
      },
    });
    return fileMeta;
  }

  async getActiveTerms() {
    return this.termsService.getActiveTerms();
  }

  async getEmployeeDashboardSummary(principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadAll = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    const canReadOwn = principal.permissions.includes('purchases:read_own');
    if (!canReadAll && !canReadOwn) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Missing permission to view purchase dashboard metrics.');
    }

    const scopeWhere = canReadAll ? {} : { createdByUserId: principal.id };
    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));

    const [
      todaysPurchases,
      todaysAgg,
      draftCount,
      pendingVerifications,
      pendingApprovals,
      completedTransactions,
      unreadNotifications,
      recentPurchases,
    ] = await Promise.all([
      prisma.purchase.count({ where: { ...scopeWhere, purchasedAt: { gte: startOfToday } } }),
      prisma.purchase.aggregate({
        where: {
          ...scopeWhere,
          purchasedAt: { gte: startOfToday },
          status: { notIn: ['CANCELLED', 'REJECTED', 'VOIDED'] },
        },
        _sum: { totalAmount: true },
      }),
      prisma.purchase.count({ where: { ...scopeWhere, status: 'DRAFT' } }),
      prisma.purchase.count({ where: { ...scopeWhere, status: 'PENDING_VERIFICATION' } }),
      prisma.purchase.count({ where: { ...scopeWhere, status: 'PENDING_APPROVAL' } }),
      prisma.purchase.count({ where: { ...scopeWhere, status: 'COMPLETED' } }),
      prisma.notification.count({ where: { recipientUserId: principal.id, isRead: false } }),
      prisma.purchase.findMany({
        where: scopeWhere,
        take: 5,
        orderBy: { purchasedAt: 'desc' },
        include: {
          seller: {
            select: {
              id: true,
              sellerCode: true,
              fullName: true,
              sellerType: true,
              verifications: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } },
            },
          },
          createdBy: { select: { id: true, employeeCode: true, fullName: true } },
          termsAcceptance: { select: { id: true } },
          _count: { select: { items: true } },
        },
      }),
    ]);

    return {
      todaysPurchases,
      todaysPurchaseValue: Number(todaysAgg._sum.totalAmount ?? 0).toFixed(2),
      pendingTasks: draftCount + pendingVerifications + pendingApprovals,
      pendingApprovals,
      pendingVerifications,
      draftCount,
      completedTransactions,
      unreadNotifications,
      recentPurchases: recentPurchases.map((p) => ({
        id: p.id,
        transactionNumber: p.transactionNumber,
        sellerId: p.sellerId,
        sellerName: p.seller.fullName,
        sellerCode: p.seller.sellerCode,
        sellerType: p.seller.sellerType,
        sellerVerificationStatus: p.seller.verifications[0]?.status ?? 'NOT_STARTED',
        employeeId: p.createdByUserId,
        employeeName: p.createdBy.fullName,
        employeeCode: p.createdBy.employeeCode,
        branchName: p.branchName,
        status: p.status as PurchaseStatusType,
        deviceCount: p._count.items,
        subtotalAmount: p.subtotalAmount.toFixed(2),
        adjustmentAmount: p.adjustmentAmount.toFixed(2),
        totalAmount: p.totalAmount.toFixed(2),
        paymentMethod: p.paymentMethod as PaymentMethodType,
        paymentReference: p.paymentReference,
        termsAccepted: Boolean(p.termsAcceptance),
        declarationConfirmed: p.declarationConfirmed,
        purchasedAt: p.purchasedAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  async listPurchases(query: Record<string, unknown>, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadAll = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    const canReadOwn = principal.permissions.includes('purchases:read_own');
    if (!canReadAll && !canReadOwn) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Missing permission to view purchase transactions.');
    }

    const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
      query,
      ['purchasedAt', 'createdAt', 'totalAmount', 'status', 'transactionNumber', 'paymentMethod'],
      'purchasedAt',
    );

    const statusFilter = typeof query.status === 'string' && query.status ? query.status : undefined;
    const sellerIdFilter = typeof query.sellerId === 'string' && query.sellerId ? query.sellerId : undefined;
    const paymentMethodFilter =
      typeof query.paymentMethod === 'string' && query.paymentMethod ? query.paymentMethod : undefined;
    const dateRange = parseDateRange(query);

    const where = {
      ...(canReadAll ? {} : { createdByUserId: principal.id }),
      ...(statusFilter ? { status: statusFilter as PurchaseStatusType } : {}),
      ...(sellerIdFilter ? { sellerId: sellerIdFilter } : {}),
      ...(paymentMethodFilter ? { paymentMethod: paymentMethodFilter as PaymentMethodType } : {}),
      ...(dateRange ? { purchasedAt: dateRange } : {}),
      ...(search
        ? {
            OR: [
              { transactionNumber: { contains: search } },
              { seller: { fullName: { contains: search } } },
              { seller: { sellerCode: { contains: search } } },
              { items: { some: { device: { imeis: { some: { imeiNumber: { contains: search } } } } } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.purchase.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          seller: {
            select: {
              id: true,
              sellerCode: true,
              fullName: true,
              sellerType: true,
              verifications: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } },
            },
          },
          createdBy: { select: { id: true, fullName: true, employeeCode: true } },
          termsAcceptance: { select: { id: true, acceptedAt: true } },
          _count: { select: { items: true } },
        },
      }),
      prisma.purchase.count({ where }),
    ]);

    return {
      items: items.map((p) => ({
        id: p.id,
        transactionNumber: p.transactionNumber,
        sellerId: p.sellerId,
        sellerName: p.seller.fullName,
        sellerCode: p.seller.sellerCode,
        sellerType: p.seller.sellerType,
        sellerVerificationStatus: p.seller.verifications[0]?.status ?? 'NOT_STARTED',
        employeeId: p.createdByUserId,
        employeeName: p.createdBy.fullName,
        employeeCode: p.createdBy.employeeCode,
        branchName: p.branchName,
        status: p.status as PurchaseStatusType,
        deviceCount: p._count.items,
        subtotalAmount: p.subtotalAmount.toFixed(2),
        adjustmentAmount: p.adjustmentAmount.toFixed(2),
        totalAmount: p.totalAmount.toFixed(2),
        paymentMethod: p.paymentMethod as PaymentMethodType,
        paymentReference: p.paymentReference,
        termsAccepted: Boolean(p.termsAcceptance),
        declarationConfirmed: p.declarationConfirmed,
        purchasedAt: p.purchasedAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
      })),
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async getPurchaseById(purchaseId: string, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadAll = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    const canReadOwn = principal.permissions.includes('purchases:read_own');
    const canReadSensitiveSeller =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('sellers:sensitive_read');

    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: {
        seller: {
          include: {
            addresses: { where: { deletedAt: null, isPrimary: true }, take: 1 },
            verifications: { orderBy: { createdAt: 'desc' }, take: 3 },
          },
        },
        createdBy: { select: { id: true, employeeCode: true, fullName: true, branchName: true } },
        approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
        correctionOfPurchase: { select: { id: true, transactionNumber: true, status: true } },
        correctedReissues: { select: { id: true, transactionNumber: true, status: true } },
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            device: {
              include: {
                brand: { select: { id: true, name: true } },
                model: { select: { id: true, name: true, storageSpec: true, ramSpec: true } },
                imeis: { orderBy: { slotIndex: 'asc' } },
                images: {
                  orderBy: { sortOrder: 'asc' },
                  include: { file: true },
                },
                challanItems: {
                  include: {
                    challan: {
                      select: {
                        id: true,
                        challanNumber: true,
                        verificationCode: true,
                        purpose: true,
                        documentType: true,
                        status: true,
                        challanDate: true,
                        dispatchingPartyName: true,
                        fromLocation: true,
                        receivingPartyName: true,
                        toLocation: true,
                        transportMode: true,
                        courierName: true,
                        trackingReference: true,
                        reprintCount: true,
                        dispatchedAt: true,
                        fileId: true,
                        deletedAt: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        statusHistory: {
          orderBy: { createdAt: 'asc' },
          include: { changedBy: { select: { id: true, fullName: true, employeeCode: true } } },
        },
        termsAcceptance: {
          include: {
            termsVersion: { select: { versionCode: true, title: true } },
            employeeConfirmedBy: { select: { id: true, fullName: true, employeeCode: true } },
            signature: { select: { id: true, fileId: true } },
          },
        },
        signatures: {
          include: { file: { select: { id: true, referenceNumber: true, originalName: true } } },
        },
        receipts: {
          orderBy: { version: 'desc' },
          include: {
            generatedBy: { select: { id: true, fullName: true, employeeCode: true } },
            reissueOfReceipt: { select: { receiptNumber: true } },
          },
        },
      },
    });

    if (!purchase) {
      throw new AppHttpError(404, 'PURCHASE_NOT_FOUND', 'Purchase transaction not found.');
    }

    if (!canReadAll && !(canReadOwn && purchase.createdByUserId === principal.id)) {
      throw new AppHttpError(403, 'FORBIDDEN', 'You do not have permission to view this purchase transaction.');
    }

    const auditLogs = await prisma.auditLog.findMany({
      where: { entityType: 'Purchase', entityId: purchase.id },
      orderBy: { createdAt: 'asc' },
      include: { actor: { select: { id: true, fullName: true, employeeCode: true } } },
    });

    const challanMap = new Map<
      string,
      {
        id: string;
        challanNumber: string;
        verificationCode: string | null;
        purpose: string;
        documentType: string;
        status: string;
        challanDate: string;
        dispatchingPartyName: string;
        fromLocation: string;
        receivingPartyName: string;
        toLocation: string;
        transportMode: string;
        courierName: string | null;
        trackingReference: string | null;
        reprintCount: number;
        dispatchedAt: string | null;
        contentUrl: string | null;
        downloadUrl: string | null;
      }
    >();

    for (const item of purchase.items) {
      for (const ci of item.device.challanItems) {
        if (!ci.challan.deletedAt && !challanMap.has(ci.challan.id)) {
          challanMap.set(ci.challan.id, {
            id: ci.challan.id,
            challanNumber: ci.challan.challanNumber,
            verificationCode: ci.challan.verificationCode,
            purpose: ci.challan.purpose,
            documentType: ci.challan.documentType,
            status: ci.challan.status,
            challanDate: ci.challan.challanDate.toISOString(),
            dispatchingPartyName: ci.challan.dispatchingPartyName,
            fromLocation: ci.challan.fromLocation,
            receivingPartyName: ci.challan.receivingPartyName,
            toLocation: ci.challan.toLocation,
            transportMode: ci.challan.transportMode,
            courierName: ci.challan.courierName,
            trackingReference: ci.challan.trackingReference,
            reprintCount: ci.challan.reprintCount,
            dispatchedAt: ci.challan.dispatchedAt?.toISOString() ?? null,
            contentUrl: ci.challan.fileId ? `/api/v1/documents/files/${ci.challan.fileId}/content` : null,
            downloadUrl: ci.challan.fileId ? `/api/v1/documents/files/${ci.challan.fileId}/content?download=1` : null,
          });
        }
      }
    }

    const maskedPhone =
      purchase.seller.primaryPhone.length > 4
        ? `${'*'.repeat(Math.max(4, purchase.seller.primaryPhone.length - 4))}${purchase.seller.primaryPhone.slice(-4)}`
        : '****';

    return {
      id: purchase.id,
      transactionNumber: purchase.transactionNumber,
      idempotencyKey: purchase.idempotencyKey,
      status: purchase.status,
      branchName: purchase.branchName,
      currencyCode: purchase.currencyCode,
      subtotalAmount: purchase.subtotalAmount.toFixed(2),
      adjustmentAmount: purchase.adjustmentAmount.toFixed(2),
      adjustmentReason: purchase.adjustmentReason,
      taxAmount: purchase.taxAmount.toFixed(2),
      totalAmount: purchase.totalAmount.toFixed(2),
      paymentMethod: purchase.paymentMethod,
      paymentReference: purchase.paymentReference,
      declarationConfirmed: purchase.declarationConfirmed,
      remarks: purchase.remarks,
      purchasedAt: purchase.purchasedAt.toISOString(),
      approvedAt: purchase.approvedAt?.toISOString() ?? null,
      voidedAt: purchase.voidedAt?.toISOString() ?? null,
      voidReason: purchase.voidReason,
      correctionOfPurchase: purchase.correctionOfPurchase,
      correctedReissues: purchase.correctedReissues,
      createdAt: purchase.createdAt.toISOString(),
      updatedAt: purchase.updatedAt.toISOString(),
      createdBy: purchase.createdBy,
      approvedBy: purchase.approvedBy,
      seller: {
        id: purchase.seller.id,
        sellerCode: purchase.seller.sellerCode,
        fullName: purchase.seller.fullName,
        businessName: purchase.seller.businessName,
        sellerType: purchase.seller.sellerType,
        primaryPhone: canReadSensitiveSeller ? purchase.seller.primaryPhone : maskedPhone,
        status: purchase.seller.status,
        city: purchase.seller.addresses[0]?.city ?? null,
        state: purchase.seller.addresses[0]?.state ?? null,
        postalCode: purchase.seller.addresses[0]?.postalCode ?? null,
        latestVerificationStatus: purchase.seller.verifications[0]?.status ?? 'NOT_STARTED',
        verifications: purchase.seller.verifications.map((v) => ({
          id: v.id,
          verificationRef: v.verificationRef,
          verificationProvider: v.verificationProvider,
          maskedIdentifier: v.maskedIdentifier,
          isSandboxVerification: v.isSandboxVerification,
          status: v.status,
          verifiedAt: v.verifiedAt?.toISOString() ?? null,
        })),
      },
      items: purchase.items.map((item) => ({
        id: item.id,
        agreedUnitPrice: item.agreedUnitPrice.toFixed(2),
        itemRemarks: item.itemRemarks,
        device: {
          id: item.device.id,
          deviceCode: item.device.deviceCode,
          brand: item.device.brand,
          model: item.device.model,
          color: item.device.color,
          serialNumber: item.device.serialNumber,
          conditionGrade: item.device.conditionGrade,
          functionalChecks: JSON.parse(item.device.functionalChecks) as Record<string, boolean>,
          accessoriesIncluded: item.device.accessoriesIncluded
            ? (JSON.parse(item.device.accessoriesIncluded) as Record<string, boolean>)
            : {},
          notes: item.device.notes,
          imeis: item.device.imeis.map((im) => ({
            id: im.id,
            slotIndex: im.slotIndex,
            imeiNumber: im.imeiNumber,
            isValidLuhn: im.isValidLuhn,
            isPrimary: im.isPrimary,
            recordStatus: im.recordStatus,
            duplicateDisposition: im.duplicateDisposition,
            overrideReason: im.overrideReason,
          })),
          images: item.device.images.map((img) => ({
            id: img.id,
            fileId: img.fileId,
            slot: img.slot,
            originalName: img.file.originalName,
            mimeType: img.file.mimeType,
            sizeBytes: img.file.sizeBytes,
            contentUrl: `/api/v1/documents/files/${img.fileId}/content`,
          })),
        },
      })),
      termsAcceptance: purchase.termsAcceptance
        ? {
            id: purchase.termsAcceptance.id,
            versionCode: purchase.termsAcceptance.termsVersion.versionCode,
            title: purchase.termsAcceptance.termsVersion.title,
            acceptedByName: purchase.termsAcceptance.acceptedByName,
            sellerReviewedCompleteText: purchase.termsAcceptance.sellerReviewedCompleteText,
            acceptanceMode: purchase.termsAcceptance.acceptanceMode,
            employeeConfirmedBy: purchase.termsAcceptance.employeeConfirmedBy,
            employeeConfirmedAt: purchase.termsAcceptance.employeeConfirmedAt?.toISOString() ?? null,
            employeeConfirmationNote: purchase.termsAcceptance.employeeConfirmationNote,
            signatureId: purchase.termsAcceptance.signatureId,
            signatureContentUrl: purchase.termsAcceptance.signature
              ? `/api/v1/documents/files/${purchase.termsAcceptance.signature.fileId}/content`
              : null,
            snapshotHash: purchase.termsAcceptance.snapshotHash,
            snapshotContent: purchase.termsAcceptance.snapshotContent,
            acceptedAt: purchase.termsAcceptance.acceptedAt.toISOString(),
          }
        : null,
      signatures: purchase.signatures.map((sig) => ({
        id: sig.id,
        signatureRef: sig.signatureRef,
        signerRole: sig.signerRole,
        signerName: sig.signerName,
        fileId: sig.fileId,
        contentUrl: `/api/v1/documents/files/${sig.fileId}/content`,
        signedAt: sig.signedAt.toISOString(),
      })),
      receipts: purchase.receipts.map((r) => ({
        id: r.id,
        receiptNumber: r.receiptNumber,
        verificationCode: r.verificationCode,
        fileId: r.fileId,
        version: r.version,
        issueType: r.issueType,
        status: r.status,
        reprintCount: r.reprintCount,
        lastReprintedAt: r.lastReprintedAt?.toISOString() ?? null,
        reissueOfReceiptNumber: r.reissueOfReceipt?.receiptNumber ?? null,
        pdfSha256Checksum: r.pdfSha256Checksum,
        generatedBy: r.generatedBy,
        generatedAt: r.generatedAt.toISOString(),
        contentUrl: `/api/v1/documents/files/${r.fileId}/content`,
        downloadUrl: `/api/v1/documents/files/${r.fileId}/content?download=1`,
      })),
      deliveryChallans: Array.from(challanMap.values()),
      statusHistory: purchase.statusHistory.map((sh) => ({
        id: sh.id,
        fromStatus: sh.fromStatus,
        toStatus: sh.toStatus,
        reason: sh.reason,
        changedBy: sh.changedBy,
        createdAt: sh.createdAt.toISOString(),
      })),
      auditLogs: auditLogs.map((al) => ({
        id: al.id,
        action: al.action,
        reason: al.reason,
        actor: al.actor,
        createdAt: al.createdAt.toISOString(),
      })),
    };
  }

  async createPurchase(input: CreatePurchaseInput, principal: AuthenticatedPrincipal, ipAddress?: string) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    // 1. Idempotency check (prevent accidental duplicate submission)
    if (input.idempotencyKey) {
      const existing = await prisma.purchase.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (existing) {
        return this.getPurchaseById(existing.id, principal);
      }
    }

    if (!input.devices || input.devices.length === 0) {
      throw new AppHttpError(400, 'AT_LEAST_ONE_DEVICE_REQUIRED', 'At least one mobile device is required.');
    }

    const seller = await prisma.seller.findUnique({
      where: { id: input.sellerId },
      include: { verifications: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!seller || seller.deletedAt) {
      throw new AppHttpError(404, 'SELLER_NOT_FOUND', 'Selected seller does not exist.');
    }
    if (seller.status === 'BLOCKED') {
      throw new AppHttpError(403, 'SELLER_BLOCKED', 'Cannot create a purchase for a blocked seller.');
    }

    // 2. Authorised adjustment validation
    const adjustmentAmount = Number((input.adjustmentAmount ?? 0).toFixed(2));
    const canAdjust = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:adjust');
    if (adjustmentAmount !== 0) {
      if (!canAdjust) {
        throw new AppHttpError(
          403,
          'FORBIDDEN_ADJUSTMENT',
          'Transaction-level adjustments require purchases:adjust permission.',
        );
      }
      if (!input.adjustmentReason || input.adjustmentReason.trim().length < 3) {
        throw new AppHttpError(400, 'ADJUSTMENT_REASON_REQUIRED', 'An adjustment reason is required.');
      }
    }

    // 3. Validate all devices, IMEIs (intra-purchase + DB duplicate), models, and uploaded files
    const seenBatchImeis = new Set<string>();
    const allFileIds = new Set<string>();
    let subtotalNum = 0;

    const preparedDevices: Array<{
      input: PurchaseDeviceInput;
      imei1Normalized: string;
      imei2Normalized: string | null;
      imei1Disposition: ImeiDuplicateStatus;
      imei2Disposition: ImeiDuplicateStatus | null;
      needsImeiOverrideApproval: boolean;
    }> = [];

    const canOverrideImei = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('imei:override');

    for (let idx = 0; idx < input.devices.length; idx += 1) {
      const dev = input.devices[idx];
      if (dev.agreedUnitPrice < 0 || !Number.isFinite(dev.agreedUnitPrice)) {
        throw new AppHttpError(400, 'INVALID_DEVICE_PRICE', `Device #${idx + 1} has an invalid purchase amount.`);
      }
      subtotalNum += dev.agreedUnitPrice;

      const model = await prisma.deviceModel.findFirst({
        where: { id: dev.modelId, brandId: dev.brandId, isActive: true, deletedAt: null },
      });
      if (!model) {
        throw new AppHttpError(400, 'INVALID_DEVICE_MODEL', `Device #${idx + 1} references an invalid brand/model.`);
      }

      const luhn1 = validateImeiLuhn(dev.imei1);
      if (!luhn1.isFormatValid || !luhn1.isLuhnValid) {
        throw new AppHttpError(400, 'INVALID_IMEI', `Device #${idx + 1} IMEI-1 invalid: ${luhn1.error}`);
      }
      if (seenBatchImeis.has(luhn1.normalized)) {
        throw new AppHttpError(
          400,
          'INTRA_PURCHASE_DUPLICATE',
          `IMEI ${luhn1.normalized} appears multiple times within the same purchase.`,
        );
      }
      seenBatchImeis.add(luhn1.normalized);

      let imei2Norm: string | null = null;
      if (dev.imei2 && dev.imei2.trim()) {
        const luhn2 = validateImeiLuhn(dev.imei2);
        if (!luhn2.isFormatValid || !luhn2.isLuhnValid) {
          throw new AppHttpError(400, 'INVALID_IMEI', `Device #${idx + 1} IMEI-2 invalid: ${luhn2.error}`);
        }
        if (seenBatchImeis.has(luhn2.normalized)) {
          throw new AppHttpError(
            400,
            'INTRA_PURCHASE_DUPLICATE',
            `IMEI-2 ${luhn2.normalized} duplicates another IMEI in the same purchase.`,
          );
        }
        seenBatchImeis.add(luhn2.normalized);
        imei2Norm = luhn2.normalized;
      }

      const checkDbImei = async (imeiNorm: string) => {
        const matches = await prisma.deviceImei.findMany({ where: { imeiNumber: imeiNorm } });
        const hasActive = matches.some((m) => m.recordStatus === 'ACTIVE_INVENTORY' || m.recordStatus === 'DISPATCHED');
        if (hasActive) {
          if (!dev.imeiOverrideReason || dev.imeiOverrideReason.trim().length < 4) {
            throw new AppHttpError(
              409,
              'ACTIVE_IMEI_DUPLICATE',
              `IMEI ${imeiNorm} already exists in active inventory/dispatched stock. Authorised override reason is required.`,
            );
          }
          return { disposition: ImeiDuplicateStatus.LEGITIMATE_MULTI_RECORD, requiresOverride: !canOverrideImei };
        }
        if (matches.length > 0) {
          return { disposition: ImeiDuplicateStatus.HISTORICAL_VOIDED, requiresOverride: false };
        }
        return { disposition: ImeiDuplicateStatus.CLEAR, requiresOverride: false };
      };

      const check1 = await checkDbImei(luhn1.normalized);
      const check2 = imei2Norm ? await checkDbImei(imei2Norm) : null;

      for (const img of dev.images) {
        allFileIds.add(img.fileId);
      }

      preparedDevices.push({
        input: dev,
        imei1Normalized: luhn1.normalized,
        imei2Normalized: imei2Norm,
        imei1Disposition: check1.disposition,
        imei2Disposition: check2?.disposition ?? null,
        needsImeiOverrideApproval: check1.requiresOverride || Boolean(check2?.requiresOverride),
      });
    }

    if (allFileIds.size > 0) {
      const foundFiles = await prisma.fileMetadata.findMany({
        where: { id: { in: Array.from(allFileIds) }, deletedAt: null },
        select: { id: true },
      });
      if (foundFiles.length !== allFileIds.size) {
        throw new AppHttpError(400, 'INVALID_IMAGE_REFERENCE', 'One or more device photo file IDs do not exist.');
      }
    }

    const totalNum = Number((subtotalNum + adjustmentAmount).toFixed(2));
    if (totalNum < 0) {
      throw new AppHttpError(400, 'NEGATIVE_TOTAL_AMOUNT', 'Total purchase amount cannot be negative.');
    }

    if (input.paymentMethod !== 'CASH' && input.submitMode === 'SUBMIT') {
      if (!input.paymentReference || input.paymentReference.trim().length < 3) {
        throw new AppHttpError(
          400,
          'PAYMENT_REFERENCE_REQUIRED',
          `Payment reference is required when payment method is ${input.paymentMethod}.`,
        );
      }
    }

    const submitMode = input.submitMode ?? 'SAVE_DRAFT';
    const latestKycStatus = seller.verifications[0]?.status ?? 'NOT_STARTED';
    const canApproveDirectly =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:approve');
    const maxLimit = Number(principal.maxPurchaseLimit);
    const exceedsLimit = totalNum > maxLimit;
    const anyNeedsOverrideApproval = preparedDevices.some((d) => d.needsImeiOverrideApproval);

    let initialStatus: PurchaseStatusType = 'DRAFT';
    let initialReason = 'Purchase transaction saved as draft.';

    if (submitMode === 'SUBMIT') {
      const missingPhotosIdx = preparedDevices.findIndex((d) => d.input.images.length === 0);
      if (missingPhotosIdx >= 0) {
        throw new AppHttpError(
          400,
          'MANDATORY_DEVICE_PHOTOS_MISSING',
          `Device #${missingPhotosIdx + 1} requires at least one captured photograph before submission.`,
        );
      }
      if (!input.declarationConfirmed) {
        throw new AppHttpError(400, 'DECLARATION_REQUIRED', 'Purchase ownership & condition declaration must be confirmed.');
      }
      if (!input.termsAccepted) {
        throw new AppHttpError(400, 'TERMS_ACCEPTANCE_REQUIRED', 'Seller must accept active Terms & Conditions before submission.');
      }

      if (latestKycStatus !== 'VERIFIED') {
        initialStatus = 'PENDING_VERIFICATION';
        initialReason = `Submitted while seller KYC status is ${latestKycStatus}; awaiting identity verification.`;
      } else if ((exceedsLimit && !canApproveDirectly) || anyNeedsOverrideApproval) {
        initialStatus = 'PENDING_APPROVAL';
        initialReason = exceedsLimit
          ? `Transaction total (INR ${totalNum.toFixed(2)}) exceeds buyer limit (INR ${maxLimit.toFixed(2)}).`
          : 'Authorised IMEI duplicate override requires Admin approval.';
      } else {
        initialStatus = 'COMPLETED';
        initialReason = 'All mandatory checks, KYC verification, and declarations completed.';
      }
    }

    const activeTerms = input.termsAccepted ? await this.getActiveTerms() : null;
    if (input.termsAccepted) {
      if (input.acceptanceMode === 'EMPLOYEE_CHECKBOX_ONLY' || input.sellerReviewedCompleteText === false) {
        throw new AppHttpError(
          400,
          'SELLER_PERSONAL_ACCEPTANCE_REQUIRED',
          'Employee checkbox alone cannot substitute for direct seller review and personal acceptance of the agreement.',
        );
      }
      const hasSellerSigInput = Boolean(input.sellerSignatureBase64 || input.sellerSignatureFileId);
      if (activeTerms?.requiresSellerSignature && !hasSellerSigInput) {
        throw new AppHttpError(
          400,
          'SELLER_SIGNATURE_REQUIRED',
          `Active agreement version (${activeTerms.versionCode}) requires a captured seller signature.`,
        );
      }
    }

    if (input.partyId) {
      const party = await prisma.party.findUnique({ where: { id: input.partyId } });
      if (!party || party.deletedAt || party.isBlocked) {
        throw new AppHttpError(400, 'INVALID_PARTY', 'Referenced party does not exist or is blocked.');
      }
    }

    let sellerSigFileId: string | null = input.sellerSignatureFileId ?? null;
    if (sellerSigFileId) {
      const existingSigFile = await prisma.fileMetadata.findUnique({ where: { id: sellerSigFileId } });
      if (
        !existingSigFile ||
        existingSigFile.deletedAt ||
        !['image/png', 'image/jpeg', 'image/webp'].includes(existingSigFile.mimeType)
      ) {
        throw new AppHttpError(
          400,
          'INVALID_SIGNATURE_FILE',
          'Referenced seller signature file does not exist or is not a valid image.',
        );
      }
    }
    if (input.sellerSignatureBase64) {
      const savedSig = await this.storeSignatureImage(
        input.sellerSignatureBase64,
        input.acceptedByName || seller.fullName,
        'SELLER',
        principal,
      );
      sellerSigFileId = savedSig.id;
    }
    let employeeSigFileId: string | null = null;
    if (input.employeeSignatureBase64) {
      const savedEmpSig = await this.storeSignatureImage(
        input.employeeSignatureBase64,
        principal.fullName,
        'EMPLOYEE',
        principal,
      );
      employeeSigFileId = savedEmpSig.id;
    }

    const txNumber = generateTransactionNumber();

    const createdId = await prisma.$transaction(async (tx) => {
      const purchase = await tx.purchase.create({
        data: {
          transactionNumber: txNumber,
          idempotencyKey: input.idempotencyKey ?? null,
          sellerId: seller.id,
          partyId: input.partyId ?? seller.partyId ?? null,
          createdByUserId: principal.id,
          approvedByUserId: initialStatus === 'COMPLETED' ? principal.id : null,
          approvedAt: initialStatus === 'COMPLETED' ? new Date() : null,
          branchName: sanitizeText(input.branchName || principal.branchName),
          status: initialStatus,
          subtotalAmount: subtotalNum.toFixed(2),
          adjustmentAmount: adjustmentAmount.toFixed(2),
          adjustmentReason: input.adjustmentReason ? sanitizeText(input.adjustmentReason) : null,
          totalAmount: totalNum.toFixed(2),
          paymentMethod: input.paymentMethod,
          paymentReference: input.paymentReference ? sanitizeText(input.paymentReference) : null,
          declarationConfirmed: Boolean(input.declarationConfirmed),
          remarks: input.remarks ? sanitizeText(input.remarks) : null,
        },
      });

      for (const prep of preparedDevices) {
        const dev = prep.input;
        const devCode = `MQT-DEV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const device = await tx.device.create({
          data: {
            deviceCode: devCode,
            brandId: dev.brandId,
            modelId: dev.modelId,
            color: dev.color ? sanitizeText(dev.color) : null,
            serialNumber: dev.serialNumber ? sanitizeText(dev.serialNumber) : null,
            conditionGrade: dev.conditionGrade,
            functionalChecks: JSON.stringify(dev.functionalChecks),
            accessoriesIncluded: dev.accessoriesIncluded ? JSON.stringify(dev.accessoriesIncluded) : null,
            notes: dev.notes ? sanitizeText(dev.notes) : null,
          },
        });

        await tx.deviceImei.create({
          data: {
            deviceId: device.id,
            slotIndex: 1,
            imeiNumber: prep.imei1Normalized,
            isValidLuhn: true,
            isPrimary: true,
            recordStatus: 'ACTIVE_INVENTORY',
            duplicateDisposition: prep.imei1Disposition,
            overrideReason: dev.imeiOverrideReason ? sanitizeText(dev.imeiOverrideReason) : null,
            overrideApprovedById:
              prep.imei1Disposition === 'LEGITIMATE_MULTI_RECORD' && canOverrideImei ? principal.id : null,
          },
        });

        if (prep.imei2Normalized) {
          await tx.deviceImei.create({
            data: {
              deviceId: device.id,
              slotIndex: 2,
              imeiNumber: prep.imei2Normalized,
              isValidLuhn: true,
              isPrimary: false,
              recordStatus: 'ACTIVE_INVENTORY',
              duplicateDisposition: prep.imei2Disposition ?? 'CLEAR',
              overrideReason: dev.imeiOverrideReason ? sanitizeText(dev.imeiOverrideReason) : null,
              overrideApprovedById:
                prep.imei2Disposition === 'LEGITIMATE_MULTI_RECORD' && canOverrideImei ? principal.id : null,
            },
          });
        }

        for (let i = 0; i < dev.images.length; i += 1) {
          await tx.deviceImage.create({
            data: {
              deviceId: device.id,
              fileId: dev.images[i].fileId,
              slot: dev.images[i].slot,
              sortOrder: i + 1,
            },
          });
        }

        await tx.purchaseItem.create({
          data: {
            purchaseId: purchase.id,
            deviceId: device.id,
            agreedUnitPrice: dev.agreedUnitPrice.toFixed(2),
            itemRemarks: dev.itemRemarks ? sanitizeText(dev.itemRemarks) : null,
          },
        });
      }

      let sellerDigitalSigId: string | null = null;
      if (sellerSigFileId) {
        const createdSellerSig = await tx.digitalSignature.create({
          data: {
            signatureRef: `MQT-SIG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            purchaseId: purchase.id,
            signerRole: 'SELLER',
            signerName: sanitizeText(input.acceptedByName || seller.fullName),
            fileId: sellerSigFileId,
          },
        });
        sellerDigitalSigId = createdSellerSig.id;
      }

      if (employeeSigFileId) {
        await tx.digitalSignature.create({
          data: {
            signatureRef: `MQT-SIG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            purchaseId: purchase.id,
            signerRole: 'EMPLOYEE',
            signerName: principal.fullName,
            fileId: employeeSigFileId,
          },
        });
      }

      if (activeTerms && input.termsAccepted) {
        const resolvedMode: AcceptanceModeType = sellerDigitalSigId
          ? 'SELLER_SIGNATURE_CAPTURED'
          : 'SELLER_ATTESTED_WITH_WITNESS';
        await tx.termsAcceptance.create({
          data: {
            purchaseId: purchase.id,
            sellerId: seller.id,
            termsVersionId: activeTerms.id,
            acceptedByName: sanitizeText(input.acceptedByName || seller.fullName),
            sellerReviewedCompleteText: true,
            acceptanceMode: resolvedMode,
            employeeConfirmedByUserId: principal.id,
            employeeConfirmedAt: new Date(),
            employeeConfirmationNote: input.employeeConfirmationNote
              ? sanitizeText(input.employeeConfirmationNote)
              : 'Seller personally reviewed complete agreement and accepted in employee presence.',
            signatureId: sellerDigitalSigId,
            snapshotContent: activeTerms.content,
            snapshotHash: activeTerms.contentHash,
            ipAddress: ipAddress?.slice(0, 64) ?? null,
          },
        });
      }

      await tx.purchaseStatusHistory.create({
        data: {
          purchaseId: purchase.id,
          fromStatus: null,
          toStatus: initialStatus,
          changedByUserId: principal.id,
          reason: initialReason,
        },
      });

      if (initialStatus === 'PENDING_APPROVAL' || initialStatus === 'PENDING_VERIFICATION') {
        const admins = await tx.userRole.findMany({
          where: { role: { code: { in: ['SUPER_ADMIN', 'ADMIN'] } }, user: { status: 'ACTIVE', deletedAt: null } },
          select: { userId: true },
        });
        for (const adminId of Array.from(new Set(admins.map((a) => a.userId)))) {
          await tx.notification.create({
            data: {
              recipientUserId: adminId,
              type: initialStatus === 'PENDING_APPROVAL' ? 'PURCHASE_APPROVAL_REQUIRED' : 'PURCHASE_KYC_PENDING',
              severity: 'ACTION_REQUIRED',
              title: `${purchase.transactionNumber} requires review`,
              message: `${principal.fullName} submitted purchase for INR ${totalNum.toFixed(2)} (${initialStatus}).`,
              entityType: 'Purchase',
              entityId: purchase.id,
            },
          });
        }
      }

      return purchase.id;
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'PURCHASE_CREATED',
      entityType: 'Purchase',
      entityId: createdId,
      after: {
        transactionNumber: txNumber,
        status: initialStatus,
        deviceCount: preparedDevices.length,
        totalAmount: totalNum.toFixed(2),
      },
      ipAddress,
    });

    if (initialStatus === 'COMPLETED') {
      await this.receiptsService.generateForCompletedPurchase(createdId, principal, ipAddress);
    }

    return this.getPurchaseById(createdId, principal);
  }

  async updateDraftPurchase(
    purchaseId: string,
    input: {
      paymentMethod?: PaymentMethodType;
      paymentReference?: string;
      adjustmentAmount?: number;
      adjustmentReason?: string;
      remarks?: string;
      declarationConfirmed?: boolean;
      termsAccepted?: boolean;
      acceptedByName?: string;
      itemPriceUpdates?: Array<{ itemId: string; agreedUnitPrice: number }>;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: { items: true, seller: true, termsAcceptance: true },
    });
    if (!existing) {
      throw new AppHttpError(404, 'PURCHASE_NOT_FOUND', 'Purchase transaction not found.');
    }

    if (
      existing.status === 'COMPLETED' ||
      existing.status === 'VOIDED' ||
      existing.status === 'CANCELLED' ||
      existing.status === 'REJECTED'
    ) {
      throw new AppHttpError(
        409,
        'PURCHASE_IMMUTABLE',
        `Transactions in ${existing.status} status cannot be edited directly. Use the controlled reopen or correction workflow.`,
      );
    }

    const isAdminOrApprover =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:approve');
    if (existing.status === 'PENDING_APPROVAL' && !isAdminOrApprover) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Pending approval purchases can only be modified by an authorised approver.');
    }
    if (existing.createdByUserId !== principal.id && !isAdminOrApprover) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Only the responsible buyer or an authorised Administrator can edit this purchase.');
    }

    const canAdjust = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:adjust');
    if (input.adjustmentAmount !== undefined && Number(input.adjustmentAmount.toFixed(2)) !== Number(existing.adjustmentAmount)) {
      if (!canAdjust) {
        throw new AppHttpError(403, 'FORBIDDEN_ADJUSTMENT', 'Transaction adjustments require purchases:adjust permission.');
      }
      if (input.adjustmentAmount !== 0 && (!input.adjustmentReason || input.adjustmentReason.trim().length < 3)) {
        throw new AppHttpError(400, 'ADJUSTMENT_REASON_REQUIRED', 'An adjustment reason is required.');
      }
    }

    if (input.termsAccepted && !existing.termsAcceptance) {
      throw new AppHttpError(
        400,
        'USE_AGREEMENT_ENDPOINT',
        'Digital agreement acceptance must be captured via the dedicated agreement endpoint with seller review and signature verification.',
      );
    }

    await prisma.$transaction(async (tx) => {
      if (input.itemPriceUpdates && input.itemPriceUpdates.length > 0) {
        for (const upd of input.itemPriceUpdates) {
          if (upd.agreedUnitPrice < 0) {
            throw new AppHttpError(400, 'INVALID_DEVICE_PRICE', 'Unit price cannot be negative.');
          }
          await tx.purchaseItem.updateMany({
            where: { id: upd.itemId, purchaseId: existing.id },
            data: { agreedUnitPrice: upd.agreedUnitPrice.toFixed(2) },
          });
        }
      }

      const refreshedItems = await tx.purchaseItem.findMany({ where: { purchaseId: existing.id } });
      const subtotal = refreshedItems.reduce((sum, item) => sum + Number(item.agreedUnitPrice), 0);
      const nextAdjustment =
        input.adjustmentAmount !== undefined ? Number(input.adjustmentAmount.toFixed(2)) : Number(existing.adjustmentAmount);
      const nextTotal = Number((subtotal + nextAdjustment).toFixed(2));
      if (nextTotal < 0) {
        throw new AppHttpError(400, 'NEGATIVE_TOTAL_AMOUNT', 'Total purchase amount cannot be negative.');
      }

      await tx.purchase.update({
        where: { id: existing.id },
        data: {
          subtotalAmount: subtotal.toFixed(2),
          adjustmentAmount: nextAdjustment.toFixed(2),
          ...(input.adjustmentReason !== undefined ? { adjustmentReason: sanitizeText(input.adjustmentReason) } : {}),
          totalAmount: nextTotal.toFixed(2),
          ...(input.paymentMethod ? { paymentMethod: input.paymentMethod } : {}),
          ...(input.paymentReference !== undefined
            ? { paymentReference: input.paymentReference ? sanitizeText(input.paymentReference) : null }
            : {}),
          ...(input.remarks !== undefined ? { remarks: input.remarks ? sanitizeText(input.remarks) : null } : {}),
          ...(input.declarationConfirmed !== undefined ? { declarationConfirmed: input.declarationConfirmed } : {}),
        },
      });
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'PURCHASE_UPDATED',
      entityType: 'Purchase',
      entityId: purchaseId,
      before: { subtotal: existing.subtotalAmount.toString(), total: existing.totalAmount.toString() },
      after: input,
      ipAddress,
    });

    return this.getPurchaseById(purchaseId, principal);
  }

  async changeStatus(
    purchaseId: string,
    input: {
      action: 'SUBMIT' | 'CONFIRM' | 'APPROVE' | 'REJECT' | 'CANCEL' | 'REOPEN_DRAFT';
      reason?: string;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: {
        seller: { include: { verifications: { orderBy: { createdAt: 'desc' }, take: 1 } } },
        items: { include: { device: { include: { images: true, imeis: true } } } },
        termsAcceptance: true,
      },
    });
    if (!purchase) {
      throw new AppHttpError(404, 'PURCHASE_NOT_FOUND', 'Purchase transaction not found.');
    }

    const canApprove = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:approve');
    const isCreator = purchase.createdByUserId === principal.id;

    if (purchase.status === 'COMPLETED' || purchase.status === 'VOIDED' || purchase.status === 'CANCELLED') {
      throw new AppHttpError(
        409,
        'STATUS_TRANSITION_NOT_ALLOWED',
        `Purchase in ${purchase.status} status cannot transition via ${input.action}.`,
      );
    }

    const verifyMandatoryForCompletion = () => {
      if (purchase.items.length === 0) {
        throw new AppHttpError(400, 'AT_LEAST_ONE_DEVICE_REQUIRED', 'Purchase requires at least one device.');
      }
      const noPhotoItem = purchase.items.find((it) => it.device.images.length === 0);
      if (noPhotoItem) {
        throw new AppHttpError(
          400,
          'MANDATORY_DEVICE_PHOTOS_MISSING',
          `Device ${noPhotoItem.device.deviceCode} must have at least one photograph before confirmation.`,
        );
      }
      const noImeiItem = purchase.items.find((it) => it.device.imeis.length === 0);
      if (noImeiItem) {
        throw new AppHttpError(400, 'IMEI_MISSING', `Device ${noImeiItem.device.deviceCode} is missing IMEI records.`);
      }
      if (!purchase.declarationConfirmed) {
        throw new AppHttpError(400, 'DECLARATION_REQUIRED', 'Purchase declaration must be confirmed.');
      }
      if (!purchase.termsAcceptance) {
        throw new AppHttpError(400, 'TERMS_ACCEPTANCE_REQUIRED', 'Seller Terms & Conditions acceptance is required.');
      }
      if (!purchase.termsAcceptance.sellerReviewedCompleteText || purchase.termsAcceptance.acceptanceMode === 'EMPLOYEE_CHECKBOX_ONLY') {
        throw new AppHttpError(
          400,
          'SELLER_PERSONAL_ACCEPTANCE_REQUIRED',
          'Direct seller review and personal acceptance of the agreement is required.',
        );
      }
      if (purchase.paymentMethod !== 'CASH' && (!purchase.paymentReference || purchase.paymentReference.trim().length < 3)) {
        throw new AppHttpError(400, 'PAYMENT_REFERENCE_REQUIRED', 'Payment reference is required for non-cash payouts.');
      }
    };

    const latestKyc = purchase.seller.verifications[0]?.status ?? 'NOT_STARTED';
    let nextStatus: PurchaseStatusType = purchase.status as PurchaseStatusType;
    let statusReason = input.reason ? sanitizeText(input.reason) : '';

    if (input.action === 'SUBMIT' || input.action === 'CONFIRM') {
      if (!isCreator && !canApprove) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Only the responsible buyer or an Administrator can submit this purchase.');
      }
      verifyMandatoryForCompletion();

      if (input.action === 'CONFIRM' && latestKyc !== 'VERIFIED') {
        throw new AppHttpError(
          400,
          'SELLER_KYC_NOT_VERIFIED',
          `Cannot mark purchase COMPLETED while seller KYC status is ${latestKyc}.`,
        );
      }

      const maxLimit = Number(principal.maxPurchaseLimit);
      const exceedsLimit = Number(purchase.totalAmount) > maxLimit;

      if (latestKyc !== 'VERIFIED') {
        nextStatus = 'PENDING_VERIFICATION';
        statusReason ||= `Submitted with seller KYC status ${latestKyc}.`;
      } else if (exceedsLimit && !canApprove) {
        if (input.action === 'CONFIRM') {
          throw new AppHttpError(
            403,
            'APPROVAL_REQUIRED_OVER_LIMIT',
            `Purchase amount (INR ${purchase.totalAmount.toFixed(2)}) exceeds your approval limit. Submit for Admin approval instead.`,
          );
        }
        nextStatus = 'PENDING_APPROVAL';
        statusReason ||= `Amount exceeds employee limit (INR ${maxLimit.toFixed(2)}); routed to Admin approval.`;
      } else {
        nextStatus = 'COMPLETED';
        statusReason ||= 'Purchase confirmed and completed.';
      }
    } else if (input.action === 'APPROVE') {
      if (!canApprove) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Approving purchases requires purchases:approve permission.');
      }
      verifyMandatoryForCompletion();
      if (latestKyc !== 'VERIFIED') {
        throw new AppHttpError(
          400,
          'SELLER_KYC_NOT_VERIFIED',
          `Seller KYC must be VERIFIED before approving completion (currently ${latestKyc}).`,
        );
      }
      nextStatus = 'COMPLETED';
      statusReason ||= 'Approved and completed by authorised Administrator.';
    } else if (input.action === 'REJECT') {
      if (!canApprove) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Rejecting purchases requires purchases:approve permission.');
      }
      if (!statusReason || statusReason.length < 3) {
        throw new AppHttpError(400, 'REJECTION_REASON_REQUIRED', 'A rejection reason is required.');
      }
      nextStatus = 'REJECTED';
    } else if (input.action === 'CANCEL') {
      if (!isCreator && !canApprove) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Only the responsible buyer or an Administrator can cancel this purchase.');
      }
      if (!statusReason || statusReason.length < 3) {
        throw new AppHttpError(400, 'CANCELLATION_REASON_REQUIRED', 'A cancellation reason is required.');
      }
      nextStatus = 'CANCELLED';
    } else if (input.action === 'REOPEN_DRAFT') {
      if (purchase.status !== 'REJECTED') {
        throw new AppHttpError(400, 'INVALID_REOPEN', 'Only REJECTED purchases can be reopened as DRAFT.');
      }
      if (!isCreator && !canApprove) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Only the buyer or an Administrator can reopen a rejected purchase.');
      }
      nextStatus = 'DRAFT';
      statusReason ||= 'Reopened as draft for correction.';
    }

    await prisma.$transaction(async (tx) => {
      await tx.purchase.update({
        where: { id: purchase.id },
        data: {
          status: nextStatus,
          ...(nextStatus === 'COMPLETED' ? { approvedByUserId: principal.id, approvedAt: new Date() } : {}),
        },
      });

      if (nextStatus === 'CANCELLED') {
        const deviceIds = purchase.items.map((it) => it.deviceId);
        await tx.deviceImei.updateMany({
          where: { deviceId: { in: deviceIds } },
          data: { recordStatus: 'VOIDED' },
        });
      }

      await tx.purchaseStatusHistory.create({
        data: {
          purchaseId: purchase.id,
          fromStatus: purchase.status,
          toStatus: nextStatus,
          changedByUserId: principal.id,
          reason: statusReason,
        },
      });
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: `PURCHASE_STATUS_${nextStatus}`,
      entityType: 'Purchase',
      entityId: purchase.id,
      before: { status: purchase.status },
      after: { status: nextStatus },
      reason: statusReason,
      ipAddress,
    });

    if (nextStatus === 'COMPLETED') {
      await this.receiptsService.generateForCompletedPurchase(purchase.id, principal, ipAddress);
    }

    return this.getPurchaseById(purchase.id, principal);
  }

  async correctCompletedPurchase(
    purchaseId: string,
    input: { correctionReason: string },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canVoid = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:void');
    if (!canVoid) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Controlled purchase correction requires purchases:void permission.');
    }

    const reason = sanitizeText(input.correctionReason);
    if (reason.length < 5) {
      throw new AppHttpError(400, 'CORRECTION_REASON_REQUIRED', 'A detailed correction reason (min 5 chars) is required.');
    }

    const original = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: {
        items: {
          include: {
            device: { include: { imeis: true, images: true } },
          },
        },
      },
    });
    if (!original) {
      throw new AppHttpError(404, 'PURCHASE_NOT_FOUND', 'Purchase transaction not found.');
    }
    if (original.status !== 'COMPLETED') {
      throw new AppHttpError(400, 'ONLY_COMPLETED_CORRECTABLE', 'Only COMPLETED purchases require controlled void-and-reissue correction.');
    }

    const replacementTxNumber = generateTransactionNumber();

    const replacementId = await prisma.$transaction(async (tx) => {
      // 1. Void original purchase & release IMEIs from ACTIVE_INVENTORY to VOIDED
      await tx.purchase.update({
        where: { id: original.id },
        data: { status: 'VOIDED', voidedAt: new Date(), voidReason: reason },
      });

      const origDeviceIds = original.items.map((it) => it.deviceId);
      await tx.deviceImei.updateMany({
        where: { deviceId: { in: origDeviceIds } },
        data: { recordStatus: 'VOIDED' },
      });

      // Preserve original receipt PDFs intact while marking issued receipt records VOIDED
      await tx.purchaseReceipt.updateMany({
        where: { purchaseId: original.id, status: 'ISSUED' },
        data: {
          status: 'VOIDED',
          voidedAt: new Date(),
          voidReason: `Voided for controlled correction (${replacementTxNumber}): ${reason}`,
        },
      });

      await tx.purchaseStatusHistory.create({
        data: {
          purchaseId: original.id,
          fromStatus: 'COMPLETED',
          toStatus: 'VOIDED',
          changedByUserId: principal.id,
          reason: `Voided for controlled correction (${replacementTxNumber}): ${reason}`,
        },
      });

      // 2. Create linked DRAFT correction transaction preserving full history
      const replacement = await tx.purchase.create({
        data: {
          transactionNumber: replacementTxNumber,
          sellerId: original.sellerId,
          partyId: original.partyId,
          createdByUserId: original.createdByUserId,
          correctionOfPurchaseId: original.id,
          branchName: original.branchName,
          status: 'DRAFT',
          subtotalAmount: original.subtotalAmount,
          adjustmentAmount: original.adjustmentAmount,
          adjustmentReason: original.adjustmentReason,
          totalAmount: original.totalAmount,
          paymentMethod: original.paymentMethod,
          paymentReference: original.paymentReference,
          declarationConfirmed: false,
          remarks: `Controlled correction of ${original.transactionNumber}: ${reason}`,
        },
      });

      for (const origItem of original.items) {
        const origDev = origItem.device;
        const clonedDevice = await tx.device.create({
          data: {
            deviceCode: `MQT-DEV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            brandId: origDev.brandId,
            modelId: origDev.modelId,
            color: origDev.color,
            serialNumber: origDev.serialNumber,
            conditionGrade: origDev.conditionGrade,
            functionalChecks: origDev.functionalChecks,
            accessoriesIncluded: origDev.accessoriesIncluded,
            notes: origDev.notes,
          },
        });

        for (const im of origDev.imeis) {
          await tx.deviceImei.create({
            data: {
              deviceId: clonedDevice.id,
              slotIndex: im.slotIndex,
              imeiNumber: im.imeiNumber,
              isValidLuhn: im.isValidLuhn,
              isPrimary: im.isPrimary,
              recordStatus: 'ACTIVE_INVENTORY',
              duplicateDisposition: 'HISTORICAL_VOIDED',
              overrideReason: `Controlled correction reissue from ${original.transactionNumber}`,
              overrideApprovedById: principal.id,
            },
          });
        }

        for (const img of origDev.images) {
          await tx.deviceImage.create({
            data: {
              deviceId: clonedDevice.id,
              fileId: img.fileId,
              slot: img.slot,
              sortOrder: img.sortOrder,
            },
          });
        }

        await tx.purchaseItem.create({
          data: {
            purchaseId: replacement.id,
            deviceId: clonedDevice.id,
            agreedUnitPrice: origItem.agreedUnitPrice,
            itemRemarks: origItem.itemRemarks,
          },
        });
      }

      await tx.purchaseStatusHistory.create({
        data: {
          purchaseId: replacement.id,
          fromStatus: null,
          toStatus: 'DRAFT',
          changedByUserId: principal.id,
          reason: `Controlled correction draft opened from ${original.transactionNumber}.`,
        },
      });

      return replacement.id;
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'PURCHASE_CONTROLLED_CORRECTION',
      entityType: 'Purchase',
      entityId: original.id,
      before: { status: 'COMPLETED', transactionNumber: original.transactionNumber },
      after: { status: 'VOIDED', replacementPurchaseId: replacementId, replacementTransactionNumber: replacementTxNumber },
      reason,
      ipAddress,
    });

    return this.getPurchaseById(replacementId, principal);
  }

  async acceptPurchaseAgreement(
    purchaseId: string,
    input: {
      acceptedByName: string;
      sellerReviewedCompleteText: boolean;
      acceptanceMode?: string;
      employeeConfirmationNote?: string;
      sellerSignatureBase64?: string;
      employeeSignatureBase64?: string;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: { seller: true, termsAcceptance: true },
    });
    if (!purchase) {
      throw new AppHttpError(404, 'PURCHASE_NOT_FOUND', 'Purchase transaction not found.');
    }
    if (purchase.status === 'COMPLETED' || purchase.status === 'VOIDED' || purchase.status === 'CANCELLED') {
      throw new AppHttpError(409, 'PURCHASE_IMMUTABLE', `Cannot alter agreement acceptance on a ${purchase.status} transaction.`);
    }

    const isCreator = purchase.createdByUserId === principal.id;
    const isApprover = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:approve');
    if (!isCreator && !isApprover) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Only the responsible buyer or an Administrator can capture agreement acceptance.');
    }

    if (!input.sellerReviewedCompleteText || input.acceptanceMode === 'EMPLOYEE_CHECKBOX_ONLY') {
      throw new AppHttpError(
        400,
        'SELLER_PERSONAL_ACCEPTANCE_REQUIRED',
        'Employee checkbox alone cannot substitute for direct seller review and personal acceptance of the agreement.',
      );
    }

    const activeTerms = await this.getActiveTerms();
    if (activeTerms.requiresSellerSignature && !input.sellerSignatureBase64) {
      throw new AppHttpError(
        400,
        'SELLER_SIGNATURE_REQUIRED',
        `Agreement ${activeTerms.versionCode} requires the seller handwritten digital signature.`,
      );
    }

    let sellerSigFileId: string | null = null;
    if (input.sellerSignatureBase64) {
      const saved = await this.storeSignatureImage(input.sellerSignatureBase64, input.acceptedByName, 'SELLER', principal);
      sellerSigFileId = saved.id;
    }

    let employeeSigFileId: string | null = null;
    if (input.employeeSignatureBase64) {
      const savedEmp = await this.storeSignatureImage(input.employeeSignatureBase64, principal.fullName, 'EMPLOYEE', principal);
      employeeSigFileId = savedEmp.id;
    }

    await prisma.$transaction(async (tx) => {
      let sellerDigitalSigId: string | null = null;
      if (sellerSigFileId) {
        const sig = await tx.digitalSignature.create({
          data: {
            signatureRef: `MQT-SIG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            purchaseId: purchase.id,
            signerRole: 'SELLER',
            signerName: sanitizeText(input.acceptedByName),
            fileId: sellerSigFileId,
          },
        });
        sellerDigitalSigId = sig.id;
      }

      if (employeeSigFileId) {
        await tx.digitalSignature.create({
          data: {
            signatureRef: `MQT-SIG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            purchaseId: purchase.id,
            signerRole: 'EMPLOYEE',
            signerName: principal.fullName,
            fileId: employeeSigFileId,
          },
        });
      }

      const mode: AcceptanceModeType = sellerDigitalSigId
        ? 'SELLER_SIGNATURE_CAPTURED'
        : 'SELLER_ATTESTED_WITH_WITNESS';

      if (purchase.termsAcceptance) {
        await tx.termsAcceptance.update({
          where: { id: purchase.termsAcceptance.id },
          data: {
            termsVersionId: activeTerms.id,
            acceptedByName: sanitizeText(input.acceptedByName),
            sellerReviewedCompleteText: true,
            acceptanceMode: mode,
            employeeConfirmedByUserId: principal.id,
            employeeConfirmedAt: new Date(),
            employeeConfirmationNote: input.employeeConfirmationNote
              ? sanitizeText(input.employeeConfirmationNote)
              : 'Seller reviewed complete agreement and accepted directly.',
            signatureId: sellerDigitalSigId ?? purchase.termsAcceptance.signatureId,
            snapshotContent: activeTerms.content,
            snapshotHash: activeTerms.contentHash,
            ipAddress: ipAddress?.slice(0, 64) ?? null,
            acceptedAt: new Date(),
          },
        });
      } else {
        await tx.termsAcceptance.create({
          data: {
            purchaseId: purchase.id,
            sellerId: purchase.sellerId,
            termsVersionId: activeTerms.id,
            acceptedByName: sanitizeText(input.acceptedByName),
            sellerReviewedCompleteText: true,
            acceptanceMode: mode,
            employeeConfirmedByUserId: principal.id,
            employeeConfirmedAt: new Date(),
            employeeConfirmationNote: input.employeeConfirmationNote
              ? sanitizeText(input.employeeConfirmationNote)
              : 'Seller reviewed complete agreement and accepted directly.',
            signatureId: sellerDigitalSigId,
            snapshotContent: activeTerms.content,
            snapshotHash: activeTerms.contentHash,
            ipAddress: ipAddress?.slice(0, 64) ?? null,
          },
        });
      }
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'AGREEMENT_ACCEPTED',
      entityType: 'Purchase',
      entityId: purchase.id,
      after: {
        termsVersion: activeTerms.versionCode,
        acceptedByName: input.acceptedByName,
        hasSellerSignature: Boolean(sellerSigFileId),
      },
      ipAddress,
    });

    return this.getPurchaseById(purchase.id, principal);
  }

  async issueOrFetchReceipt(purchaseId: string, principal: AuthenticatedPrincipal, ipAddress?: string) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const purchase = await prisma.purchase.findUnique({ where: { id: purchaseId }, select: { createdByUserId: true } });
    if (!purchase) {
      throw new AppHttpError(404, 'PURCHASE_NOT_FOUND', 'Purchase transaction not found.');
    }
    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') ||
      principal.permissions.includes('purchases:read_all') ||
      principal.permissions.includes('documents:read');
    if (!canReadAll && purchase.createdByUserId !== principal.id) {
      throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to generate or access receipts for this purchase.');
    }

    return this.receiptsService.generateForCompletedPurchase(purchaseId, principal, ipAddress);
  }
}
