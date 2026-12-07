import crypto from 'node:crypto';
import type { ChallanPurposeType } from '@masq/api-contracts';
import { loadEnvironment } from '../../../../../infrastructure/env/env.schema.ts';
import { createStorageProvider } from '../../../../../infrastructure/storage/storage.provider.ts';
import { AppHttpError } from '../../common/api-response.ts';
import { buildPaginationMeta, parseDateRange, parseListQuery } from '../../common/pagination.ts';
import { sanitizeText } from '../../common/sanitize.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import type { AuthenticatedPrincipal } from '../auth/auth.guard.ts';
import { parseChallanFieldConfig } from '../documents/documents.controller.ts';
import { buildDeliveryChallanPdfBuffer } from './challan-pdf.generator.ts';

function formatChallanNumberFromTemplate(format: string, sequenceNumber: number, date: Date): string {
  const yyyy = String(date.getUTCFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const seq = String(sequenceNumber).padStart(4, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();

  let out = format.trim() || 'MQT-DC-{YYYY}{MM}{DD}-{SEQ}';
  out = out
    .replace(/\{PREFIX\}/g, 'MQT-DC')
    .replace(/\{YYYY\}/g, yyyy)
    .replace(/\{YY\}/g, yy)
    .replace(/\{MM\}/g, mm)
    .replace(/\{DD\}/g, dd)
    .replace(/\{SEQ\}/g, seq)
    .replace(/\{RAND\}/g, rand);

  if (!format.includes('{SEQ}') && !format.includes('{RAND}')) {
    out = `${out}-${seq}`;
  }
  return out.toUpperCase();
}

function generateChallanVerificationCode(): string {
  return `MQT-DCV-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
}

export interface CreateChallanInput {
  purchaseId?: string;
  partyId?: string;
  templateId?: string;
  documentType?: string;
  purpose: ChallanPurposeType;
  challanDate?: string;
  purchaseReference?: string;
  shipmentReference?: string;
  dispatchingPartyName: string;
  fromLocation: string;
  receivingPartyName: string;
  toLocation: string;
  destinationConfirmed: boolean;
  transportMode: string;
  courierName?: string;
  trackingReference?: string;
  handlerName: string;
  handlerPhone?: string;
  vehicleNumber?: string;
  remarks?: string;
  dispatchImmediately?: boolean;
  customFields?: Record<string, string>;
  items: Array<{
    deviceId: string;
    quantity?: number;
    declaredValue?: number | null;
    notes?: string;
  }>;
}

export class ChallansService {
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

  private serializeChallan(c: {
    id: string;
    challanNumber: string;
    verificationCode: string | null;
    purpose: string;
    documentType: string;
    status: string;
    challanDate: Date;
    purchaseId: string | null;
    purchaseReference: string | null;
    shipmentReference: string | null;
    dispatchingPartyName: string;
    fromLocation: string;
    receivingPartyName: string;
    toLocation: string;
    destinationConfirmed: boolean;
    transportMode: string;
    courierName: string | null;
    trackingReference: string | null;
    handlerName: string;
    handlerPhone: string | null;
    vehicleNumber: string | null;
    authorisedSignatoryName: string | null;
    signatureMode: string;
    customFieldsJson: string | null;
    remarks: string | null;
    templateId: string | null;
    template?: { name: string } | null;
    fileId: string | null;
    pdfSha256Checksum: string | null;
    reprintCount: number;
    lastReprintedAt: Date | null;
    createdBy: { id: string; fullName: string; employeeCode: string };
    receivedBy: { id: string; fullName: string; employeeCode: string } | null;
    dispatchedAt: Date | null;
    receivedAt: Date | null;
    createdAt: Date;
    items: Array<{
      id: string;
      deviceId: string;
      quantity: number;
      declaredValue: { toFixed: (n: number) => string } | null;
      notes: string | null;
      device: {
        deviceCode: string;
        color: string | null;
        serialNumber: string | null;
        brand: { name: string };
        model: { name: string; storageSpec: string };
        imeis: Array<{ slotIndex: number; imeiNumber: string }>;
      };
    }>;
  }) {
    let customFields: Record<string, string> = {};
    if (c.customFieldsJson) {
      try {
        customFields = JSON.parse(c.customFieldsJson) as Record<string, string>;
      } catch {
        customFields = {};
      }
    }

    return {
      id: c.id,
      challanNumber: c.challanNumber,
      verificationCode: c.verificationCode,
      purpose: c.purpose,
      documentType: c.documentType,
      status: c.status,
      challanDate: c.challanDate.toISOString(),
      purchaseId: c.purchaseId,
      purchaseReference: c.purchaseReference,
      shipmentReference: c.shipmentReference,
      dispatchingPartyName: c.dispatchingPartyName,
      fromLocation: c.fromLocation,
      receivingPartyName: c.receivingPartyName,
      toLocation: c.toLocation,
      destinationConfirmed: c.destinationConfirmed,
      transportMode: c.transportMode,
      courierName: c.courierName,
      trackingReference: c.trackingReference,
      handlerName: c.handlerName,
      handlerPhone: c.handlerPhone,
      vehicleNumber: c.vehicleNumber,
      authorisedSignatoryName: c.authorisedSignatoryName,
      signatureMode: c.signatureMode,
      customFields,
      remarks: c.remarks,
      templateId: c.templateId,
      templateName: c.template?.name ?? null,
      fileId: c.fileId,
      pdfSha256Checksum: c.pdfSha256Checksum,
      reprintCount: c.reprintCount,
      lastReprintedAt: c.lastReprintedAt?.toISOString() ?? null,
      createdBy: c.createdBy,
      receivedBy: c.receivedBy,
      dispatchedAt: c.dispatchedAt?.toISOString() ?? null,
      receivedAt: c.receivedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
      contentUrl: c.fileId ? `/api/v1/documents/files/${c.fileId}/content` : null,
      downloadUrl: c.fileId ? `/api/v1/documents/files/${c.fileId}/content?download=1` : null,
      items: c.items.map((it) => {
        const im1 = it.device.imeis.find((i) => i.slotIndex === 1)?.imeiNumber ?? it.device.imeis[0]?.imeiNumber ?? '—';
        const im2 = it.device.imeis.find((i) => i.slotIndex === 2)?.imeiNumber ?? null;
        return {
          id: it.id,
          deviceId: it.deviceId,
          deviceCode: it.device.deviceCode,
          brandName: it.device.brand.name,
          modelName: it.device.model.name,
          storageSpec: it.device.model.storageSpec,
          color: it.device.color,
          serialNumber: it.device.serialNumber,
          imei1: im1,
          imei2: im2,
          quantity: it.quantity,
          declaredValue: it.declaredValue ? it.declaredValue.toFixed(2) : null,
          notes: it.notes,
        };
      }),
    };
  }

  async createChallan(input: CreateChallanInput, principal: AuthenticatedPrincipal, ipAddress?: string) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const hasManage =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('challans:manage');
    const canCreateForPurchase =
      Boolean(input.purchaseId) && principal.permissions.includes('purchases:create');

    if (!hasManage && !canCreateForPurchase) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Missing challans:manage permission to generate delivery challans.');
    }

    if (!input.destinationConfirmed) {
      throw new AppHttpError(
        400,
        'DESTINATION_CONFIRMATION_REQUIRED',
        'Please review and explicitly confirm the receiving destination and dispatch details before generating the Delivery Challan.',
      );
    }

    if (!input.items || input.items.length === 0) {
      throw new AppHttpError(400, 'CHALLAN_ITEMS_REQUIRED', 'At least one device must be selected for the delivery challan.');
    }

    let linkedPurchase: {
      id: string;
      transactionNumber: string;
      status: string;
      createdByUserId: string;
      partyId: string | null;
      items: Array<{ deviceId: string }>;
    } | null = null;

    if (input.purchaseId) {
      linkedPurchase = await prisma.purchase.findUnique({
        where: { id: input.purchaseId },
        select: {
          id: true,
          transactionNumber: true,
          status: true,
          createdByUserId: true,
          partyId: true,
          items: { select: { deviceId: true } },
        },
      });
      if (!linkedPurchase) {
        throw new AppHttpError(404, 'PURCHASE_NOT_FOUND', 'Linked purchase transaction was not found.');
      }
      if (linkedPurchase.status === 'VOIDED' || linkedPurchase.status === 'CANCELLED') {
        throw new AppHttpError(
          409,
          'INVALID_PURCHASE_STATUS',
          `Cannot issue a delivery challan from a ${linkedPurchase.status} transaction.`,
        );
      }
      if (!hasManage && linkedPurchase.createdByUserId !== principal.id) {
        throw new AppHttpError(
          403,
          'FORBIDDEN',
          'You may only generate challans for your own purchase transactions unless granted challans:manage.',
        );
      }
      const purchaseDeviceIds = new Set(linkedPurchase.items.map((i) => i.deviceId));
      const invalidSelection = input.items.find((it) => !purchaseDeviceIds.has(it.deviceId));
      if (invalidSelection) {
        throw new AppHttpError(
          400,
          'DEVICE_NOT_IN_PURCHASE',
          `Selected device ${invalidSelection.deviceId} does not belong to purchase ${linkedPurchase.transactionNumber}.`,
        );
      }
    }

    const deviceIds = Array.from(new Set(input.items.map((i) => i.deviceId)));
    const devices = await prisma.device.findMany({
      where: { id: { in: deviceIds }, deletedAt: null },
      include: {
        brand: { select: { name: true } },
        model: { select: { name: true, storageSpec: true } },
        imeis: { orderBy: { slotIndex: 'asc' } },
      },
    });
    if (devices.length !== deviceIds.length) {
      throw new AppHttpError(404, 'DEVICE_NOT_FOUND', 'One or more selected devices do not exist.');
    }
    const deviceById = new Map(devices.map((d) => [d.id, d]));

    const template = input.templateId
      ? await prisma.documentTemplate.findFirst({
          where: { id: input.templateId, templateType: 'DELIVERY_CHALLAN', deletedAt: null },
          include: { logoFile: true, stampFile: true, letterheadFile: true, signatureFile: true },
        })
      : await prisma.documentTemplate.findFirst({
          where: { templateType: 'DELIVERY_CHALLAN', isDefault: true, deletedAt: null },
          include: { logoFile: true, stampFile: true, letterheadFile: true, signatureFile: true },
        });

    if (input.templateId && !template) {
      throw new AppHttpError(404, 'TEMPLATE_NOT_FOUND', 'Requested delivery challan template was not found.');
    }

    const fieldConfig = parseChallanFieldConfig(template?.fieldConfigJson);
    const cleanCustomFields: Record<string, string> = {};
    const incomingCustom = input.customFields ?? {};
    for (const def of fieldConfig.customFields) {
      const val = typeof incomingCustom[def.key] === 'string' ? sanitizeText(incomingCustom[def.key]) : '';
      if (def.required && !val) {
        throw new AppHttpError(400, 'CUSTOM_FIELD_REQUIRED', `Required challan field "${def.label}" is missing.`);
      }
      if (val) cleanCustomFields[def.key] = val;
    }

    const challanDate = input.challanDate ? new Date(input.challanDate) : new Date();
    if (Number.isNaN(challanDate.getTime())) {
      throw new AppHttpError(400, 'INVALID_CHALLAN_DATE', 'Provided challanDate is invalid.');
    }

    // Read configurable numbering format (template overrides setting)
    let numberingFormat = template?.numberingFormat || 'MQT-DC-{YYYY}{MM}{DD}-{SEQ}';
    if (!template?.numberingFormat) {
      const prefixSetting = await prisma.companySetting.findUnique({ where: { settingKey: 'challan_id_prefix' } });
      if (prefixSetting) {
        try {
          const parsed = JSON.parse(prefixSetting.settingValueJson);
          if (typeof parsed === 'string' && parsed.trim()) {
            numberingFormat = `${parsed.trim()}-{YYYY}{MM}{DD}-{SEQ}`;
          }
        } catch {
          // ignore
        }
      }
    }

    const totalChallans = await prisma.deliveryChallan.count();
    let seq = totalChallans + 1;
    let challanNumber = formatChallanNumberFromTemplate(numberingFormat, seq, challanDate);
    while (await prisma.deliveryChallan.findUnique({ where: { challanNumber }, select: { id: true } })) {
      seq += 1;
      challanNumber = formatChallanNumberFromTemplate(numberingFormat, seq, challanDate);
    }

    const verificationCode = generateChallanVerificationCode();
    const documentType = sanitizeText(input.documentType || template?.challanDocType || input.purpose);
    const initialStatus = input.dispatchImmediately ? 'DISPATCHED' : 'DRAFT';
    const dispatchedAt = input.dispatchImmediately ? challanDate : null;
    const purchaseRef = sanitizeText(input.purchaseReference || linkedPurchase?.transactionNumber || '');

    const [logoBuffer, stampBuffer, signatureBuffer, letterheadBuffer] = await Promise.all([
      this.safeReadBuffer(template?.logoFile?.storageKey),
      this.safeReadBuffer(template?.stampFile?.storageKey),
      this.safeReadBuffer(template?.signatureFile?.storageKey),
      this.safeReadBuffer(template?.letterheadFile?.storageKey),
    ]);

    const pdfCustomFieldsList = fieldConfig.customFields
      .map((def) => ({
        label: def.label,
        value: cleanCustomFields[def.key] || '',
      }))
      .filter((entry) => entry.value.length > 0);

    const pdfBuffer = await buildDeliveryChallanPdfBuffer({
      challanNumber,
      verificationCode,
      challanDateIso: challanDate.toISOString(),
      documentType,
      purpose: input.purpose,
      status: initialStatus,
      purchaseReference: purchaseRef || null,
      shipmentReference: input.shipmentReference ? sanitizeText(input.shipmentReference) : null,
      dispatchingPartyName: sanitizeText(input.dispatchingPartyName),
      fromLocation: sanitizeText(input.fromLocation),
      receivingPartyName: sanitizeText(input.receivingPartyName),
      toLocation: sanitizeText(input.toLocation),
      transportMode: sanitizeText(input.transportMode),
      courierName: input.courierName ? sanitizeText(input.courierName) : null,
      trackingReference: input.trackingReference ? sanitizeText(input.trackingReference) : null,
      handlerName: sanitizeText(input.handlerName),
      handlerPhone: input.handlerPhone ? sanitizeText(input.handlerPhone) : null,
      vehicleNumber: input.vehicleNumber ? sanitizeText(input.vehicleNumber) : null,
      authorisedSignatoryName: template?.authorisedSignatoryName ?? principal.fullName,
      authorisedSignatoryTitle: template?.authorisedSignatoryTitle ?? null,
      signatureMode: template?.signatureMode ?? 'VISUAL_SPECIMEN_IMAGE',
      remarks: input.remarks ? sanitizeText(input.remarks) : null,
      customFields: pdfCustomFieldsList,
      template: {
        companyName: template?.companyName ?? 'MAS Q TRADING',
        tagline: template?.tagline ?? null,
        addressLine: template?.addressLine ?? 'Sector 63, Noida, Uttar Pradesh — 201301',
        taxNumber: template?.taxNumber ?? null,
        contactPhone: template?.contactPhone ?? null,
        contactEmail: template?.contactEmail ?? null,
        footerText: template?.footerText ?? null,
        complianceNotice:
          template?.complianceNotice ??
          'STATUTORY NOTICE: This Delivery Challan does NOT replace a GST Tax Invoice. Static signature image is not a certified DSC.',
        fieldConfig,
        logoBuffer,
        stampBuffer,
        signatureBuffer,
        letterheadBuffer,
        letterheadMimeType: template?.letterheadFile?.mimeType ?? null,
      },
      devices: input.items.map((it, idx) => {
        const dev = deviceById.get(it.deviceId)!;
        const im1 = dev.imeis.find((i) => i.slotIndex === 1)?.imeiNumber ?? dev.imeis[0]?.imeiNumber ?? '—';
        const im2 = dev.imeis.find((i) => i.slotIndex === 2)?.imeiNumber ?? null;
        return {
          index: idx + 1,
          brandName: dev.brand.name,
          modelName: dev.model.name,
          storageSpec: dev.model.storageSpec,
          color: dev.color,
          serialNumber: dev.serialNumber,
          imei1: im1,
          imei2: im2,
          quantity: it.quantity ?? 1,
          declaredValue:
            it.declaredValue !== undefined && it.declaredValue !== null ? Number(it.declaredValue).toFixed(2) : null,
          notes: it.notes ? sanitizeText(it.notes) : null,
        };
      }),
      createdBy: {
        fullName: principal.fullName,
        employeeCode: principal.employeeCode,
      },
    });

    const monthPrefix = `${challanDate.getUTCFullYear()}-${String(challanDate.getUTCMonth() + 1).padStart(2, '0')}`;
    const relativeKey = `delivery_challan_pdf/${monthPrefix}/${crypto.randomUUID()}.pdf`;
    const stored = await this.getStorage().saveObject(relativeKey, pdfBuffer);
    const docRef = `MQT-DOC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const created = await prisma.$transaction(async (tx) => {
      const fileMeta = await tx.fileMetadata.create({
        data: {
          referenceNumber: docRef,
          category: 'DELIVERY_CHALLAN_PDF',
          storageDriver: stored.storageDriver,
          storageKey: stored.storageKey,
          originalName: `${challanNumber}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: stored.sizeBytes,
          sha256Checksum: stored.sha256Checksum,
          uploadedByUserId: principal.id,
        },
      });

      const challan = await tx.deliveryChallan.create({
        data: {
          challanNumber,
          verificationCode,
          purpose: input.purpose,
          documentType,
          status: initialStatus,
          challanDate,
          purchaseId: linkedPurchase?.id ?? null,
          purchaseReference: purchaseRef || null,
          shipmentReference: input.shipmentReference ? sanitizeText(input.shipmentReference) : null,
          partyId: input.partyId ?? linkedPurchase?.partyId ?? null,
          dispatchingPartyName: sanitizeText(input.dispatchingPartyName),
          fromLocation: sanitizeText(input.fromLocation),
          receivingPartyName: sanitizeText(input.receivingPartyName),
          toLocation: sanitizeText(input.toLocation),
          destinationConfirmed: true,
          transportMode: sanitizeText(input.transportMode),
          courierName: input.courierName ? sanitizeText(input.courierName) : null,
          trackingReference: input.trackingReference ? sanitizeText(input.trackingReference) : null,
          handlerName: sanitizeText(input.handlerName),
          handlerPhone: input.handlerPhone ? sanitizeText(input.handlerPhone) : null,
          vehicleNumber: input.vehicleNumber ? sanitizeText(input.vehicleNumber) : null,
          authorisedSignatoryName: template?.authorisedSignatoryName ?? principal.fullName,
          signatureMode: template?.signatureMode ?? 'VISUAL_SPECIMEN_IMAGE',
          customFieldsJson: Object.keys(cleanCustomFields).length > 0 ? JSON.stringify(cleanCustomFields) : null,
          remarks: input.remarks ? sanitizeText(input.remarks) : null,
          fileId: fileMeta.id,
          pdfSha256Checksum: stored.sha256Checksum,
          templateId: template?.id ?? null,
          createdByUserId: principal.id,
          dispatchedAt,
        },
      });

      for (const it of input.items) {
        await tx.challanItem.create({
          data: {
            challanId: challan.id,
            deviceId: it.deviceId,
            quantity: it.quantity ?? 1,
            declaredValue:
              it.declaredValue !== undefined && it.declaredValue !== null ? Number(it.declaredValue).toFixed(2) : null,
            notes: it.notes ? sanitizeText(it.notes) : null,
          },
        });
      }

      return tx.deliveryChallan.findUniqueOrThrow({
        where: { id: challan.id },
        include: {
          template: { select: { name: true } },
          createdBy: { select: { id: true, fullName: true, employeeCode: true } },
          receivedBy: { select: { id: true, fullName: true, employeeCode: true } },
          items: {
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
        },
      });
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'CHALLAN_GENERATED',
      entityType: 'DeliveryChallan',
      entityId: created.id,
      after: {
        challanNumber: created.challanNumber,
        verificationCode: created.verificationCode,
        purchaseId: created.purchaseId,
        documentType: created.documentType,
        transportMode: created.transportMode,
        itemCount: created.items.length,
        pdfSha256Checksum: created.pdfSha256Checksum,
      },
      ipAddress,
    });

    return this.serializeChallan(created);
  }

  async listChallans(query: Record<string, unknown>, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') ||
      principal.permissions.includes('purchases:read_all') ||
      principal.permissions.includes('challans:manage');
    const canReadOwn =
      principal.permissions.includes('purchases:read_own') || principal.permissions.includes('challans:read');

    if (!canReadAll && !canReadOwn) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Missing permission to view delivery challans.');
    }

    const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
      query,
      ['createdAt', 'challanDate', 'challanNumber', 'status', 'documentType'],
      'createdAt',
    );
    const statusFilter = typeof query.status === 'string' && query.status ? query.status : undefined;
    const docTypeFilter = typeof query.documentType === 'string' && query.documentType ? query.documentType : undefined;
    const purchaseIdFilter = typeof query.purchaseId === 'string' && query.purchaseId ? query.purchaseId : undefined;
    const dateRange = parseDateRange(query);

    const where = {
      deletedAt: null,
      ...(canReadAll ? {} : { createdByUserId: principal.id }),
      ...(statusFilter ? { status: statusFilter as 'DRAFT' | 'DISPATCHED' | 'RECEIVED' | 'CANCELLED' } : {}),
      ...(docTypeFilter ? { documentType: docTypeFilter } : {}),
      ...(purchaseIdFilter ? { purchaseId: purchaseIdFilter } : {}),
      ...(dateRange ? { challanDate: dateRange } : {}),
      ...(search
        ? {
            OR: [
              { challanNumber: { contains: search } },
              { verificationCode: { contains: search } },
              { purchaseReference: { contains: search } },
              { shipmentReference: { contains: search } },
              { dispatchingPartyName: { contains: search } },
              { receivingPartyName: { contains: search } },
              { courierName: { contains: search } },
              { trackingReference: { contains: search } },
              { items: { some: { device: { imeis: { some: { imeiNumber: { contains: search } } } } } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.deliveryChallan.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          template: { select: { name: true } },
          createdBy: { select: { id: true, fullName: true, employeeCode: true } },
          receivedBy: { select: { id: true, fullName: true, employeeCode: true } },
          items: {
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
        },
      }),
      prisma.deliveryChallan.count({ where }),
    ]);

    return {
      items: items.map((c) => this.serializeChallan(c)),
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async getChallanById(id: string, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const challan = await prisma.deliveryChallan.findUnique({
      where: { id },
      include: {
        template: { select: { name: true } },
        createdBy: { select: { id: true, fullName: true, employeeCode: true } },
        receivedBy: { select: { id: true, fullName: true, employeeCode: true } },
        items: {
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
      },
    });
    if (!challan || challan.deletedAt) {
      throw new AppHttpError(404, 'CHALLAN_NOT_FOUND', 'Delivery challan not found.');
    }

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') ||
      principal.permissions.includes('purchases:read_all') ||
      principal.permissions.includes('challans:manage');
    if (!canReadAll && challan.createdByUserId !== principal.id) {
      throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to view this delivery challan.');
    }

    return this.serializeChallan(challan);
  }

  async updateStatus(
    id: string,
    input: {
      action: 'DISPATCH' | 'MARK_RECEIVED' | 'CANCEL';
      reason?: string;
      courierName?: string;
      trackingReference?: string;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.deliveryChallan.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new AppHttpError(404, 'CHALLAN_NOT_FOUND', 'Delivery challan not found.');
    }

    const canManage =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('challans:manage');
    const isCreatorDispatchingDraft =
      input.action === 'DISPATCH' &&
      existing.createdByUserId === principal.id &&
      principal.permissions.includes('purchases:create');

    if (!canManage && !isCreatorDispatchingDraft) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Missing challans:manage permission to update challan status.');
    }

    let nextStatus: 'DISPATCHED' | 'RECEIVED' | 'CANCELLED' = 'DISPATCHED';
    if (input.action === 'DISPATCH') {
      if (existing.status !== 'DRAFT') {
        throw new AppHttpError(409, 'INVALID_CHALLAN_TRANSITION', `Only DRAFT challans can be dispatched (currently ${existing.status}).`);
      }
      nextStatus = 'DISPATCHED';
    } else if (input.action === 'MARK_RECEIVED') {
      if (existing.status !== 'DISPATCHED') {
        throw new AppHttpError(
          409,
          'INVALID_CHALLAN_TRANSITION',
          `Only DISPATCHED challans can be marked received (currently ${existing.status}).`,
        );
      }
      nextStatus = 'RECEIVED';
    } else if (input.action === 'CANCEL') {
      if (existing.status === 'RECEIVED' || existing.status === 'CANCELLED') {
        throw new AppHttpError(409, 'INVALID_CHALLAN_TRANSITION', `Cannot cancel a ${existing.status} challan.`);
      }
      if (!input.reason || input.reason.trim().length < 4) {
        throw new AppHttpError(400, 'CANCELLATION_REASON_REQUIRED', 'A cancellation reason (at least 4 characters) is required.');
      }
      nextStatus = 'CANCELLED';
    }

    const updated = await prisma.deliveryChallan.update({
      where: { id },
      data: {
        status: nextStatus,
        ...(nextStatus === 'DISPATCHED'
          ? {
              dispatchedAt: new Date(),
              ...(input.courierName ? { courierName: sanitizeText(input.courierName) } : {}),
              ...(input.trackingReference ? { trackingReference: sanitizeText(input.trackingReference) } : {}),
            }
          : {}),
        ...(nextStatus === 'RECEIVED'
          ? {
              receivedAt: new Date(),
              receivedByUserId: principal.id,
            }
          : {}),
        ...(input.reason ? { remarks: `${existing.remarks ? `${existing.remarks} | ` : ''}${sanitizeText(input.reason)}` } : {}),
      },
      include: {
        template: { select: { name: true } },
        createdBy: { select: { id: true, fullName: true, employeeCode: true } },
        receivedBy: { select: { id: true, fullName: true, employeeCode: true } },
        items: {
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
      },
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: `CHALLAN_${nextStatus}`,
      entityType: 'DeliveryChallan',
      entityId: updated.id,
      before: { status: existing.status },
      after: { status: updated.status },
      reason: input.reason,
      ipAddress,
    });

    return this.serializeChallan(updated);
  }

  async recordReprint(id: string, principal: AuthenticatedPrincipal, ipAddress?: string) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.deliveryChallan.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new AppHttpError(404, 'CHALLAN_NOT_FOUND', 'Delivery challan not found.');
    }

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') ||
      principal.permissions.includes('purchases:read_all') ||
      principal.permissions.includes('challans:manage');
    if (!canReadAll && existing.createdByUserId !== principal.id) {
      throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to reprint this delivery challan.');
    }

    const updated = await prisma.deliveryChallan.update({
      where: { id },
      data: {
        reprintCount: { increment: 1 },
        lastReprintedAt: new Date(),
        lastReprintedByUserId: principal.id,
      },
      include: {
        template: { select: { name: true } },
        createdBy: { select: { id: true, fullName: true, employeeCode: true } },
        receivedBy: { select: { id: true, fullName: true, employeeCode: true } },
        items: {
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
      },
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'CHALLAN_REPRINTED',
      entityType: 'DeliveryChallan',
      entityId: updated.id,
      after: { challanNumber: updated.challanNumber, reprintCount: updated.reprintCount },
      ipAddress,
    });

    return this.serializeChallan(updated);
  }

  async verifyByReference(ref: string, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const normalized = ref.trim();
    if (!normalized) {
      throw new AppHttpError(400, 'VERIFICATION_REF_REQUIRED', 'Challan number or verification code is required.');
    }

    const challan = await prisma.deliveryChallan.findFirst({
      where: {
        deletedAt: null,
        OR: [{ challanNumber: normalized }, { verificationCode: normalized }],
      },
      include: {
        file: true,
        template: { select: { name: true } },
        createdBy: { select: { id: true, fullName: true, employeeCode: true } },
        receivedBy: { select: { id: true, fullName: true, employeeCode: true } },
        items: {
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
      },
    });

    if (!challan) {
      throw new AppHttpError(404, 'CHALLAN_NOT_FOUND', `No delivery challan matched "${normalized}".`);
    }

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') ||
      principal.permissions.includes('purchases:read_all') ||
      principal.permissions.includes('challans:manage');
    if (!canReadAll && challan.createdByUserId !== principal.id) {
      throw new AppHttpError(403, 'FORBIDDEN', 'You are not authorised to verify this delivery challan.');
    }

    let checksumVerified = false;
    if (challan.file && challan.pdfSha256Checksum) {
      const buf = await this.safeReadBuffer(challan.file.storageKey);
      if (buf) {
        const liveHash = crypto.createHash('sha256').update(buf).digest('hex');
        checksumVerified = liveHash === challan.pdfSha256Checksum;
      }
    }

    const valid = challan.status !== 'CANCELLED' && checksumVerified;
    const message = !checksumVerified
      ? 'Stored challan PDF integrity checksum mismatch detected.'
      : challan.status === 'CANCELLED'
        ? `Challan ${challan.challanNumber} was CANCELLED.`
        : `Authentic Delivery Challan (${challan.challanNumber} · ${challan.status}) verified against SHA-256 vault checksum.`;

    return {
      valid,
      checksumVerified,
      message,
      challan: this.serializeChallan(challan),
    };
  }
}
