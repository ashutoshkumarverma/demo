import crypto from 'node:crypto';
import type { ChallanFieldConfigDto } from '@masq/api-contracts';
import { Router } from 'express';
import { z } from 'zod';
import { loadEnvironment } from '../../../../../infrastructure/env/env.schema.ts';
import { createStorageProvider } from '../../../../../infrastructure/storage/storage.provider.ts';
import { AppHttpError, sendSuccess } from '../../common/api-response.ts';
import { buildPaginationMeta, parseListQuery } from '../../common/pagination.ts';
import { createRateLimiter } from '../../common/rate-limiter.ts';
import { sanitizeText, validateUploadMetadata } from '../../common/sanitize.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import { requireAuth, requirePermission, type AuthenticatedRequest } from '../auth/auth.guard.ts';

const fileCategoryEnum = z.enum([
  'KYC_DOCUMENT',
  'SELLER_PHOTO',
  'DEVICE_IMAGE',
  'SIGNATURE_PNG',
  'PURCHASE_RECEIPT_PDF',
  'DELIVERY_CHALLAN_PDF',
  'COMPANY_LOGO',
  'COMPANY_STAMP',
  'LETTERHEAD_ASSET',
  'BACKUP_ARCHIVE',
]);

const uploadSchema = z.object({
  category: fileCategoryEnum.default('DEVICE_IMAGE'),
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  base64Data: z.string().min(8),
});

export function verifyMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.byteLength < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

function extensionForMime(mimeType: string): string {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'bin';
  }
}

const fieldConfigSchema = z.object({
  showPurchaseRef: z.boolean().default(true),
  showShipmentRef: z.boolean().default(true),
  showCourierTracking: z.boolean().default(true),
  showDeclaredValue: z.boolean().default(false),
  showTaxNotice: z.boolean().default(true),
  showImeiSerial: z.boolean().default(true),
  showColor: z.boolean().default(true),
  customFields: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(40),
        label: z.string().trim().min(1).max(80),
        required: z.boolean().optional(),
      }),
    )
    .max(12)
    .default([]),
});

export function parseChallanFieldConfig(raw?: string | null): ChallanFieldConfigDto {
  const defaults: ChallanFieldConfigDto = {
    showPurchaseRef: true,
    showShipmentRef: true,
    showCourierTracking: true,
    showDeclaredValue: false,
    showTaxNotice: true,
    showImeiSerial: true,
    showColor: true,
    customFields: [],
  };
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<ChallanFieldConfigDto>;
    return {
      ...defaults,
      ...parsed,
      customFields: Array.isArray(parsed.customFields) ? parsed.customFields : [],
    };
  } catch {
    return defaults;
  }
}

const createTemplateSchema = z.object({
  templateCode: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[A-Za-z0-9_-]+$/, 'Template code may contain only letters, numbers, hyphens, and underscores.'),
  name: z.string().trim().min(2).max(150),
  templateType: z.enum(['PURCHASE_RECEIPT', 'DELIVERY_CHALLAN']).default('DELIVERY_CHALLAN'),
  challanDocType: z.string().trim().min(2).max(60).default('INTER_STATE_INWARD_COURIER'),
  numberingFormat: z.string().trim().min(4).max(80).default('MQT-DC-{YYYY}{MM}{DD}-{SEQ}'),
  companyName: z.string().trim().min(2).max(150),
  tagline: z.string().trim().max(200).optional().nullable(),
  addressLine: z.string().trim().min(3).max(300),
  taxNumber: z.string().trim().max(60).optional().nullable(),
  contactPhone: z.string().trim().max(40).optional().nullable(),
  contactEmail: z
    .string()
    .trim()
    .email()
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  authorisedSignatoryName: z.string().trim().max(120).optional().nullable(),
  authorisedSignatoryTitle: z.string().trim().max(120).optional().nullable(),
  signatureMode: z
    .enum(['VISUAL_SPECIMEN_IMAGE', 'APPROVED_DSC_PENDING', 'APPROVED_DSC_PROVIDER'])
    .default('VISUAL_SPECIMEN_IMAGE'),
  footerText: z.string().trim().max(500).optional().nullable(),
  complianceNotice: z.string().trim().max(800).optional().nullable(),
  fieldConfig: fieldConfigSchema.optional(),
  logoFileId: z.string().min(4).optional().nullable(),
  stampFileId: z.string().min(4).optional().nullable(),
  letterheadFileId: z.string().min(4).optional().nullable(),
  signatureFileId: z.string().min(4).optional().nullable(),
  isDefault: z.boolean().optional(),
});

const updateTemplateSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  challanDocType: z.string().trim().min(2).max(60).optional(),
  numberingFormat: z.string().trim().min(4).max(80).optional(),
  companyName: z.string().trim().min(2).max(150).optional(),
  tagline: z.string().trim().max(200).optional().nullable(),
  addressLine: z.string().trim().min(3).max(300).optional(),
  taxNumber: z.string().trim().max(60).optional().nullable(),
  contactPhone: z.string().trim().max(40).optional().nullable(),
  contactEmail: z
    .string()
    .trim()
    .email()
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  authorisedSignatoryName: z.string().trim().max(120).optional().nullable(),
  authorisedSignatoryTitle: z.string().trim().max(120).optional().nullable(),
  signatureMode: z.enum(['VISUAL_SPECIMEN_IMAGE', 'APPROVED_DSC_PENDING', 'APPROVED_DSC_PROVIDER']).optional(),
  footerText: z.string().trim().max(500).optional().nullable(),
  complianceNotice: z.string().trim().max(800).optional().nullable(),
  fieldConfig: fieldConfigSchema.optional(),
  logoFileId: z.string().min(4).optional().nullable(),
  stampFileId: z.string().min(4).optional().nullable(),
  letterheadFileId: z.string().min(4).optional().nullable(),
  signatureFileId: z.string().min(4).optional().nullable(),
  isDefault: z.boolean().optional(),
});

function serializeTemplate(t: {
  id: string;
  templateCode: string;
  name: string;
  templateType: string;
  challanDocType: string;
  numberingFormat: string;
  companyName: string;
  tagline: string | null;
  addressLine: string;
  taxNumber: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  authorisedSignatoryName: string | null;
  authorisedSignatoryTitle: string | null;
  signatureMode: string;
  footerText: string | null;
  complianceNotice: string | null;
  fieldConfigJson: string | null;
  logoFileId: string | null;
  stampFileId: string | null;
  letterheadFileId: string | null;
  signatureFileId: string | null;
  isDefault: boolean;
  letterheadFile?: { mimeType: string } | null;
}) {
  return {
    id: t.id,
    templateCode: t.templateCode,
    name: t.name,
    templateType: t.templateType,
    challanDocType: t.challanDocType,
    numberingFormat: t.numberingFormat,
    companyName: t.companyName,
    tagline: t.tagline,
    addressLine: t.addressLine,
    taxNumber: t.taxNumber,
    contactPhone: t.contactPhone,
    contactEmail: t.contactEmail,
    authorisedSignatoryName: t.authorisedSignatoryName,
    authorisedSignatoryTitle: t.authorisedSignatoryTitle,
    signatureMode: t.signatureMode,
    footerText: t.footerText,
    complianceNotice: t.complianceNotice,
    fieldConfig: parseChallanFieldConfig(t.fieldConfigJson),
    logoFileId: t.logoFileId,
    logoContentUrl: t.logoFileId ? `/api/v1/documents/files/${t.logoFileId}/content` : null,
    stampFileId: t.stampFileId,
    stampContentUrl: t.stampFileId ? `/api/v1/documents/files/${t.stampFileId}/content` : null,
    letterheadFileId: t.letterheadFileId,
    letterheadContentUrl: t.letterheadFileId ? `/api/v1/documents/files/${t.letterheadFileId}/content` : null,
    letterheadMimeType: t.letterheadFile?.mimeType ?? null,
    signatureFileId: t.signatureFileId,
    signatureContentUrl: t.signatureFileId ? `/api/v1/documents/files/${t.signatureFileId}/content` : null,
    isDefault: t.isDefault,
  };
}

export function createDocumentsRouter(): Router {
  const router = Router();
  const uploadRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 120, keyPrefix: 'doc_upload' });

  function getStorage() {
    const env = loadEnvironment();
    return createStorageProvider('local', env.LOCAL_STORAGE_DIR);
  }

  async function validateTemplateFiles(
    prisma: ReturnType<typeof getPrismaClient>,
    input: {
      logoFileId?: string | null;
      stampFileId?: string | null;
      letterheadFileId?: string | null;
      signatureFileId?: string | null;
    },
  ) {
    if (input.logoFileId) {
      const logoFile = await prisma.fileMetadata.findUnique({ where: { id: input.logoFileId } });
      if (!logoFile || logoFile.deletedAt || !['image/png', 'image/jpeg'].includes(logoFile.mimeType)) {
        throw new AppHttpError(400, 'INVALID_LOGO_FILE', 'Company logo must be a valid uploaded PNG or JPEG image.');
      }
    }
    if (input.stampFileId) {
      const stampFile = await prisma.fileMetadata.findUnique({ where: { id: input.stampFileId } });
      if (!stampFile || stampFile.deletedAt || !['image/png', 'image/jpeg'].includes(stampFile.mimeType)) {
        throw new AppHttpError(400, 'INVALID_STAMP_FILE', 'Company stamp must be a valid uploaded PNG or JPEG image.');
      }
    }
    if (input.letterheadFileId) {
      const lhFile = await prisma.fileMetadata.findUnique({ where: { id: input.letterheadFileId } });
      if (!lhFile || lhFile.deletedAt || !['image/png', 'image/jpeg', 'application/pdf'].includes(lhFile.mimeType)) {
        throw new AppHttpError(
          400,
          'INVALID_LETTERHEAD_FILE',
          'Letterhead asset must be a valid uploaded PNG, JPEG, or PDF file.',
        );
      }
    }
    if (input.signatureFileId) {
      const sigFile = await prisma.fileMetadata.findUnique({ where: { id: input.signatureFileId } });
      if (!sigFile || sigFile.deletedAt || !['image/png', 'image/jpeg'].includes(sigFile.mimeType)) {
        throw new AppHttpError(
          400,
          'INVALID_SIGNATURE_FILE',
          'Authorised signatory signature image must be a valid uploaded PNG or JPEG file.',
        );
      }
    }
  }

  router.get('/templates', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const templateTypeFilter =
        typeof req.query.templateType === 'string' && req.query.templateType ? req.query.templateType : undefined;
      const templates = await prisma.documentTemplate.findMany({
        where: {
          deletedAt: null,
          ...(templateTypeFilter === 'PURCHASE_RECEIPT' || templateTypeFilter === 'DELIVERY_CHALLAN'
            ? { templateType: templateTypeFilter }
            : {}),
        },
        include: { letterheadFile: { select: { mimeType: true } } },
        orderBy: [{ templateType: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      sendSuccess(req, res, templates.map(serializeTemplate));
    } catch (error) {
      next(error);
    }
  });

  router.post('/templates', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const body = createTemplateSchema.parse(req.body);

      const dup = await prisma.documentTemplate.findUnique({ where: { templateCode: body.templateCode } });
      if (dup) {
        throw new AppHttpError(409, 'TEMPLATE_CODE_EXISTS', `Template code ${body.templateCode} already exists.`);
      }

      await validateTemplateFiles(prisma, body);

      const created = await prisma.$transaction(async (tx) => {
        if (body.isDefault) {
          await tx.documentTemplate.updateMany({
            where: { templateType: body.templateType, deletedAt: null },
            data: { isDefault: false },
          });
        }
        return tx.documentTemplate.create({
          data: {
            templateCode: sanitizeText(body.templateCode).toUpperCase(),
            name: sanitizeText(body.name),
            templateType: body.templateType,
            challanDocType: sanitizeText(body.challanDocType),
            numberingFormat: sanitizeText(body.numberingFormat),
            companyName: sanitizeText(body.companyName),
            tagline: body.tagline ? sanitizeText(body.tagline) : null,
            addressLine: sanitizeText(body.addressLine),
            taxNumber: body.taxNumber ? sanitizeText(body.taxNumber) : null,
            contactPhone: body.contactPhone ? sanitizeText(body.contactPhone) : null,
            contactEmail: body.contactEmail ? sanitizeText(body.contactEmail) : null,
            authorisedSignatoryName: body.authorisedSignatoryName ? sanitizeText(body.authorisedSignatoryName) : null,
            authorisedSignatoryTitle: body.authorisedSignatoryTitle ? sanitizeText(body.authorisedSignatoryTitle) : null,
            signatureMode: body.signatureMode,
            footerText: body.footerText ? sanitizeText(body.footerText) : null,
            complianceNotice: body.complianceNotice ? sanitizeText(body.complianceNotice) : null,
            fieldConfigJson: JSON.stringify(body.fieldConfig ?? parseChallanFieldConfig(null)),
            logoFileId: body.logoFileId ?? null,
            stampFileId: body.stampFileId ?? null,
            letterheadFileId: body.letterheadFileId ?? null,
            signatureFileId: body.signatureFileId ?? null,
            isDefault: Boolean(body.isDefault),
          },
          include: { letterheadFile: { select: { mimeType: true } } },
        });
      });

      await recordAudit({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.roles[0],
        action: 'DOCUMENT_TEMPLATE_CREATED',
        entityType: 'DocumentTemplate',
        entityId: created.id,
        after: {
          templateCode: created.templateCode,
          templateType: created.templateType,
          challanDocType: created.challanDocType,
          numberingFormat: created.numberingFormat,
        },
        ipAddress: req.ip,
      });

      sendSuccess(req, res, serializeTemplate(created), {
        statusCode: 201,
        message: `Document template ${created.templateCode} created.`,
      });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/templates/:id', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const id = String(req.params.id);
      const body = updateTemplateSchema.parse(req.body);

      const existing = await prisma.documentTemplate.findUnique({ where: { id } });
      if (!existing || existing.deletedAt) {
        throw new AppHttpError(404, 'TEMPLATE_NOT_FOUND', 'Document template not found.');
      }

      await validateTemplateFiles(prisma, body);

      const updated = await prisma.$transaction(async (tx) => {
        if (body.isDefault) {
          await tx.documentTemplate.updateMany({
            where: { templateType: existing.templateType, deletedAt: null, id: { not: id } },
            data: { isDefault: false },
          });
        }
        return tx.documentTemplate.update({
          where: { id },
          data: {
            ...(body.name !== undefined ? { name: sanitizeText(body.name) } : {}),
            ...(body.challanDocType !== undefined ? { challanDocType: sanitizeText(body.challanDocType) } : {}),
            ...(body.numberingFormat !== undefined ? { numberingFormat: sanitizeText(body.numberingFormat) } : {}),
            ...(body.companyName !== undefined ? { companyName: sanitizeText(body.companyName) } : {}),
            ...(body.tagline !== undefined ? { tagline: body.tagline ? sanitizeText(body.tagline) : null } : {}),
            ...(body.addressLine !== undefined ? { addressLine: sanitizeText(body.addressLine) } : {}),
            ...(body.taxNumber !== undefined ? { taxNumber: body.taxNumber ? sanitizeText(body.taxNumber) : null } : {}),
            ...(body.contactPhone !== undefined
              ? { contactPhone: body.contactPhone ? sanitizeText(body.contactPhone) : null }
              : {}),
            ...(body.contactEmail !== undefined
              ? { contactEmail: body.contactEmail ? sanitizeText(body.contactEmail) : null }
              : {}),
            ...(body.authorisedSignatoryName !== undefined
              ? {
                  authorisedSignatoryName: body.authorisedSignatoryName
                    ? sanitizeText(body.authorisedSignatoryName)
                    : null,
                }
              : {}),
            ...(body.authorisedSignatoryTitle !== undefined
              ? {
                  authorisedSignatoryTitle: body.authorisedSignatoryTitle
                    ? sanitizeText(body.authorisedSignatoryTitle)
                    : null,
                }
              : {}),
            ...(body.signatureMode !== undefined ? { signatureMode: body.signatureMode } : {}),
            ...(body.footerText !== undefined ? { footerText: body.footerText ? sanitizeText(body.footerText) : null } : {}),
            ...(body.complianceNotice !== undefined
              ? { complianceNotice: body.complianceNotice ? sanitizeText(body.complianceNotice) : null }
              : {}),
            ...(body.fieldConfig !== undefined ? { fieldConfigJson: JSON.stringify(body.fieldConfig) } : {}),
            ...(body.logoFileId !== undefined ? { logoFileId: body.logoFileId } : {}),
            ...(body.stampFileId !== undefined ? { stampFileId: body.stampFileId } : {}),
            ...(body.letterheadFileId !== undefined ? { letterheadFileId: body.letterheadFileId } : {}),
            ...(body.signatureFileId !== undefined ? { signatureFileId: body.signatureFileId } : {}),
            ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
          },
          include: { letterheadFile: { select: { mimeType: true } } },
        });
      });

      await recordAudit({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.roles[0],
        action: 'DOCUMENT_TEMPLATE_UPDATED',
        entityType: 'DocumentTemplate',
        entityId: updated.id,
        before: {
          companyName: existing.companyName,
          addressLine: existing.addressLine,
          numberingFormat: existing.numberingFormat,
          letterheadFileId: existing.letterheadFileId,
        },
        after: {
          companyName: updated.companyName,
          addressLine: updated.addressLine,
          numberingFormat: updated.numberingFormat,
          letterheadFileId: updated.letterheadFileId,
        },
        ipAddress: req.ip,
      });

      sendSuccess(req, res, serializeTemplate(updated), { message: 'Document template updated.' });
    } catch (error) {
      next(error);
    }
  });

  router.get('/', requireAuth, requirePermission('documents:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const principal = req.authUser!;
      const canReadAllDocs =
        principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
      const { page, limit, skip } = parseListQuery(req.query as Record<string, unknown>, ['createdAt']);
      const where = {
        deletedAt: null,
        ...(canReadAllDocs ? {} : { uploadedByUserId: principal.id }),
      };
      const [items, total] = await Promise.all([
        prisma.fileMetadata.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
        prisma.fileMetadata.count({ where }),
      ]);
      sendSuccess(req, res, items, { pagination: buildPaginationMeta(page, limit, total) });
    } catch (error) {
      next(error);
    }
  });

  router.post('/validate-upload', requireAuth, requirePermission('documents:upload'), (req: AuthenticatedRequest, res, next) => {
    try {
      const body = z.object({ mimeType: z.string(), sizeBytes: z.number().int() }).parse(req.body);
      const check = validateUploadMetadata(body.mimeType, body.sizeBytes);
      if (!check.valid) {
        throw new AppHttpError(400, 'INVALID_FILE_UPLOAD', check.reason || 'Invalid upload metadata.');
      }
      sendSuccess(req, res, check);
    } catch (error) {
      next(error);
    }
  });

  router.post('/upload', requireAuth, requirePermission('documents:upload'), uploadRateLimit, async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = uploadSchema.parse(req.body);
      const strippedBase64 = body.base64Data.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, '').trim();
      const buffer = Buffer.from(strippedBase64, 'base64');

      const metaCheck = validateUploadMetadata(body.mimeType, buffer.byteLength);
      if (!metaCheck.valid) {
        throw new AppHttpError(400, 'INVALID_FILE_UPLOAD', metaCheck.reason || 'Invalid file size or MIME type.');
      }

      if (!verifyMagicBytes(body.mimeType, buffer)) {
        throw new AppHttpError(
          400,
          'INVALID_FILE_SIGNATURE',
          `Uploaded binary content does not match declared MIME type (${body.mimeType}).`,
        );
      }

      const ext = extensionForMime(body.mimeType);
      const now = new Date();
      const monthPrefix = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const safeFileId = crypto.randomUUID();
      const relativeKey = `${body.category.toLowerCase()}/${monthPrefix}/${safeFileId}.${ext}`;

      const storage = getStorage();
      const stored = await storage.saveObject(relativeKey, buffer);

      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const referenceNumber = `MQT-DOC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

      const record = await prisma.fileMetadata.create({
        data: {
          referenceNumber,
          category: body.category,
          storageDriver: stored.storageDriver,
          storageKey: stored.storageKey,
          originalName: sanitizeText(body.fileName).replace(/[/\\]/g, '_'),
          mimeType: body.mimeType,
          sizeBytes: stored.sizeBytes,
          sha256Checksum: stored.sha256Checksum,
          uploadedByUserId: req.authUser!.id,
        },
      });

      await recordAudit({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.roles[0],
        action: 'DOCUMENT_UPLOADED',
        entityType: 'FileMetadata',
        entityId: record.id,
        after: {
          referenceNumber: record.referenceNumber,
          category: record.category,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
        },
        ipAddress: req.ip,
      });

      sendSuccess(
        req,
        res,
        {
          id: record.id,
          referenceNumber: record.referenceNumber,
          category: record.category,
          originalName: record.originalName,
          mimeType: record.mimeType,
          sizeBytes: record.sizeBytes,
          sha256Checksum: record.sha256Checksum,
          contentUrl: `/api/v1/documents/files/${record.id}/content`,
        },
        { statusCode: 201, message: 'Document stored in private vault.' },
      );
    } catch (error) {
      next(error);
    }
  });

  router.get('/files/:id/content', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const fileId = String(req.params.id);

      const file = await prisma.fileMetadata.findUnique({
        where: { id: fileId },
        include: {
          deviceImages: {
            include: {
              device: {
                include: {
                  purchaseItems: {
                    include: { purchase: { select: { createdByUserId: true } } },
                  },
                },
              },
            },
          },
          signatures: {
            include: { purchase: { select: { createdByUserId: true } } },
          },
          receipts: {
            include: { purchase: { select: { createdByUserId: true } } },
          },
          challans: {
            select: { createdByUserId: true },
          },
          templateSignatures: {
            select: { id: true },
          },
        },
      });

      if (!file || file.deletedAt) {
        throw new AppHttpError(404, 'FILE_NOT_FOUND', 'Requested file was not found.');
      }

      const principal = req.authUser!;
      const isSuperAdmin = principal.roles.includes('SUPER_ADMIN');
      const canReadAllPurchaseDocs = isSuperAdmin || principal.permissions.includes('purchases:read_all');
      const canReadChallanDocs = isSuperAdmin || principal.permissions.includes('challans:manage');
      const canReadSensitiveKyc = isSuperAdmin || principal.permissions.includes('sellers:sensitive_read');
      const canReadSignatoryTemplates =
        isSuperAdmin ||
        principal.permissions.includes('settings:read') ||
        principal.permissions.includes('settings:manage') ||
        principal.permissions.includes('challans:manage');

      const isTemplateSignatureAsset = file.templateSignatures.length > 0;
      const isCompanyBrandingAsset =
        file.category === 'COMPANY_LOGO' ||
        file.category === 'COMPANY_STAMP' ||
        file.category === 'LETTERHEAD_ASSET';
      const ownsUpload = file.uploadedByUserId === principal.id;
      const ownsLinkedPurchase =
        file.deviceImages.some((di) => di.device.purchaseItems.some((pi) => pi.purchase.createdByUserId === principal.id)) ||
        file.signatures.some((s) => s.purchase.createdByUserId === principal.id) ||
        file.receipts.some((r) => r.purchase.createdByUserId === principal.id) ||
        file.challans.some((c) => c.createdByUserId === principal.id);

      let isAuthorised = false;
      if (isTemplateSignatureAsset) {
        isAuthorised = canReadSignatoryTemplates || ownsUpload;
      } else if (isCompanyBrandingAsset) {
        isAuthorised = true;
      } else if (file.category === 'KYC_DOCUMENT') {
        isAuthorised = (canReadAllPurchaseDocs && canReadSensitiveKyc) || ownsUpload;
      } else if (file.category === 'DELIVERY_CHALLAN_PDF' || file.challans.length > 0) {
        isAuthorised = canReadAllPurchaseDocs || canReadChallanDocs || ownsUpload || ownsLinkedPurchase;
      } else {
        isAuthorised = canReadAllPurchaseDocs || ownsUpload || ownsLinkedPurchase;
      }

      if (!isAuthorised) {
        throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to view this private document.');
      }

      const storage = getStorage();
      const content = await storage.readObject(file.storageKey);

      const forceDownload = req.query.download === '1' || req.query.download === 'true';
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader(
        'Content-Disposition',
        `${forceDownload ? 'attachment' : 'inline'}; filename="${file.originalName.replace(/"/g, '')}"`,
      );
      res.send(content);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
