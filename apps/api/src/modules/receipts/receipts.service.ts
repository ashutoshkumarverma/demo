import crypto from 'node:crypto';
import { loadEnvironment } from '../../../../../infrastructure/env/env.schema.ts';
import { createStorageProvider } from '../../../../../infrastructure/storage/storage.provider.ts';
import { AppHttpError } from '../../common/api-response.ts';
import { buildPaginationMeta, parseDateRange, parseListQuery } from '../../common/pagination.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import type { AuthenticatedPrincipal } from '../auth/auth.guard.ts';
import { buildPurchaseReceiptPdfBuffer } from './receipt-pdf.generator.ts';

function generateReceiptNumber(prefix = 'MQT-RCP'): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${y}${m}${d}-${rand}`;
}

function generateVerificationCode(): string {
  return `MQT-VER-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

export class ReceiptsService {
  private getStorage() {
    const env = loadEnvironment();
    return createStorageProvider('local', env.LOCAL_STORAGE_DIR);
  }

  private async safeReadBuffer(storageKey?: string | null): Promise<Buffer | null> {
    if (!storageKey) return null;
    try {
      return await this.getStorage().readObject(storageKey);
    } catch {
      return null;
    }
  }

  private serializeReceiptRow(r: {
    id: string;
    receiptNumber: string;
    verificationCode: string;
    purchaseId: string;
    fileId: string;
    version: number;
    issueType: string;
    status: string;
    reprintCount: number;
    lastReprintedAt: Date | null;
    pdfSha256Checksum: string;
    generatedAt: Date;
    generatedBy: { id: string; fullName: string; employeeCode: string };
    reissueOfReceipt?: { receiptNumber: string } | null;
    purchase: {
      transactionNumber: string;
      status: string;
      totalAmount: { toFixed: (n: number) => string };
      currencyCode: string;
      seller: { fullName: string; sellerCode: string };
    };
  }) {
    return {
      id: r.id,
      receiptNumber: r.receiptNumber,
      verificationCode: r.verificationCode,
      purchaseId: r.purchaseId,
      transactionNumber: r.purchase.transactionNumber,
      purchaseStatus: r.purchase.status,
      sellerName: r.purchase.seller.fullName,
      sellerCode: r.purchase.seller.sellerCode,
      totalAmount: r.purchase.totalAmount.toFixed(2),
      currencyCode: r.purchase.currencyCode,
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
    };
  }

  async generateForCompletedPurchase(
    purchaseId: string,
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const purchase = await prisma.purchase.findUnique({
      where: { id: purchaseId },
      include: {
        seller: {
          include: {
            addresses: { where: { deletedAt: null, isPrimary: true }, take: 1 },
            verifications: { orderBy: { createdAt: 'desc' }, take: 1 },
          },
        },
        createdBy: { select: { id: true, fullName: true, employeeCode: true } },
        approvedBy: { select: { id: true, fullName: true, employeeCode: true } },
        correctionOfPurchase: {
          include: {
            receipts: { orderBy: { version: 'desc' }, take: 1 },
          },
        },
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            device: {
              include: {
                brand: { select: { name: true } },
                model: { select: { name: true, storageSpec: true } },
                imeis: { orderBy: { slotIndex: 'asc' } },
              },
            },
          },
        },
        termsAcceptance: {
          include: {
            termsVersion: { select: { versionCode: true, title: true } },
            employeeConfirmedBy: { select: { fullName: true, employeeCode: true } },
          },
        },
        signatures: {
          orderBy: { signedAt: 'desc' },
          include: { file: true },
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
    if (purchase.status !== 'COMPLETED') {
      throw new AppHttpError(
        400,
        'PURCHASE_NOT_COMPLETED',
        `Official purchase receipts can only be issued for COMPLETED transactions (currently ${purchase.status}).`,
      );
    }

    // Immutability guarantee: never overwrite or silently regenerate an active ISSUED receipt
    const existingIssued = purchase.receipts.find((r) => r.status === 'ISSUED');
    if (existingIssued) {
      return this.serializeReceiptRow({
        ...existingIssued,
        purchase: {
          transactionNumber: purchase.transactionNumber,
          status: purchase.status,
          totalAmount: purchase.totalAmount,
          currencyCode: purchase.currencyCode,
          seller: { fullName: purchase.seller.fullName, sellerCode: purchase.seller.sellerCode },
        },
      });
    }

    const template = await prisma.documentTemplate.findFirst({
      where: { templateType: 'PURCHASE_RECEIPT', isDefault: true, deletedAt: null },
      include: { logoFile: true, stampFile: true },
    });

    const prefixSetting = await prisma.companySetting.findUnique({ where: { settingKey: 'receipt_id_prefix' } });
    let prefix = 'MQT-RCP';
    if (prefixSetting) {
      try {
        const parsed = JSON.parse(prefixSetting.settingValueJson);
        if (typeof parsed === 'string' && parsed.trim()) prefix = parsed.trim();
      } catch {
        // ignore invalid json
      }
    }

    const priorVoidedReceipt = purchase.correctionOfPurchase?.receipts[0] ?? null;
    const isReissue = Boolean(purchase.correctionOfPurchaseId && priorVoidedReceipt);
    const nextVersion = priorVoidedReceipt ? priorVoidedReceipt.version + 1 : 1;

    const receiptNumber = generateReceiptNumber(prefix);
    const verificationCode = generateVerificationCode();
    const generatedAt = new Date();

    const sellerSig = purchase.signatures.find((s) => s.signerRole === 'SELLER') ?? null;
    const employeeSig =
      purchase.signatures.find((s) => s.signerRole === 'EMPLOYEE' || s.signerRole === 'ADMIN') ?? null;

    const [logoBuffer, stampBuffer, sellerSignatureBuffer, employeeSignatureBuffer] = await Promise.all([
      this.safeReadBuffer(template?.logoFile?.storageKey),
      this.safeReadBuffer(template?.stampFile?.storageKey),
      this.safeReadBuffer(sellerSig?.file?.storageKey),
      this.safeReadBuffer(employeeSig?.file?.storageKey),
    ]);

    const maskedPhone =
      purchase.seller.primaryPhone.length > 4
        ? `${'*'.repeat(Math.max(4, purchase.seller.primaryPhone.length - 4))}${purchase.seller.primaryPhone.slice(-4)}`
        : '****';
    const addr = purchase.seller.addresses[0];
    const addrSummary = addr
      ? [addr.city, addr.state, addr.postalCode].filter(Boolean).join(', ')
      : 'On file';
    const latestKyc = purchase.seller.verifications[0];

    const pdfBuffer = await buildPurchaseReceiptPdfBuffer({
      receiptNumber,
      verificationCode,
      version: nextVersion,
      issueType: isReissue ? 'CORRECTION_REISSUE' : 'ORIGINAL',
      reissueOfReceiptNumber: priorVoidedReceipt?.receiptNumber ?? null,
      reissueOfTransactionNumber: purchase.correctionOfPurchase?.transactionNumber ?? null,
      generatedAtIso: generatedAt.toISOString(),
      template: {
        companyName: template?.companyName ?? 'MAS Q TRADING',
        tagline: template?.tagline ?? null,
        addressLine: template?.addressLine ?? 'Head Office',
        taxNumber: template?.taxNumber ?? null,
        contactPhone: template?.contactPhone ?? null,
        contactEmail: template?.contactEmail ?? null,
        footerText: template?.footerText ?? null,
        logoBuffer,
        stampBuffer,
      },
      purchase: {
        transactionNumber: purchase.transactionNumber,
        purchasedAtIso: purchase.purchasedAt.toISOString(),
        branchName: purchase.branchName,
        currencyCode: purchase.currencyCode,
        subtotalAmount: purchase.subtotalAmount.toFixed(2),
        adjustmentAmount: purchase.adjustmentAmount.toFixed(2),
        adjustmentReason: purchase.adjustmentReason,
        totalAmount: purchase.totalAmount.toFixed(2),
        paymentMethod: purchase.paymentMethod,
        paymentReference: purchase.paymentReference,
        declarationConfirmed: purchase.declarationConfirmed,
        remarks: purchase.remarks,
      },
      seller: {
        sellerCode: purchase.seller.sellerCode,
        fullName: purchase.seller.fullName,
        businessName: purchase.seller.businessName,
        sellerType: purchase.seller.sellerType,
        phone: maskedPhone,
        addressSummary: addrSummary,
        kycStatus: latestKyc?.status ?? 'NOT_STARTED',
        kycReference: latestKyc?.verificationRef ?? null,
        kycMaskedId: latestKyc?.maskedIdentifier ?? null,
      },
      devices: purchase.items.map((it, idx) => {
        const im1 = it.device.imeis.find((i) => i.slotIndex === 1)?.imeiNumber ?? it.device.imeis[0]?.imeiNumber ?? '—';
        const im2 = it.device.imeis.find((i) => i.slotIndex === 2)?.imeiNumber ?? null;
        return {
          index: idx + 1,
          brandName: it.device.brand.name,
          modelName: it.device.model.name,
          storageSpec: it.device.model.storageSpec,
          color: it.device.color,
          serialNumber: it.device.serialNumber,
          imei1: im1,
          imei2: im2,
          conditionGrade: it.device.conditionGrade,
          agreedUnitPrice: it.agreedUnitPrice.toFixed(2),
        };
      }),
      terms: purchase.termsAcceptance
        ? {
            versionCode: purchase.termsAcceptance.termsVersion.versionCode,
            title: purchase.termsAcceptance.termsVersion.title,
            acceptedByName: purchase.termsAcceptance.acceptedByName,
            acceptanceMode: purchase.termsAcceptance.acceptanceMode,
            acceptedAtIso: purchase.termsAcceptance.acceptedAt.toISOString(),
            snapshotHash: purchase.termsAcceptance.snapshotHash,
            employeeConfirmedName: purchase.termsAcceptance.employeeConfirmedBy?.fullName ?? null,
            employeeConfirmedCode: purchase.termsAcceptance.employeeConfirmedBy?.employeeCode ?? null,
            employeeConfirmedAtIso: purchase.termsAcceptance.employeeConfirmedAt?.toISOString() ?? null,
          }
        : null,
      authorisedRepresentative: {
        buyerName: purchase.createdBy.fullName,
        buyerCode: purchase.createdBy.employeeCode,
        approverName: purchase.approvedBy?.fullName ?? null,
        approverCode: purchase.approvedBy?.employeeCode ?? null,
      },
      sellerSignatureBuffer,
      sellerSignatureName: sellerSig?.signerName ?? null,
      sellerSignedAtIso: sellerSig?.signedAt.toISOString() ?? null,
      employeeSignatureBuffer,
      employeeSignatureName: employeeSig?.signerName ?? null,
    });

    const monthPrefix = `${generatedAt.getUTCFullYear()}-${String(generatedAt.getUTCMonth() + 1).padStart(2, '0')}`;
    const relativeKey = `purchase_receipt_pdf/${monthPrefix}/${crypto.randomUUID()}.pdf`;
    const stored = await this.getStorage().saveObject(relativeKey, pdfBuffer);
    const docRef = `MQT-DOC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const receiptRecord = await prisma.$transaction(async (tx) => {
      const fileMeta = await tx.fileMetadata.create({
        data: {
          referenceNumber: docRef,
          category: 'PURCHASE_RECEIPT_PDF',
          storageDriver: stored.storageDriver,
          storageKey: stored.storageKey,
          originalName: `${receiptNumber}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: stored.sizeBytes,
          sha256Checksum: stored.sha256Checksum,
          uploadedByUserId: principal.id,
        },
      });

      return tx.purchaseReceipt.create({
        data: {
          receiptNumber,
          verificationCode,
          purchaseId: purchase.id,
          fileId: fileMeta.id,
          templateId: template?.id ?? null,
          generatedByUserId: principal.id,
          version: nextVersion,
          pdfSha256Checksum: stored.sha256Checksum,
          issueType: isReissue ? 'CORRECTION_REISSUE' : 'ORIGINAL',
          status: 'ISSUED',
          reissueOfReceiptId: priorVoidedReceipt?.id ?? null,
          generatedAt,
        },
        include: {
          generatedBy: { select: { id: true, fullName: true, employeeCode: true } },
          reissueOfReceipt: { select: { receiptNumber: true } },
          purchase: {
            select: {
              transactionNumber: true,
              status: true,
              totalAmount: true,
              currencyCode: true,
              seller: { select: { fullName: true, sellerCode: true } },
            },
          },
        },
      });
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: isReissue ? 'RECEIPT_REISSUED' : 'RECEIPT_GENERATED',
      entityType: 'PurchaseReceipt',
      entityId: receiptRecord.id,
      after: {
        receiptNumber: receiptRecord.receiptNumber,
        verificationCode: receiptRecord.verificationCode,
        purchaseId: purchase.id,
        version: receiptRecord.version,
        issueType: receiptRecord.issueType,
        pdfSha256Checksum: receiptRecord.pdfSha256Checksum,
      },
      ipAddress,
    });

    return this.serializeReceiptRow(receiptRecord);
  }

  async listReceipts(query: Record<string, unknown>, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    const canReadOwn =
      principal.permissions.includes('purchases:read_own') || principal.permissions.includes('documents:read');
    if (!canReadAll && !canReadOwn) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Missing permission to view purchase receipts.');
    }

    const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
      query,
      ['generatedAt', 'receiptNumber', 'status', 'version'],
      'generatedAt',
    );
    const statusFilter = typeof query.status === 'string' && query.status ? query.status : undefined;
    const issueTypeFilter = typeof query.issueType === 'string' && query.issueType ? query.issueType : undefined;
    const dateRange = parseDateRange(query);

    const where = {
      ...(canReadAll ? {} : { purchase: { createdByUserId: principal.id } }),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(issueTypeFilter ? { issueType: issueTypeFilter } : {}),
      ...(dateRange ? { generatedAt: dateRange } : {}),
      ...(search
        ? {
            OR: [
              { receiptNumber: { contains: search } },
              { verificationCode: { contains: search } },
              { purchase: { transactionNumber: { contains: search } } },
              { purchase: { seller: { fullName: { contains: search } } } },
              { purchase: { seller: { sellerCode: { contains: search } } } },
              { purchase: { items: { some: { device: { imeis: { some: { imeiNumber: { contains: search } } } } } } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.purchaseReceipt.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          generatedBy: { select: { id: true, fullName: true, employeeCode: true } },
          reissueOfReceipt: { select: { receiptNumber: true } },
          purchase: {
            select: {
              transactionNumber: true,
              status: true,
              totalAmount: true,
              currencyCode: true,
              seller: { select: { fullName: true, sellerCode: true } },
            },
          },
        },
      }),
      prisma.purchaseReceipt.count({ where }),
    ]);

    return {
      items: items.map((r) => this.serializeReceiptRow(r)),
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async recordReprint(receiptId: string, principal: AuthenticatedPrincipal, ipAddress?: string) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.purchaseReceipt.findUnique({
      where: { id: receiptId },
      include: {
        purchase: { select: { createdByUserId: true } },
      },
    });
    if (!existing) {
      throw new AppHttpError(404, 'RECEIPT_NOT_FOUND', 'Purchase receipt not found.');
    }

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    if (!canReadAll && existing.purchase.createdByUserId !== principal.id) {
      throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to reprint this receipt.');
    }

    const updated = await prisma.purchaseReceipt.update({
      where: { id: receiptId },
      data: {
        reprintCount: { increment: 1 },
        lastReprintedAt: new Date(),
        lastReprintedByUserId: principal.id,
      },
      include: {
        generatedBy: { select: { id: true, fullName: true, employeeCode: true } },
        reissueOfReceipt: { select: { receiptNumber: true } },
        purchase: {
          select: {
            transactionNumber: true,
            status: true,
            totalAmount: true,
            currencyCode: true,
            seller: { select: { fullName: true, sellerCode: true } },
          },
        },
      },
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'RECEIPT_REPRINTED',
      entityType: 'PurchaseReceipt',
      entityId: updated.id,
      after: {
        receiptNumber: updated.receiptNumber,
        reprintCount: updated.reprintCount,
      },
      ipAddress,
    });

    return this.serializeReceiptRow(updated);
  }

  async verifyByReference(ref: string, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const normalized = ref.trim();
    if (!normalized) {
      throw new AppHttpError(400, 'VERIFICATION_REF_REQUIRED', 'Receipt number or verification code is required.');
    }

    const receipt = await prisma.purchaseReceipt.findFirst({
      where: {
        OR: [{ verificationCode: normalized }, { receiptNumber: normalized }],
      },
      include: {
        file: true,
        generatedBy: { select: { id: true, fullName: true, employeeCode: true } },
        reissueOfReceipt: { select: { receiptNumber: true } },
        purchase: {
          select: {
            createdByUserId: true,
            transactionNumber: true,
            status: true,
            totalAmount: true,
            currencyCode: true,
            seller: { select: { fullName: true, sellerCode: true } },
          },
        },
      },
    });

    if (!receipt) {
      throw new AppHttpError(404, 'RECEIPT_NOT_FOUND', `No receipt matched reference "${normalized}".`);
    }

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    if (!canReadAll && receipt.purchase.createdByUserId !== principal.id) {
      throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to verify this receipt.');
    }

    let checksumVerified = false;
    const storedBuf = await this.safeReadBuffer(receipt.file.storageKey);
    if (storedBuf) {
      const liveHash = crypto.createHash('sha256').update(storedBuf).digest('hex');
      checksumVerified = liveHash === receipt.pdfSha256Checksum;
    }

    const isActiveValid = receipt.status === 'ISSUED' && receipt.purchase.status === 'COMPLETED' && checksumVerified;
    const message = !checksumVerified
      ? 'Stored PDF integrity checksum mismatch detected.'
      : receipt.status === 'VOIDED'
        ? `Receipt ${receipt.receiptNumber} was VOIDED (${receipt.voidReason ?? 'controlled correction'}).`
        : isActiveValid
          ? `Authentic active receipt (${receipt.receiptNumber}) verified against SHA-256 vault checksum.`
          : `Receipt ${receipt.receiptNumber} status: ${receipt.status} / Purchase status: ${receipt.purchase.status}.`;

    return {
      valid: isActiveValid,
      checksumVerified,
      message,
      receipt: this.serializeReceiptRow(receipt),
    };
  }
}
