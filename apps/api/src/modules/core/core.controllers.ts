import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { AppHttpError, sendSuccess } from '../../common/api-response.ts';
import { buildPaginationMeta, parseDateRange, parseListQuery } from '../../common/pagination.ts';
import { sanitizeText } from '../../common/sanitize.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import { requireAuth, requirePermission, type AuthenticatedPrincipal, type AuthenticatedRequest } from '../auth/auth.guard.ts';

function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return '***@***';
  return `${trimmed[0]}***@${trimmed.slice(atIdx + 1)}`;
}

function hasDeviceReadAccess(principal: AuthenticatedPrincipal): boolean {
  return (
    principal.roles.includes('SUPER_ADMIN') ||
    principal.permissions.includes('purchases:read_all') ||
    principal.permissions.includes('purchases:read_own')
  );
}

function canReadAllDeviceScope(principal: AuthenticatedPrincipal): boolean {
  return (
    principal.roles.includes('SUPER_ADMIN') ||
    principal.permissions.includes('purchases:read_all')
  );
}

export function createPartiesRouter(): Router {
  const router = Router();
  const createPartySchema = z.object({
    partyType: z.enum(['INDIVIDUAL', 'DEALER', 'BUSINESS', 'INTERNAL_BRANCH']),
    legalName: z.string().trim().min(2).max(150),
    tradeName: z.string().trim().max(150).optional(),
    primaryPhone: z.string().trim().min(6).max(24),
    email: z.string().trim().email().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
    taxNumber: z.string().trim().max(40).optional(),
    notes: z.string().trim().max(300).optional(),
  });

  router.get('/', requireAuth, requirePermission('sellers:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const canReadSensitive =
        req.authUser!.roles.includes('SUPER_ADMIN') || req.authUser!.permissions.includes('sellers:sensitive_read');
      const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
        req.query as Record<string, unknown>,
        ['createdAt', 'legalName', 'partyCode', 'partyType'],
      );
      const partyType = typeof req.query.partyType === 'string' && req.query.partyType ? req.query.partyType : undefined;
      const dateRange = parseDateRange(req.query as Record<string, unknown>);
      const where = {
        deletedAt: null,
        ...(partyType ? { partyType: partyType as never } : {}),
        ...(dateRange ? { createdAt: dateRange } : {}),
        ...(search
          ? {
              OR: [
                { legalName: { contains: search } },
                { tradeName: { contains: search } },
                { partyCode: { contains: search } },
                { primaryPhone: { contains: search } },
                { taxNumber: { contains: search } },
              ],
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        prisma.party.findMany({ where, skip, take: limit, orderBy: { [sortBy]: sortOrder } }),
        prisma.party.count({ where }),
      ]);
      sendSuccess(
        req,
        res,
        items.map((p) => ({
          ...p,
          primaryPhone: canReadSensitive ? p.primaryPhone : maskPhone(p.primaryPhone),
          email: canReadSensitive ? p.email : maskEmail(p.email),
          createdAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
        })),
        { pagination: buildPaginationMeta(page, limit, total) },
      );
    } catch (error) {
      next(error);
    }
  });

  router.post('/', requireAuth, requirePermission('sellers:write'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const body = createPartySchema.parse(req.body);
      const prisma = getPrismaClient();
      const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
      const party = await prisma.party.create({
        data: {
          partyCode: `MQT-PTY-${suffix}`,
          partyType: body.partyType,
          legalName: sanitizeText(body.legalName),
          tradeName: body.tradeName ? sanitizeText(body.tradeName) : null,
          primaryPhone: sanitizeText(body.primaryPhone),
          email: body.email ? sanitizeText(body.email) : null,
          taxNumber: body.taxNumber ? sanitizeText(body.taxNumber) : null,
          notes: body.notes ? sanitizeText(body.notes) : null,
        },
      });
      await recordAudit({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.roles[0],
        action: 'PARTY_CREATED',
        entityType: 'Party',
        entityId: party.id,
        after: { partyCode: party.partyCode, legalName: party.legalName },
        ipAddress: req.ip,
      });
      sendSuccess(req, res, party, { statusCode: 201 });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createDevicesRouter(): Router {
  const router = Router();

  router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const principal = req.authUser!;
      if (!hasDeviceReadAccess(principal)) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Missing permission to view device inventory.');
      }

      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const canReadAll = canReadAllDeviceScope(principal);
      const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
        req.query as Record<string, unknown>,
        ['createdAt', 'deviceCode', 'conditionGrade'],
      );
      const brandId = typeof req.query.brandId === 'string' && req.query.brandId ? req.query.brandId : undefined;
      const conditionGrade =
        typeof req.query.conditionGrade === 'string' && req.query.conditionGrade ? req.query.conditionGrade : undefined;
      const dateRange = parseDateRange(req.query as Record<string, unknown>);

      const where = {
        deletedAt: null,
        ...(!canReadAll ? { purchaseItems: { some: { purchase: { createdByUserId: principal.id } } } } : {}),
        ...(brandId ? { brandId } : {}),
        ...(conditionGrade ? { conditionGrade: conditionGrade as never } : {}),
        ...(dateRange ? { createdAt: dateRange } : {}),
        ...(search
          ? {
              OR: [
                { deviceCode: { contains: search } },
                { serialNumber: { contains: search } },
                { color: { contains: search } },
                { brand: { name: { contains: search } } },
                { model: { name: { contains: search } } },
                { imeis: { some: { imeiNumber: { contains: search } } } },
                { purchaseItems: { some: { purchase: { transactionNumber: { contains: search } } } } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        prisma.device.findMany({
          where,
          skip,
          take: limit,
          orderBy: { [sortBy]: sortOrder },
          include: {
            brand: { select: { id: true, name: true } },
            model: { select: { id: true, name: true, storageSpec: true, ramSpec: true } },
            imeis: { orderBy: { slotIndex: 'asc' } },
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            purchaseItems: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: {
                purchase: {
                  select: {
                    id: true,
                    transactionNumber: true,
                    status: true,
                    purchasedAt: true,
                    seller: { select: { fullName: true, sellerCode: true } },
                  },
                },
              },
            },
            _count: { select: { images: true, challanItems: true } },
          },
        }),
        prisma.device.count({ where }),
      ]);

      sendSuccess(
        req,
        res,
        items.map((d) => {
          const latestPi = d.purchaseItems[0] ?? null;
          return {
            id: d.id,
            deviceCode: d.deviceCode,
            brandId: d.brandId,
            brandName: d.brand.name,
            modelId: d.modelId,
            modelName: d.model.name,
            storageSpec: d.model.storageSpec,
            ramSpec: d.model.ramSpec,
            color: d.color,
            serialNumber: d.serialNumber,
            conditionGrade: d.conditionGrade,
            imeis: d.imeis.map((i) => ({
              id: i.id,
              slotIndex: i.slotIndex,
              imeiNumber: i.imeiNumber,
              isValidLuhn: i.isValidLuhn,
              recordStatus: i.recordStatus,
              duplicateDisposition: i.duplicateDisposition,
            })),
            primaryImageUrl: d.images[0] ? `/api/v1/documents/files/${d.images[0].fileId}/content` : null,
            imageCount: d._count.images,
            purchase: latestPi
              ? {
                  id: latestPi.purchase.id,
                  transactionNumber: latestPi.purchase.transactionNumber,
                  status: latestPi.purchase.status,
                  purchasedAt: latestPi.purchase.purchasedAt.toISOString(),
                  agreedUnitPrice: latestPi.agreedUnitPrice.toFixed(2),
                  sellerName: latestPi.purchase.seller.fullName,
                  sellerCode: latestPi.purchase.seller.sellerCode,
                }
              : null,
            challanCount: d._count.challanItems,
            createdAt: d.createdAt.toISOString(),
          };
        }),
        { pagination: buildPaginationMeta(page, limit, total) },
      );
    } catch (error) {
      next(error);
    }
  });

  router.get('/imeis', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const principal = req.authUser!;
      if (!hasDeviceReadAccess(principal)) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Missing permission to search IMEI records.');
      }

      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const canReadAll = canReadAllDeviceScope(principal);
      const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
        req.query as Record<string, unknown>,
        ['createdAt', 'imeiNumber', 'recordStatus', 'duplicateDisposition'],
      );
      const recordStatus =
        typeof req.query.recordStatus === 'string' && req.query.recordStatus ? req.query.recordStatus : undefined;
      const duplicateDisposition =
        typeof req.query.duplicateDisposition === 'string' && req.query.duplicateDisposition
          ? req.query.duplicateDisposition
          : undefined;
      const isValidLuhnParam =
        req.query.isValidLuhn === 'true' ? true : req.query.isValidLuhn === 'false' ? false : undefined;
      const dateRange = parseDateRange(req.query as Record<string, unknown>);

      const where = {
        device: {
          deletedAt: null,
          ...(!canReadAll ? { purchaseItems: { some: { purchase: { createdByUserId: principal.id } } } } : {}),
        },
        ...(recordStatus ? { recordStatus: recordStatus as never } : {}),
        ...(duplicateDisposition ? { duplicateDisposition: duplicateDisposition as never } : {}),
        ...(isValidLuhnParam !== undefined ? { isValidLuhn: isValidLuhnParam } : {}),
        ...(dateRange ? { createdAt: dateRange } : {}),
        ...(search
          ? {
              OR: [
                { imeiNumber: { contains: search } },
                { device: { deviceCode: { contains: search } } },
                { device: { serialNumber: { contains: search } } },
                { device: { brand: { name: { contains: search } } } },
                { device: { model: { name: { contains: search } } } },
                { device: { purchaseItems: { some: { purchase: { transactionNumber: { contains: search } } } } } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        prisma.deviceImei.findMany({
          where,
          skip,
          take: limit,
          orderBy: { [sortBy]: sortOrder },
          include: {
            overrideApprovedBy: { select: { id: true, fullName: true, employeeCode: true } },
            device: {
              include: {
                brand: { select: { name: true } },
                model: { select: { name: true, storageSpec: true } },
                purchaseItems: {
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                  include: {
                    purchase: {
                      select: {
                        id: true,
                        transactionNumber: true,
                        status: true,
                        purchasedAt: true,
                        seller: { select: { fullName: true, sellerCode: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        prisma.deviceImei.count({ where }),
      ]);

      sendSuccess(
        req,
        res,
        items.map((row) => {
          const latestPi = row.device.purchaseItems[0] ?? null;
          return {
            id: row.id,
            imeiNumber: row.imeiNumber,
            slotIndex: row.slotIndex,
            isValidLuhn: row.isValidLuhn,
            isPrimary: row.isPrimary,
            recordStatus: row.recordStatus,
            duplicateDisposition: row.duplicateDisposition,
            overrideReason: row.overrideReason,
            overrideApprovedBy: row.overrideApprovedBy,
            deviceId: row.device.id,
            deviceCode: row.device.deviceCode,
            brandName: row.device.brand.name,
            modelName: row.device.model.name,
            storageSpec: row.device.model.storageSpec,
            serialNumber: row.device.serialNumber,
            conditionGrade: row.device.conditionGrade,
            purchase: latestPi
              ? {
                  id: latestPi.purchase.id,
                  transactionNumber: latestPi.purchase.transactionNumber,
                  status: latestPi.purchase.status,
                  purchasedAt: latestPi.purchase.purchasedAt.toISOString(),
                  sellerName: latestPi.purchase.seller.fullName,
                  sellerCode: latestPi.purchase.seller.sellerCode,
                }
              : null,
            createdAt: row.createdAt.toISOString(),
          };
        }),
        { pagination: buildPaginationMeta(page, limit, total) },
      );
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
    try {
      const principal = req.authUser!;
      if (!hasDeviceReadAccess(principal)) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Missing permission to inspect device details.');
      }

      const prisma = getPrismaClient();
      await ensureForeignKeys(prisma);
      const id = String(req.params.id);

      const device = await prisma.device.findUnique({
        where: { id },
        include: {
          brand: { select: { id: true, name: true } },
          model: { select: { id: true, name: true, storageSpec: true, ramSpec: true } },
          imeis: { orderBy: { slotIndex: 'asc' } },
          images: { orderBy: { sortOrder: 'asc' }, include: { file: { select: { originalName: true } } } },
          purchaseItems: {
            orderBy: { createdAt: 'desc' },
            include: {
              purchase: {
                select: {
                  id: true,
                  transactionNumber: true,
                  status: true,
                  purchasedAt: true,
                  createdByUserId: true,
                  seller: { select: { fullName: true, sellerCode: true } },
                },
              },
            },
          },
          challanItems: {
            include: {
              challan: {
                select: {
                  id: true,
                  challanNumber: true,
                  status: true,
                  challanDate: true,
                  receivingPartyName: true,
                  trackingReference: true,
                  deletedAt: true,
                },
              },
            },
          },
        },
      });

      if (!device || device.deletedAt) {
        throw new AppHttpError(404, 'DEVICE_NOT_FOUND', 'Device record not found.');
      }

      const canReadAll = canReadAllDeviceScope(principal);
      if (!canReadAll && !device.purchaseItems.some((pi) => pi.purchase.createdByUserId === principal.id)) {
        throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to view this device.');
      }

      const latestPi = device.purchaseItems[0] ?? null;
      let functionalChecks: Record<string, boolean> = {};
      let accessoriesIncluded: Record<string, boolean> = {};
      try {
        functionalChecks = JSON.parse(device.functionalChecks) as Record<string, boolean>;
      } catch {
        functionalChecks = {};
      }
      try {
        accessoriesIncluded = device.accessoriesIncluded
          ? (JSON.parse(device.accessoriesIncluded) as Record<string, boolean>)
          : {};
      } catch {
        accessoriesIncluded = {};
      }

      sendSuccess(req, res, {
        id: device.id,
        deviceCode: device.deviceCode,
        brandId: device.brandId,
        brandName: device.brand.name,
        modelId: device.modelId,
        modelName: device.model.name,
        storageSpec: device.model.storageSpec,
        ramSpec: device.model.ramSpec,
        color: device.color,
        serialNumber: device.serialNumber,
        conditionGrade: device.conditionGrade,
        functionalChecks,
        accessoriesIncluded,
        notes: device.notes,
        imeis: device.imeis.map((i) => ({
          id: i.id,
          slotIndex: i.slotIndex,
          imeiNumber: i.imeiNumber,
          isValidLuhn: i.isValidLuhn,
          recordStatus: i.recordStatus,
          duplicateDisposition: i.duplicateDisposition,
        })),
        primaryImageUrl: device.images[0] ? `/api/v1/documents/files/${device.images[0].fileId}/content` : null,
        imageCount: device.images.length,
        images: device.images.map((img) => ({
          id: img.id,
          fileId: img.fileId,
          slot: img.slot,
          originalName: img.file.originalName,
          contentUrl: `/api/v1/documents/files/${img.fileId}/content`,
        })),
        purchase: latestPi
          ? {
              id: latestPi.purchase.id,
              transactionNumber: latestPi.purchase.transactionNumber,
              status: latestPi.purchase.status,
              purchasedAt: latestPi.purchase.purchasedAt.toISOString(),
              agreedUnitPrice: latestPi.agreedUnitPrice.toFixed(2),
              sellerName: latestPi.purchase.seller.fullName,
              sellerCode: latestPi.purchase.seller.sellerCode,
            }
          : null,
        challanCount: device.challanItems.filter((ci) => !ci.challan.deletedAt).length,
        challans: device.challanItems
          .filter((ci) => !ci.challan.deletedAt)
          .map((ci) => ({
            id: ci.challan.id,
            challanNumber: ci.challan.challanNumber,
            status: ci.challan.status,
            challanDate: ci.challan.challanDate.toISOString(),
            receivingPartyName: ci.challan.receivingPartyName,
            trackingReference: ci.challan.trackingReference,
          })),
        createdAt: device.createdAt.toISOString(),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createSettingsRouter(): Router {
  const router = Router();

  router.get('/', requireAuth, requirePermission('settings:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const settings = await prisma.companySetting.findMany({ orderBy: [{ category: 'asc' }, { settingKey: 'asc' }] });
      sendSuccess(req, res, settings);
    } catch (error) {
      next(error);
    }
  });

  router.put('/:key', requireAuth, requirePermission('settings:manage'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const key = sanitizeText(String(req.params.key));
      if (!/^[a-zA-Z0-9_.-]{2,80}$/.test(key)) {
        throw new AppHttpError(400, 'INVALID_SETTING_KEY', 'Setting key may contain only letters, numbers, dots, underscores, and hyphens (2-80 chars).');
      }
      const body = z.object({ value: z.unknown(), category: z.string().optional(), description: z.string().optional() }).parse(req.body);
      const existing = await prisma.companySetting.findUnique({ where: { settingKey: key } });
      const updated = await prisma.companySetting.upsert({
        where: { settingKey: key },
        update: {
          settingValueJson: JSON.stringify(body.value),
          updatedByUserId: req.authUser!.id,
          ...(body.description ? { description: body.description } : {}),
        },
        create: {
          settingKey: key,
          category: body.category || 'GENERAL',
          settingValueJson: JSON.stringify(body.value),
          description: body.description,
          updatedByUserId: req.authUser!.id,
        },
      });
      await recordAudit({
        actorUserId: req.authUser!.id,
        actorRole: req.authUser!.roles[0],
        action: 'SETTING_UPDATED',
        entityType: 'CompanySetting',
        entityId: key,
        before: existing?.settingValueJson,
        after: updated.settingValueJson,
        ipAddress: req.ip,
      });
      sendSuccess(req, res, updated);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

export function createNotificationsRouter(): Router {
  const router = Router();

  router.get('/', requireAuth, requirePermission('notifications:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
        req.query as Record<string, unknown>,
        ['createdAt', 'category', 'isRead'],
      );
      const isReadFilter =
        req.query.isRead === 'true' ? true : req.query.isRead === 'false' ? false : undefined;
      const category = typeof req.query.category === 'string' && req.query.category ? req.query.category : undefined;
      const dateRange = parseDateRange(req.query as Record<string, unknown>);

      const where = {
        recipientUserId: req.authUser!.id,
        ...(isReadFilter !== undefined ? { isRead: isReadFilter } : {}),
        ...(category ? { category } : {}),
        ...(dateRange ? { createdAt: dateRange } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search } },
                { message: { contains: search } },
                { category: { contains: search } },
              ],
            }
          : {}),
      };
      const [items, total] = await Promise.all([
        prisma.notification.findMany({ where, skip, take: limit, orderBy: { [sortBy]: sortOrder } }),
        prisma.notification.count({ where }),
      ]);
      sendSuccess(
        req,
        res,
        items.map((n) => ({
          ...n,
          readAt: n.readAt?.toISOString() ?? null,
          createdAt: n.createdAt.toISOString(),
        })),
        { pagination: buildPaginationMeta(page, limit, total) },
      );
    } catch (error) {
      next(error);
    }
  });

  router.get('/unread-count', requireAuth, requirePermission('notifications:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const unreadCount = await prisma.notification.count({
        where: { recipientUserId: req.authUser!.id, isRead: false },
      });
      sendSuccess(req, res, { unreadCount });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/read-all', requireAuth, requirePermission('notifications:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const result = await prisma.notification.updateMany({
        where: { recipientUserId: req.authUser!.id, isRead: false },
        data: { isRead: true, readAt: new Date() },
      });
      sendSuccess(req, res, { markedCount: result.count });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id/read', requireAuth, requirePermission('notifications:read'), async (req: AuthenticatedRequest, res, next) => {
    try {
      const prisma = getPrismaClient();
      const id = String(req.params.id);
      const result = await prisma.notification.updateMany({
        where: { id, recipientUserId: req.authUser!.id },
        data: { isRead: true, readAt: new Date() },
      });
      if (result.count === 0) {
        throw new AppHttpError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
      }
      sendSuccess(req, res, { id, isRead: true });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
