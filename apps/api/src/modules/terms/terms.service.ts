import crypto from 'node:crypto';
import { AppHttpError } from '../../common/api-response.ts';
import { buildPaginationMeta, parseListQuery } from '../../common/pagination.ts';
import { sanitizeText } from '../../common/sanitize.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import type { AuthenticatedPrincipal } from '../auth/auth.guard.ts';

function computeTermsHash(content: string): string {
  return crypto.createHash('sha256').update(content.trim()).digest('hex');
}

export class TermsService {
  async getActiveTerms() {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const active = await prisma.termsVersion.findFirst({
      where: { isActive: true, status: 'PUBLISHED' },
      orderBy: { publishedAt: 'desc' },
    });
    if (!active) {
      throw new AppHttpError(404, 'ACTIVE_TERMS_MISSING', 'No active published Terms & Conditions version is configured.');
    }
    const sigSetting = await prisma.companySetting.findUnique({ where: { settingKey: 'require_seller_signature' } });
    let globalSignatureRequired = false;
    if (sigSetting) {
      try {
        globalSignatureRequired = Boolean(JSON.parse(sigSetting.settingValueJson));
      } catch {
        globalSignatureRequired = false;
      }
    }

    return {
      id: active.id,
      versionCode: active.versionCode,
      title: active.title,
      content: active.content,
      contentHash: active.contentHash,
      status: active.status,
      requiresSellerSignature: active.requiresSellerSignature || globalSignatureRequired,
      isActive: active.isActive,
      publishedAt: active.publishedAt?.toISOString() ?? null,
    };
  }

  async listVersions(query: Record<string, unknown>) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const statusFilter = typeof query.status === 'string' && query.status ? query.status : undefined;

    const versions = await prisma.termsVersion.findMany({
      where: statusFilter ? { status: statusFilter as 'DRAFT' | 'PUBLISHED' | 'RETIRED' } : undefined,
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      include: { _count: { select: { acceptances: true } } },
    });

    return versions.map((v) => ({
      id: v.id,
      versionCode: v.versionCode,
      title: v.title,
      content: v.content,
      contentHash: v.contentHash,
      status: v.status,
      requiresSellerSignature: v.requiresSellerSignature,
      isActive: v.isActive,
      publishedAt: v.publishedAt?.toISOString() ?? null,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
      acceptanceCount: v._count.acceptances,
    }));
  }

  async createVersion(
    input: {
      versionCode: string;
      title: string;
      content: string;
      requiresSellerSignature?: boolean;
      publishImmediately?: boolean;
      activateImmediately?: boolean;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const versionCode = sanitizeText(input.versionCode);
    const existingCode = await prisma.termsVersion.findUnique({ where: { versionCode } });
    if (existingCode) {
      throw new AppHttpError(409, 'DUPLICATE_VERSION_CODE', `Terms version ${versionCode} already exists.`);
    }

    const cleanTitle = sanitizeText(input.title);
    const cleanContent = input.content.trim();
    if (cleanContent.length < 20) {
      throw new AppHttpError(400, 'INVALID_TERMS_CONTENT', 'Terms & Conditions content must be at least 20 characters.');
    }

    const contentHash = computeTermsHash(cleanContent);
    const publishNow = Boolean(input.publishImmediately);
    const activateNow = publishNow && Boolean(input.activateImmediately);

    const created = await prisma.$transaction(async (tx) => {
      if (activateNow) {
        await tx.termsVersion.updateMany({ where: { isActive: true }, data: { isActive: false } });
      }
      return tx.termsVersion.create({
        data: {
          versionCode,
          title: cleanTitle,
          content: cleanContent,
          contentHash,
          status: publishNow ? 'PUBLISHED' : 'DRAFT',
          requiresSellerSignature: Boolean(input.requiresSellerSignature),
          isActive: activateNow,
          createdByUserId: principal.id,
          updatedByUserId: principal.id,
          publishedAt: publishNow ? new Date() : null,
        },
        include: { _count: { select: { acceptances: true } } },
      });
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: publishNow ? 'TERMS_CREATED_AND_PUBLISHED' : 'TERMS_DRAFT_CREATED',
      entityType: 'TermsVersion',
      entityId: created.id,
      after: {
        versionCode: created.versionCode,
        status: created.status,
        isActive: created.isActive,
        requiresSellerSignature: created.requiresSellerSignature,
        contentHash: created.contentHash,
      },
      ipAddress,
    });

    return {
      id: created.id,
      versionCode: created.versionCode,
      title: created.title,
      content: created.content,
      contentHash: created.contentHash,
      status: created.status,
      requiresSellerSignature: created.requiresSellerSignature,
      isActive: created.isActive,
      publishedAt: created.publishedAt?.toISOString() ?? null,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      acceptanceCount: created._count.acceptances,
    };
  }

  async updateDraftVersion(
    id: string,
    input: {
      title?: string;
      content?: string;
      requiresSellerSignature?: boolean;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.termsVersion.findUnique({
      where: { id },
      include: { _count: { select: { acceptances: true } } },
    });
    if (!existing) {
      throw new AppHttpError(404, 'TERMS_VERSION_NOT_FOUND', 'Terms & Conditions version not found.');
    }

    if (existing._count.acceptances > 0 || existing.status !== 'DRAFT') {
      throw new AppHttpError(
        409,
        'TERMS_VERSION_LOCKED',
        `Terms version ${existing.versionCode} is already ${existing.status.toLowerCase()} with ${existing._count.acceptances} acceptance record(s) and cannot be modified. Create and publish a new version instead.`,
      );
    }

    const nextTitle = input.title !== undefined ? sanitizeText(input.title) : existing.title;
    const nextContent = input.content !== undefined ? input.content.trim() : existing.content;
    if (nextContent.length < 20) {
      throw new AppHttpError(400, 'INVALID_TERMS_CONTENT', 'Terms & Conditions content must be at least 20 characters.');
    }
    const nextHash = computeTermsHash(nextContent);

    const updated = await prisma.termsVersion.update({
      where: { id },
      data: {
        title: nextTitle,
        content: nextContent,
        contentHash: nextHash,
        ...(input.requiresSellerSignature !== undefined
          ? { requiresSellerSignature: input.requiresSellerSignature }
          : {}),
        updatedByUserId: principal.id,
      },
      include: { _count: { select: { acceptances: true } } },
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'TERMS_DRAFT_UPDATED',
      entityType: 'TermsVersion',
      entityId: updated.id,
      before: { title: existing.title, contentHash: existing.contentHash },
      after: { title: updated.title, contentHash: updated.contentHash },
      ipAddress,
    });

    return {
      id: updated.id,
      versionCode: updated.versionCode,
      title: updated.title,
      content: updated.content,
      contentHash: updated.contentHash,
      status: updated.status,
      requiresSellerSignature: updated.requiresSellerSignature,
      isActive: updated.isActive,
      publishedAt: updated.publishedAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      acceptanceCount: updated._count.acceptances,
    };
  }

  async publishVersion(
    id: string,
    activateImmediately: boolean,
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.termsVersion.findUnique({ where: { id } });
    if (!existing) {
      throw new AppHttpError(404, 'TERMS_VERSION_NOT_FOUND', 'Terms & Conditions version not found.');
    }
    if (existing.status === 'PUBLISHED') {
      throw new AppHttpError(400, 'ALREADY_PUBLISHED', `Version ${existing.versionCode} is already published.`);
    }
    if (existing.status === 'RETIRED') {
      throw new AppHttpError(400, 'VERSION_RETIRED', 'Retired terms versions cannot be published.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (activateImmediately) {
        await tx.termsVersion.updateMany({ where: { isActive: true }, data: { isActive: false } });
      }
      return tx.termsVersion.update({
        where: { id },
        data: {
          status: 'PUBLISHED',
          publishedAt: new Date(),
          isActive: activateImmediately,
          updatedByUserId: principal.id,
        },
        include: { _count: { select: { acceptances: true } } },
      });
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'TERMS_PUBLISHED',
      entityType: 'TermsVersion',
      entityId: updated.id,
      before: { status: existing.status, isActive: existing.isActive },
      after: { status: updated.status, isActive: updated.isActive },
      ipAddress,
    });

    return {
      id: updated.id,
      versionCode: updated.versionCode,
      title: updated.title,
      content: updated.content,
      contentHash: updated.contentHash,
      status: updated.status,
      requiresSellerSignature: updated.requiresSellerSignature,
      isActive: updated.isActive,
      publishedAt: updated.publishedAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      acceptanceCount: updated._count.acceptances,
    };
  }

  async setVersionActiveState(
    id: string,
    isActive: boolean,
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.termsVersion.findUnique({ where: { id } });
    if (!existing) {
      throw new AppHttpError(404, 'TERMS_VERSION_NOT_FOUND', 'Terms & Conditions version not found.');
    }
    if (isActive && existing.status !== 'PUBLISHED') {
      throw new AppHttpError(
        400,
        'TERMS_NOT_PUBLISHED',
        `Terms version ${existing.versionCode} must be published before activation.`,
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (isActive) {
        await tx.termsVersion.updateMany({ where: { isActive: true }, data: { isActive: false } });
      }
      return tx.termsVersion.update({
        where: { id },
        data: { isActive, updatedByUserId: principal.id },
        include: { _count: { select: { acceptances: true } } },
      });
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: isActive ? 'TERMS_ACTIVATED' : 'TERMS_DEACTIVATED',
      entityType: 'TermsVersion',
      entityId: updated.id,
      before: { isActive: existing.isActive },
      after: { isActive: updated.isActive, versionCode: updated.versionCode },
      ipAddress,
    });

    return {
      id: updated.id,
      versionCode: updated.versionCode,
      title: updated.title,
      content: updated.content,
      contentHash: updated.contentHash,
      status: updated.status,
      requiresSellerSignature: updated.requiresSellerSignature,
      isActive: updated.isActive,
      publishedAt: updated.publishedAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      acceptanceCount: updated._count.acceptances,
    };
  }

  async listAcceptances(query: Record<string, unknown>, termsVersionIdFilter?: string) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const { page, limit, skip, search } = parseListQuery(query, ['acceptedAt'], 'acceptedAt');
    const versionId =
      termsVersionIdFilter || (typeof query.termsVersionId === 'string' && query.termsVersionId ? query.termsVersionId : undefined);
    const sellerId = typeof query.sellerId === 'string' && query.sellerId ? query.sellerId : undefined;

    const where = {
      ...(versionId ? { termsVersionId: versionId } : {}),
      ...(sellerId ? { sellerId } : {}),
      ...(search
        ? {
            OR: [
              { acceptedByName: { contains: search } },
              { purchase: { transactionNumber: { contains: search } } },
              { seller: { fullName: { contains: search } } },
              { seller: { sellerCode: { contains: search } } },
              { termsVersion: { versionCode: { contains: search } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.termsAcceptance.findMany({
        where,
        skip,
        take: limit,
        orderBy: { acceptedAt: 'desc' },
        include: {
          purchase: { select: { id: true, transactionNumber: true, status: true } },
          seller: { select: { id: true, fullName: true, sellerCode: true } },
          termsVersion: { select: { id: true, versionCode: true, title: true } },
          employeeConfirmedBy: { select: { id: true, fullName: true, employeeCode: true } },
          signature: { select: { id: true, fileId: true } },
        },
      }),
      prisma.termsAcceptance.count({ where }),
    ]);

    return {
      items: items.map((a) => ({
        id: a.id,
        purchaseId: a.purchaseId,
        transactionNumber: a.purchase.transactionNumber,
        purchaseStatus: a.purchase.status,
        sellerId: a.sellerId,
        sellerName: a.seller.fullName,
        sellerCode: a.seller.sellerCode,
        termsVersionId: a.termsVersionId,
        versionCode: a.termsVersion.versionCode,
        termsTitle: a.termsVersion.title,
        acceptedByName: a.acceptedByName,
        sellerReviewedCompleteText: a.sellerReviewedCompleteText,
        acceptanceMode: a.acceptanceMode,
        employeeConfirmedBy: a.employeeConfirmedBy,
        employeeConfirmedAt: a.employeeConfirmedAt?.toISOString() ?? null,
        employeeConfirmationNote: a.employeeConfirmationNote,
        signatureId: a.signatureId,
        signatureContentUrl: a.signature ? `/api/v1/documents/files/${a.signature.fileId}/content` : null,
        snapshotHash: a.snapshotHash,
        ipAddress: a.ipAddress,
        acceptedAt: a.acceptedAt.toISOString(),
      })),
      pagination: buildPaginationMeta(page, limit, total),
    };
  }
}
