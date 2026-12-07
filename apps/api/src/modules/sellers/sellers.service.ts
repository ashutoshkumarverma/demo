import crypto from 'node:crypto';
import type {
  AddressType,
  KycProviderType,
  KycVerificationStatus,
  PaymentMethodType,
  SellerCategory,
  SellerRecordStatus,
} from '@masq/api-contracts';
import { AppHttpError } from '../../common/api-response.ts';
import { buildPaginationMeta, parseDateRange, parseListQuery } from '../../common/pagination.ts';
import { normalizePhoneNumber, sanitizeText } from '../../common/sanitize.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import type { AuthenticatedPrincipal } from '../auth/auth.guard.ts';
import {
  assertNoPlaintextAadhaar,
  getKycProviderStatusSnapshot,
  resolveKycProvider,
} from './kyc-provider.adapter.ts';

function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

async function getRetentionDays(): Promise<number> {
  const prisma = getPrismaClient();
  const setting = await prisma.companySetting.findUnique({ where: { settingKey: 'kyc_retention_days' } });
  if (setting) {
    try {
      const parsed = JSON.parse(setting.settingValueJson) as { days?: number } | number;
      const days = typeof parsed === 'number' ? parsed : parsed?.days;
      if (typeof days === 'number' && days >= 30 && days <= 3650) {
        return days;
      }
    } catch {
      // Fallback to 1825 days (5 years)
    }
  }
  return 1825;
}

export class SellersService {
  async listSellers(
    query: Record<string, unknown>,
    principal: AuthenticatedPrincipal,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadSensitive =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('sellers:sensitive_read');

    const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
      query,
      ['createdAt', 'fullName', 'sellerCode', 'sellerType', 'status'],
    );

    const sellerType = typeof query.sellerType === 'string' && query.sellerType ? query.sellerType : undefined;
    const status = typeof query.status === 'string' && query.status ? query.status : undefined;
    const verificationStatus =
      typeof query.verificationStatus === 'string' && query.verificationStatus ? query.verificationStatus : undefined;
    const dateRange = parseDateRange(query);

    const where = {
      deletedAt: null,
      ...(sellerType ? { sellerType: sellerType as SellerCategory } : {}),
      ...(status ? { status: status as SellerRecordStatus } : {}),
      ...(dateRange ? { createdAt: dateRange } : {}),
      ...(verificationStatus
        ? {
            verifications: {
              some: { status: verificationStatus as KycVerificationStatus },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { sellerCode: { contains: search } },
              { fullName: { contains: search } },
              { businessName: { contains: search } },
              { primaryPhone: { contains: search } },
              { email: { contains: search } },
            ],
          }
        : {}),
    };

    const [sellers, total] = await Promise.all([
      prisma.seller.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          addresses: {
            where: { deletedAt: null },
            orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            take: 1,
          },
          verifications: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          _count: {
            select: { purchases: true, verifications: true },
          },
        },
      }),
      prisma.seller.count({ where }),
    ]);

    const items = sellers.map((seller) => {
      const primaryAddr = seller.addresses[0] ?? null;
      const latestVerif = seller.verifications[0] ?? null;
      return {
        id: seller.id,
        sellerCode: seller.sellerCode,
        sellerType: seller.sellerType,
        fullName: seller.fullName,
        businessName: seller.businessName,
        primaryPhone: canReadSensitive ? seller.primaryPhone : maskPhone(seller.primaryPhone),
        email: canReadSensitive ? seller.email : maskEmail(seller.email),
        status: seller.status,
        city: primaryAddr?.city ?? null,
        state: primaryAddr?.state ?? null,
        postalCode: primaryAddr?.postalCode ?? null,
        latestVerificationStatus: (latestVerif?.status ?? 'NOT_STARTED') as KycVerificationStatus,
        latestVerificationProvider: latestVerif?.verificationProvider ?? null,
        latestMaskedIdentifier: latestVerif?.maskedIdentifier ?? null,
        isSandboxVerification: latestVerif?.isSandboxVerification ?? false,
        purchaseCount: seller._count.purchases,
        verificationCount: seller._count.verifications,
        createdAt: seller.createdAt.toISOString(),
        updatedAt: seller.updatedAt.toISOString(),
      };
    });

    return {
      items,
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async checkDuplicateSeller(input: {
    primaryPhone?: string;
    fullName?: string;
    postalCode?: string;
  }) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const matches: Array<{
      matchType: 'PHONE_EXACT' | 'NAME_AND_PIN_MATCH';
      id: string;
      sellerCode: string;
      fullName: string;
      sellerType: string;
      status: string;
      city: string | null;
      postalCode: string | null;
      latestVerificationStatus: string;
    }> = [];

    if (input.primaryPhone) {
      const normalized = normalizePhoneNumber(input.primaryPhone);
      const phoneMatch = await prisma.seller.findFirst({
        where: { primaryPhone: normalized, deletedAt: null },
        include: {
          addresses: { where: { deletedAt: null, isPrimary: true }, take: 1 },
          verifications: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });
      if (phoneMatch) {
        matches.push({
          matchType: 'PHONE_EXACT',
          id: phoneMatch.id,
          sellerCode: phoneMatch.sellerCode,
          fullName: phoneMatch.fullName,
          sellerType: phoneMatch.sellerType,
          status: phoneMatch.status,
          city: phoneMatch.addresses[0]?.city ?? null,
          postalCode: phoneMatch.addresses[0]?.postalCode ?? null,
          latestVerificationStatus: phoneMatch.verifications[0]?.status ?? 'NOT_STARTED',
        });
      }
    }

    if (input.fullName && input.postalCode) {
      const nameClean = sanitizeText(input.fullName);
      const pinClean = sanitizeText(input.postalCode);
      const candidates = await prisma.seller.findMany({
        where: {
          deletedAt: null,
          fullName: { contains: nameClean },
          addresses: { some: { deletedAt: null, postalCode: pinClean } },
        },
        include: {
          addresses: { where: { deletedAt: null, isPrimary: true }, take: 1 },
          verifications: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
        take: 5,
      });

      for (const c of candidates) {
        if (!matches.some((m) => m.id === c.id) && c.fullName.toLowerCase() === nameClean.toLowerCase()) {
          matches.push({
            matchType: 'NAME_AND_PIN_MATCH',
            id: c.id,
            sellerCode: c.sellerCode,
            fullName: c.fullName,
            sellerType: c.sellerType,
            status: c.status,
            city: c.addresses[0]?.city ?? null,
            postalCode: c.addresses[0]?.postalCode ?? null,
            latestVerificationStatus: c.verifications[0]?.status ?? 'NOT_STARTED',
          });
        }
      }
    }

    return {
      hasDuplicate: matches.length > 0,
      matches,
    };
  }

  async registerSeller(
    input: {
      sellerType: SellerCategory;
      classificationNotes?: string;
      fullName: string;
      businessName?: string;
      primaryPhone: string;
      secondaryPhone?: string;
      email?: string;
      payoutMethod?: PaymentMethodType;
      payoutAccountMasked?: string;
      address: {
        addressType?: AddressType;
        line1: string;
        line2?: string;
        city: string;
        state: string;
        postalCode: string;
        country?: string;
      };
      confirmNamePinDuplicate?: boolean;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const normalizedPhone = normalizePhoneNumber(input.primaryPhone);
    const cleanFullName = sanitizeText(input.fullName);
    const cleanPin = sanitizeText(input.address.postalCode);

    assertNoPlaintextAadhaar(cleanFullName, 'fullName');
    if (input.classificationNotes) assertNoPlaintextAadhaar(input.classificationNotes, 'classificationNotes');
    if (input.payoutAccountMasked) assertNoPlaintextAadhaar(input.payoutAccountMasked, 'payoutAccountMasked');

    const duplicateReport = await this.checkDuplicateSeller({
      primaryPhone: normalizedPhone,
      fullName: cleanFullName,
      postalCode: cleanPin,
    });

    const phoneDup = duplicateReport.matches.find((m) => m.matchType === 'PHONE_EXACT');
    if (phoneDup) {
      throw new AppHttpError(
        409,
        'DUPLICATE_SELLER_PHONE',
        `Seller ${phoneDup.fullName} (${phoneDup.sellerCode}) is already registered with this mobile number.`,
        [{ field: 'primaryPhone', issue: `Existing seller ID: ${phoneDup.id}` }],
      );
    }

    const namePinDup = duplicateReport.matches.find((m) => m.matchType === 'NAME_AND_PIN_MATCH');
    if (namePinDup && !input.confirmNamePinDuplicate) {
      throw new AppHttpError(
        409,
        'POTENTIAL_DUPLICATE_SELLER',
        `A seller named ${namePinDup.fullName} (${namePinDup.sellerCode}) already exists at PIN ${cleanPin}. Select existing seller or explicitly confirm new registration.`,
        [{ field: 'fullName', issue: `Existing seller ID: ${namePinDup.id}` }],
      );
    }

    const retentionDays = await getRetentionDays();
    const retentionUntil = new Date(Date.now() + retentionDays * 86_400_000);
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();

    const created = await prisma.$transaction(async (tx) => {
      const seller = await tx.seller.create({
        data: {
          sellerCode: `MQT-SLR-${suffix}`,
          sellerType: input.sellerType,
          classificationNotes: input.classificationNotes ? sanitizeText(input.classificationNotes) : null,
          fullName: cleanFullName,
          businessName: input.businessName ? sanitizeText(input.businessName) : null,
          primaryPhone: normalizedPhone,
          secondaryPhone: input.secondaryPhone ? normalizePhoneNumber(input.secondaryPhone) : null,
          email: input.email ? sanitizeText(input.email).toLowerCase() : null,
          payoutMethod: input.payoutMethod ?? null,
          payoutAccountMasked: input.payoutAccountMasked ? sanitizeText(input.payoutAccountMasked) : null,
          status: 'ACTIVE',
          retentionUntil,
          createdByUserId: principal.id,
          updatedByUserId: principal.id,
        },
      });

      const address = await tx.sellerAddress.create({
        data: {
          sellerId: seller.id,
          addressType: input.address.addressType ?? (input.sellerType === 'BUSINESS' || input.sellerType === 'DEALER' ? 'BUSINESS' : 'RESIDENTIAL'),
          line1: sanitizeText(input.address.line1),
          line2: input.address.line2 ? sanitizeText(input.address.line2) : null,
          city: sanitizeText(input.address.city),
          state: sanitizeText(input.address.state),
          postalCode: cleanPin,
          country: sanitizeText(input.address.country || 'India'),
          isPrimary: true,
        },
      });

      return { seller, address };
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'SELLER_CREATED',
      entityType: 'Seller',
      entityId: created.seller.id,
      after: {
        sellerCode: created.seller.sellerCode,
        sellerType: created.seller.sellerType,
        fullName: created.seller.fullName,
        city: created.address.city,
        postalCode: created.address.postalCode,
      },
      ipAddress,
    });

    return {
      id: created.seller.id,
      sellerCode: created.seller.sellerCode,
      sellerType: created.seller.sellerType,
      fullName: created.seller.fullName,
      businessName: created.seller.businessName,
      primaryPhone: created.seller.primaryPhone,
      email: created.seller.email,
      status: created.seller.status,
      latestVerificationStatus: 'NOT_STARTED' as KycVerificationStatus,
      address: created.address,
      retentionUntil: created.seller.retentionUntil?.toISOString() ?? null,
      createdAt: created.seller.createdAt.toISOString(),
    };
  }

  async getSellerById(sellerId: string, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadSensitive =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('sellers:sensitive_read');

    const seller = await prisma.seller.findUnique({
      where: { id: sellerId },
      include: {
        addresses: { where: { deletedAt: null }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        verifications: {
          orderBy: { createdAt: 'desc' },
          include: {
            verifiedBy: { select: { id: true, fullName: true, employeeCode: true } },
            consents: { orderBy: { consentedAt: 'desc' } },
          },
        },
        verificationConsents: { orderBy: { consentedAt: 'desc' } },
        _count: { select: { purchases: true } },
      },
    });

    if (!seller || seller.deletedAt) {
      throw new AppHttpError(404, 'SELLER_NOT_FOUND', 'Seller record not found.');
    }

    return {
      id: seller.id,
      sellerCode: seller.sellerCode,
      sellerType: seller.sellerType,
      classificationNotes: canReadSensitive ? seller.classificationNotes : null,
      fullName: seller.fullName,
      businessName: seller.businessName,
      primaryPhone: canReadSensitive ? seller.primaryPhone : maskPhone(seller.primaryPhone),
      secondaryPhone: canReadSensitive ? seller.secondaryPhone : seller.secondaryPhone ? maskPhone(seller.secondaryPhone) : null,
      email: canReadSensitive ? seller.email : maskEmail(seller.email),
      payoutMethod: seller.payoutMethod,
      payoutAccountMasked: canReadSensitive ? seller.payoutAccountMasked : null,
      status: seller.status,
      blockReason: seller.blockReason,
      retentionUntil: seller.retentionUntil?.toISOString() ?? null,
      sensitiveAccessGranted: canReadSensitive,
      purchaseCount: seller._count.purchases,
      addresses: seller.addresses.map((addr) => ({
        ...addr,
        line1: canReadSensitive ? addr.line1 : 'Restricted (Authorised KYC role required)',
        line2: canReadSensitive ? addr.line2 : null,
      })),
      latestVerificationStatus: (seller.verifications[0]?.status ?? 'NOT_STARTED') as KycVerificationStatus,
      verifications: seller.verifications.map((v) => ({
        id: v.id,
        verificationRef: v.verificationRef,
        documentType: v.documentType,
        verificationProvider: v.verificationProvider,
        providerReferenceId: canReadSensitive ? v.providerReferenceId : null,
        maskedIdentifier: v.maskedIdentifier,
        isSandboxVerification: v.isSandboxVerification,
        providerPayloadSummary: canReadSensitive ? v.providerPayloadSummary : null,
        status: v.status,
        rejectionReason: v.rejectionReason,
        verifiedBy: v.verifiedBy,
        initiatedAt: v.initiatedAt.toISOString(),
        verifiedAt: v.verifiedAt?.toISOString() ?? null,
        expiresAt: v.expiresAt?.toISOString() ?? null,
        retentionUntil: v.retentionUntil?.toISOString() ?? null,
      })),
      consents: seller.verificationConsents.map((c) => ({
        id: c.id,
        consentRef: c.consentRef,
        purpose: c.purpose,
        consentAccepted: c.consentAccepted,
        capturedIp: canReadSensitive ? c.capturedIp : null,
        consentedAt: c.consentedAt.toISOString(),
      })),
      createdAt: seller.createdAt.toISOString(),
      updatedAt: seller.updatedAt.toISOString(),
    };
  }

  async updateSeller(
    sellerId: string,
    input: {
      sellerType?: SellerCategory;
      classificationNotes?: string;
      fullName?: string;
      businessName?: string;
      primaryPhone?: string;
      secondaryPhone?: string;
      email?: string;
      status?: SellerRecordStatus;
      blockReason?: string;
      address?: {
        line1?: string;
        line2?: string;
        city?: string;
        state?: string;
        postalCode?: string;
        country?: string;
      };
      editReason: string;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.seller.findUnique({
      where: { id: sellerId },
      include: { addresses: { where: { deletedAt: null, isPrimary: true }, take: 1 } },
    });
    if (!existing || existing.deletedAt) {
      throw new AppHttpError(404, 'SELLER_NOT_FOUND', 'Seller record not found.');
    }

    if (input.status === 'BLOCKED') {
      const canBlock = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('sellers:block');
      if (!canBlock) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Blocking a seller requires sellers:block permission.');
      }
    }

    if (input.fullName) assertNoPlaintextAadhaar(input.fullName, 'fullName');
    if (input.classificationNotes) assertNoPlaintextAadhaar(input.classificationNotes, 'classificationNotes');

    const updated = await prisma.$transaction(async (tx) => {
      const nextPhone = input.primaryPhone ? normalizePhoneNumber(input.primaryPhone) : undefined;
      if (nextPhone && nextPhone !== existing.primaryPhone) {
        const collision = await tx.seller.findFirst({
          where: { primaryPhone: nextPhone, deletedAt: null, id: { not: sellerId } },
        });
        if (collision) {
          throw new AppHttpError(409, 'DUPLICATE_SELLER_PHONE', 'Another seller already uses this phone number.');
        }
      }

      const seller = await tx.seller.update({
        where: { id: sellerId },
        data: {
          ...(input.sellerType ? { sellerType: input.sellerType } : {}),
          ...(input.classificationNotes !== undefined ? { classificationNotes: sanitizeText(input.classificationNotes) } : {}),
          ...(input.fullName ? { fullName: sanitizeText(input.fullName) } : {}),
          ...(input.businessName !== undefined ? { businessName: input.businessName ? sanitizeText(input.businessName) : null } : {}),
          ...(nextPhone ? { primaryPhone: nextPhone } : {}),
          ...(input.secondaryPhone !== undefined
            ? { secondaryPhone: input.secondaryPhone ? normalizePhoneNumber(input.secondaryPhone) : null }
            : {}),
          ...(input.email !== undefined ? { email: input.email ? sanitizeText(input.email).toLowerCase() : null } : {}),
          ...(input.status ? { status: input.status } : {}),
          ...(input.blockReason !== undefined ? { blockReason: input.blockReason ? sanitizeText(input.blockReason) : null } : {}),
          updatedByUserId: principal.id,
        },
      });

      const primaryAddr = existing.addresses[0];
      if (input.address && primaryAddr) {
        await tx.sellerAddress.update({
          where: { id: primaryAddr.id },
          data: {
            ...(input.address.line1 ? { line1: sanitizeText(input.address.line1) } : {}),
            ...(input.address.line2 !== undefined ? { line2: input.address.line2 ? sanitizeText(input.address.line2) : null } : {}),
            ...(input.address.city ? { city: sanitizeText(input.address.city) } : {}),
            ...(input.address.state ? { state: sanitizeText(input.address.state) } : {}),
            ...(input.address.postalCode ? { postalCode: sanitizeText(input.address.postalCode) } : {}),
            ...(input.address.country ? { country: sanitizeText(input.address.country) } : {}),
          },
        });
      }

      return seller;
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'SELLER_UPDATED',
      entityType: 'Seller',
      entityId: sellerId,
      before: {
        fullName: existing.fullName,
        sellerType: existing.sellerType,
        status: existing.status,
        primaryPhone: maskPhone(existing.primaryPhone),
      },
      after: {
        fullName: updated.fullName,
        sellerType: updated.sellerType,
        status: updated.status,
        primaryPhone: maskPhone(updated.primaryPhone),
      },
      reason: sanitizeText(input.editReason),
      ipAddress,
    });

    return this.getSellerById(sellerId, principal);
  }

  async getSellerPurchaseHistory(sellerId: string, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
    if (!seller || seller.deletedAt) {
      throw new AppHttpError(404, 'SELLER_NOT_FOUND', 'Seller record not found.');
    }

    const canReadAll = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    const purchases = await prisma.purchase.findMany({
      where: {
        sellerId,
        ...(canReadAll ? {} : { createdByUserId: principal.id }),
      },
      orderBy: { purchasedAt: 'desc' },
      include: {
        createdBy: { select: { id: true, fullName: true, employeeCode: true } },
        _count: { select: { items: true } },
      },
    });

    return purchases.map((p) => ({
      id: p.id,
      transactionNumber: p.transactionNumber,
      status: p.status,
      paymentMethod: p.paymentMethod,
      totalAmount: p.totalAmount.toFixed(2),
      itemCount: p._count.items,
      purchasedAt: p.purchasedAt.toISOString(),
      createdBy: p.createdBy,
    }));
  }

  async recordConsent(
    sellerId: string,
    input: {
      purpose: string;
      consentText: string;
      consentAccepted: boolean;
      capturedDevice?: string;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
    if (!seller || seller.deletedAt) {
      throw new AppHttpError(404, 'SELLER_NOT_FOUND', 'Seller record not found.');
    }

    if (!input.consentAccepted) {
      throw new AppHttpError(400, 'CONSENT_REQUIRED', 'Seller must explicitly accept verification consent before proceeding.');
    }

    const consentRef = `CNS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const consent = await prisma.verificationConsent.create({
      data: {
        consentRef,
        sellerId,
        purpose: sanitizeText(input.purpose),
        consentText: sanitizeText(input.consentText),
        consentAccepted: true,
        capturedIp: ipAddress?.slice(0, 64) ?? null,
        capturedDevice: input.capturedDevice ? sanitizeText(input.capturedDevice).slice(0, 120) : null,
      },
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'KYC_CONSENT_RECORDED',
      entityType: 'VerificationConsent',
      entityId: consent.id,
      after: { sellerId, consentRef: consent.consentRef, purpose: consent.purpose },
      ipAddress,
    });

    return consent;
  }

  async initiateVerification(
    sellerId: string,
    input: {
      consentId: string;
      provider?: KycProviderType;
      documentType: string;
      maskedLastFour: string;
      requestedOutcome?: 'PENDING' | 'MANUAL_REVIEW_REQUIRED';
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    assertNoPlaintextAadhaar(input.documentType, 'documentType');
    assertNoPlaintextAadhaar(input.maskedLastFour, 'maskedLastFour');

    const seller = await prisma.seller.findUnique({ where: { id: sellerId } });
    if (!seller || seller.deletedAt) {
      throw new AppHttpError(404, 'SELLER_NOT_FOUND', 'Seller record not found.');
    }
    if (seller.status === 'BLOCKED') {
      throw new AppHttpError(403, 'SELLER_BLOCKED', 'Cannot initiate KYC for a blocked seller.');
    }

    const consent = await prisma.verificationConsent.findUnique({ where: { id: input.consentId } });
    if (!consent || consent.sellerId !== sellerId || !consent.consentAccepted) {
      throw new AppHttpError(400, 'VALID_CONSENT_REQUIRED', 'A valid seller verification consent record is required.');
    }

    const adapter = resolveKycProvider(input.provider);
    const providerResult = await adapter.initiateVerification({
      sellerId,
      sellerName: seller.fullName,
      documentType: sanitizeText(input.documentType),
      maskedLastFour: sanitizeText(input.maskedLastFour),
      consentRef: consent.consentRef,
      requestedOutcome: input.requestedOutcome,
    });

    const retentionDays = await getRetentionDays();
    const retentionUntil = new Date(Date.now() + retentionDays * 86_400_000);
    const expiresAt = new Date(Date.now() + 365 * 86_400_000);
    const verificationRef = `KYC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const verification = await prisma.$transaction(async (tx) => {
      const created = await tx.sellerVerification.create({
        data: {
          verificationRef,
          sellerId,
          documentType: sanitizeText(input.documentType),
          verificationProvider: providerResult.provider,
          providerReferenceId: providerResult.providerReferenceId,
          maskedIdentifier: providerResult.maskedIdentifier,
          isSandboxVerification: providerResult.isSandboxVerification,
          providerPayloadSummary: JSON.stringify(providerResult.summary),
          status: providerResult.status,
          expiresAt,
          retentionUntil,
        },
      });

      await tx.verificationConsent.update({
        where: { id: consent.id },
        data: { verificationId: created.id },
      });

      return created;
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'KYC_VERIFICATION_INITIATED',
      entityType: 'SellerVerification',
      entityId: verification.id,
      after: {
        sellerId,
        verificationRef: verification.verificationRef,
        provider: verification.verificationProvider,
        isSandboxVerification: verification.isSandboxVerification,
        status: verification.status,
      },
      ipAddress,
    });

    return {
      ...verification,
      redirectUrl: providerResult.redirectUrl ?? null,
      sandboxWarning: providerResult.isSandboxVerification ? adapter.warningBanner ?? null : null,
      providerStatus: getKycProviderStatusSnapshot(),
    };
  }

  async completeOrReviewVerification(
    sellerId: string,
    verificationId: string,
    input: {
      mode: 'provider_callback' | 'admin_review';
      outcome: 'VERIFIED' | 'FAILED' | 'EXPIRED' | 'MANUAL_REVIEW_REQUIRED';
      reviewerNotes?: string;
      rejectionReason?: string;
    },
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existing = await prisma.sellerVerification.findUnique({ where: { id: verificationId } });
    if (!existing || existing.sellerId !== sellerId) {
      throw new AppHttpError(404, 'VERIFICATION_NOT_FOUND', 'KYC verification record not found for this seller.');
    }

    const canVerifyAdmin = principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('kyc:verify');

    if (input.mode === 'admin_review' && !canVerifyAdmin) {
      throw new AppHttpError(403, 'FORBIDDEN', 'Manual KYC approval or rejection requires kyc:verify permission.');
    }

    if (
      input.mode === 'provider_callback' &&
      existing.verificationProvider === 'OFFICIALLY_ACCEPTED_ALT_ID' &&
      !canVerifyAdmin
    ) {
      throw new AppHttpError(
        403,
        'FORBIDDEN',
        'Officially Accepted Alternative ID records must be reviewed by an Admin with kyc:verify permission.',
      );
    }

    const adapter = resolveKycProvider(existing.verificationProvider as KycProviderType);
    const completion = await adapter.completeVerification({
      providerReferenceId: existing.providerReferenceId || existing.verificationRef,
      outcome: input.outcome,
      reviewerNotes: input.reviewerNotes,
      rejectionReason: input.rejectionReason,
    });

    const updated = await prisma.sellerVerification.update({
      where: { id: verificationId },
      data: {
        status: completion.status,
        rejectionReason: completion.rejectionReason ? sanitizeText(completion.rejectionReason) : null,
        verifiedByUserId: input.mode === 'admin_review' ? principal.id : existing.verifiedByUserId,
        verifiedAt: completion.status === 'VERIFIED' ? new Date() : existing.verifiedAt,
        providerPayloadSummary: JSON.stringify(completion.summary),
      },
    });

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: input.mode === 'admin_review' ? 'KYC_ADMIN_REVIEWED' : 'KYC_PROVIDER_COMPLETED',
      entityType: 'SellerVerification',
      entityId: verificationId,
      before: { status: existing.status },
      after: {
        status: updated.status,
        isSandboxVerification: updated.isSandboxVerification,
        rejectionReason: updated.rejectionReason,
      },
      reason: input.reviewerNotes || input.rejectionReason || null,
      ipAddress,
    });

    return updated;
  }

  async enforceRetentionPolicy(principal: AuthenticatedPrincipal, ipAddress?: string) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const now = new Date();
    const expiredVerifications = await prisma.sellerVerification.findMany({
      where: {
        retentionUntil: { lte: now },
        providerPayloadSummary: { not: '{"purgedByRetentionPolicy":true}' },
      },
      select: { id: true, verificationRef: true, sellerId: true },
    });

    for (const item of expiredVerifications) {
      await prisma.sellerVerification.update({
        where: { id: item.id },
        data: {
          providerPayloadSummary: '{"purgedByRetentionPolicy":true}',
          providerReferenceId: null,
          status: 'EXPIRED',
        },
      });
    }

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'KYC_RETENTION_ENFORCED',
      entityType: 'SellerVerification',
      entityId: 'RETENTION_BATCH',
      after: { purgedCount: expiredVerifications.length, enforcedAt: now.toISOString() },
      ipAddress,
    });

    return {
      purgedCount: expiredVerifications.length,
      enforcedAt: now.toISOString(),
    };
  }

  async listVerificationsQueue(query: Record<string, unknown>, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadSensitive =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('sellers:sensitive_read');
    const { page, limit, skip, sortBy, sortOrder, search } = parseListQuery(
      query,
      ['initiatedAt', 'verifiedAt', 'status', 'verificationRef'],
      'initiatedAt',
    );
    const status = typeof query.status === 'string' && query.status ? query.status : undefined;
    const provider = typeof query.provider === 'string' && query.provider ? query.provider : undefined;
    const dateRange = parseDateRange(query);

    const where = {
      seller: { deletedAt: null },
      ...(status ? { status: status as KycVerificationStatus } : {}),
      ...(provider ? { verificationProvider: provider as KycProviderType } : {}),
      ...(dateRange ? { initiatedAt: dateRange } : {}),
      ...(search
        ? {
            OR: [
              { verificationRef: { contains: search } },
              { documentType: { contains: search } },
              { maskedIdentifier: { contains: search } },
              { seller: { fullName: { contains: search } } },
              { seller: { sellerCode: { contains: search } } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      prisma.sellerVerification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          seller: { select: { id: true, sellerCode: true, fullName: true, sellerType: true } },
          verifiedBy: { select: { id: true, fullName: true, employeeCode: true } },
        },
      }),
      prisma.sellerVerification.count({ where }),
    ]);

    return {
      items: items.map((v) => ({
        id: v.id,
        verificationRef: v.verificationRef,
        sellerId: v.sellerId,
        sellerCode: v.seller.sellerCode,
        sellerName: v.seller.fullName,
        sellerType: v.seller.sellerType,
        documentType: v.documentType,
        verificationProvider: v.verificationProvider,
        maskedIdentifier: canReadSensitive ? v.maskedIdentifier : `****${v.maskedIdentifier.slice(-4)}`,
        isSandboxVerification: v.isSandboxVerification,
        status: v.status,
        rejectionReason: v.rejectionReason,
        verifiedBy: v.verifiedBy,
        initiatedAt: v.initiatedAt.toISOString(),
        verifiedAt: v.verifiedAt?.toISOString() ?? null,
        expiresAt: v.expiresAt?.toISOString() ?? null,
        retentionUntil: v.retentionUntil?.toISOString() ?? null,
      })),
      pagination: buildPaginationMeta(page, limit, total),
    };
  }
}
