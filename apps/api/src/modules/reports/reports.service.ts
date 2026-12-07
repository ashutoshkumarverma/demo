import type {
  BrandModelReportRowDto,
  DailyReportEmployeeSummaryItem,
  DailyReportResponseDto,
  DailyReportRowDto,
  EmployeeReportRowDto,
  ImeiReportRowDto,
  PartyReportRowDto,
  PurchaseStatusType,
  ReportDatasetType,
  ReportExportFormat,
  ReportFilterOptionsDto,
} from '@masq/api-contracts';
import { AppHttpError } from '../../common/api-response.ts';
import { buildPaginationMeta, parseListQuery } from '../../common/pagination.ts';
import { ensureForeignKeys, getPrismaClient } from '../../prisma/prisma.service.ts';
import { recordAudit } from '../audit/audit.service.ts';
import type { AuthenticatedPrincipal } from '../auth/auth.guard.ts';
import {
  buildPurchaseReportWhere,
  describeAppliedFilters,
  EXCLUDED_PURCHASE_STATUSES,
  maskEmail,
  maskPhone,
  PENDING_PURCHASE_STATUSES,
  resolveReportFilterQuery,
  toCsv,
  type ResolvedReportFilters,
} from './report-filters.ts';
import { generateReportPdfBuffer } from './report-pdf.generator.ts';
import { buildXlsxWorkbook } from './xlsx.generator.ts';

function isExcludedStatus(status: string): boolean {
  return (EXCLUDED_PURCHASE_STATUSES as readonly string[]).includes(status);
}

function isPendingStatus(status: string): boolean {
  return (PENDING_PURCHASE_STATUSES as readonly string[]).includes(status);
}

export class ReportsService {
  async computeDashboardSummary(principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
    const scopeWhere = canReadAll ? {} : { createdByUserId: principal.id };

    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));

    const [
      totalPurchases,
      todaysPurchases,
      todaysAgg,
      monthlyPurchases,
      monthlyAgg,
      totalDevices,
      completedCount,
      pendingApprovalCount,
      pendingVerificationPurchases,
      pendingKycVerifications,
      totalSellers,
      verifiedKycCount,
      completedAgg,
      totalActiveAgg,
      receiptsGenerated,
      challansGenerated,
      unreadNotifications,
      recentPurchases,
    ] = await Promise.all([
      prisma.purchase.count({ where: scopeWhere }),
      prisma.purchase.count({ where: { ...scopeWhere, purchasedAt: { gte: startOfToday } } }),
      prisma.purchase.aggregate({
        where: {
          ...scopeWhere,
          purchasedAt: { gte: startOfToday },
          status: { notIn: [...EXCLUDED_PURCHASE_STATUSES] },
        },
        _sum: { totalAmount: true },
      }),
      prisma.purchase.count({ where: { ...scopeWhere, purchasedAt: { gte: startOfMonth } } }),
      prisma.purchase.aggregate({
        where: {
          ...scopeWhere,
          purchasedAt: { gte: startOfMonth },
          status: { notIn: [...EXCLUDED_PURCHASE_STATUSES] },
        },
        _sum: { totalAmount: true },
      }),
      prisma.device.count({
        where: {
          deletedAt: null,
          ...(canReadAll ? {} : { purchaseItems: { some: { purchase: { createdByUserId: principal.id } } } }),
        },
      }),
      prisma.purchase.count({ where: { ...scopeWhere, status: 'COMPLETED' } }),
      prisma.purchase.count({ where: { ...scopeWhere, status: 'PENDING_APPROVAL' } }),
      prisma.purchase.count({ where: { ...scopeWhere, status: 'PENDING_VERIFICATION' } }),
      prisma.sellerVerification.count({ where: { status: { in: ['PENDING', 'MANUAL_REVIEW_REQUIRED'] } } }),
      prisma.seller.count({ where: { deletedAt: null } }),
      prisma.sellerVerification.count({ where: { status: 'VERIFIED' } }),
      prisma.purchase.aggregate({
        where: { ...scopeWhere, status: 'COMPLETED' },
        _sum: { totalAmount: true },
      }),
      prisma.purchase.aggregate({
        where: { ...scopeWhere, status: { notIn: [...EXCLUDED_PURCHASE_STATUSES] } },
        _sum: { totalAmount: true },
      }),
      prisma.purchaseReceipt.count({
        where: canReadAll ? {} : { purchase: { createdByUserId: principal.id } },
      }),
      prisma.deliveryChallan.count({
        where: { deletedAt: null, ...(canReadAll ? {} : { createdByUserId: principal.id }) },
      }),
      prisma.notification.count({ where: { recipientUserId: principal.id, isRead: false } }),
      prisma.purchase.findMany({
        where: scopeWhere,
        take: 6,
        orderBy: { purchasedAt: 'desc' },
        include: {
          seller: { select: { fullName: true, sellerCode: true } },
          _count: { select: { items: true } },
        },
      }),
    ]);

    return {
      totalPurchases,
      todaysPurchases,
      todaysPurchaseValue: Number(todaysAgg._sum.totalAmount ?? 0).toFixed(2),
      monthlyPurchases,
      monthlyPurchaseValue: Number(monthlyAgg._sum.totalAmount ?? 0).toFixed(2),
      totalDevices,
      totalPurchaseValue: Number(totalActiveAgg._sum.totalAmount ?? 0).toFixed(2),
      completedSpendTotal: Number(completedAgg._sum.totalAmount ?? 0).toFixed(2),
      registeredSellers: totalSellers,
      pendingVerification: pendingVerificationPurchases + pendingKycVerifications,
      pendingVerificationPurchases,
      pendingKycVerifications,
      pendingApprovalPurchases: pendingApprovalCount,
      completedPurchases: completedCount,
      receiptsGenerated,
      challansGenerated,
      verifiedKycCount,
      unreadNotifications,
      recentPurchases: recentPurchases.map((p) => ({
        id: p.id,
        transactionNumber: p.transactionNumber,
        sellerName: p.seller.fullName,
        sellerCode: p.seller.sellerCode,
        deviceCount: p._count.items,
        totalAmount: p.totalAmount.toFixed(2),
        status: p.status,
        purchasedAt: p.purchasedAt.toISOString(),
      })),
    };
  }

  async getFilterOptions(principal: AuthenticatedPrincipal): Promise<ReportFilterOptionsDto> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const canReadAll =
      principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');

    const [sellers, parties, brands, employees] = await Promise.all([
      prisma.seller.findMany({
        where: { deletedAt: null },
        orderBy: { fullName: 'asc' },
        take: 250,
        select: { id: true, sellerCode: true, fullName: true },
      }),
      prisma.party.findMany({
        where: { deletedAt: null },
        orderBy: { legalName: 'asc' },
        take: 250,
        select: { id: true, partyCode: true, legalName: true },
      }),
      prisma.brand.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          models: {
            where: { isActive: true },
            orderBy: { name: 'asc' },
            select: { id: true, name: true, storageSpec: true },
          },
        },
      }),
      prisma.user.findMany({
        where: {
          deletedAt: null,
          ...(canReadAll ? {} : { id: principal.id }),
        },
        orderBy: { fullName: 'asc' },
        take: 200,
        select: { id: true, employeeCode: true, fullName: true, branchName: true },
      }),
    ]);

    return {
      sellers,
      parties,
      brands,
      employees,
      statuses: ['DRAFT', 'PENDING_VERIFICATION', 'PENDING_APPROVAL', 'COMPLETED', 'REJECTED', 'CANCELLED', 'VOIDED'],
    };
  }

  async getAnalytics(query: Record<string, unknown>, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const filters = resolveReportFilterQuery(query, principal);
    const purchaseWhere = buildPurchaseReportWhere(filters);

    const [summary, statusGroups, paymentGroups, filteredPurchases] = await Promise.all([
      this.computeDashboardSummary(principal),
      prisma.purchase.groupBy({
        by: ['status'],
        where: purchaseWhere,
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.purchase.groupBy({
        by: ['paymentMethod'],
        where: {
          ...purchaseWhere,
          ...(filters.status ? {} : { status: { notIn: [...EXCLUDED_PURCHASE_STATUSES] } }),
        },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
      prisma.purchase.findMany({
        where: purchaseWhere,
        select: {
          purchasedAt: true,
          totalAmount: true,
          status: true,
          items: {
            select: {
              agreedUnitPrice: true,
              device: {
                select: {
                  deletedAt: true,
                  brandId: true,
                  modelId: true,
                  brand: { select: { name: true } },
                },
              },
            },
          },
        },
        orderBy: { purchasedAt: 'asc' },
      }),
    ]);

    const brandMap = new Map<string, { deviceCount: number; totalAmount: number }>();
    const dailyMap = new Map<string, { count: number; totalAmount: number }>();
    const hasDeviceFilter = Boolean(filters.brandId || filters.modelId);

    for (const p of filteredPurchases) {
      const excluded = isExcludedStatus(p.status);
      const matchingItems = p.items.filter(
        (item) =>
          item.device.deletedAt === null &&
          (!filters.brandId || item.device.brandId === filters.brandId) &&
          (!filters.modelId || item.device.modelId === filters.modelId),
      );
      if (hasDeviceFilter && matchingItems.length === 0) continue;

      const dayKey = p.purchasedAt.toISOString().slice(0, 10);
      const dayAcc = dailyMap.get(dayKey) ?? { count: 0, totalAmount: 0 };
      if (!excluded) {
        dayAcc.count += 1;
        dayAcc.totalAmount += hasDeviceFilter
          ? matchingItems.reduce((sum, i) => sum + Number(i.agreedUnitPrice), 0)
          : Number(p.totalAmount);
      }
      dailyMap.set(dayKey, dayAcc);

      for (const item of matchingItems) {
        const bName = item.device.brand.name;
        const bAcc = brandMap.get(bName) ?? { deviceCount: 0, totalAmount: 0 };
        if (!excluded) {
          bAcc.deviceCount += 1;
          bAcc.totalAmount += Number(item.agreedUnitPrice);
        }
        brandMap.set(bName, bAcc);
      }
    }

    const byBrand = Array.from(brandMap.entries())
      .map(([brandName, val]) => ({
        brandName,
        deviceCount: val.deviceCount,
        totalAmount: val.totalAmount.toFixed(2),
      }))
      .sort((a, b) => Number(b.totalAmount) - Number(a.totalAmount) || b.deviceCount - a.deviceCount);

    const dailyTrend = Array.from(dailyMap.entries())
      .map(([date, val]) => ({
        date,
        count: val.count,
        totalAmount: val.totalAmount.toFixed(2),
      }))
      .slice(-30);

    return {
      summary,
      byStatus: statusGroups.map((g) => ({
        status: g.status,
        count: g._count._all,
        totalAmount: Number(g._sum.totalAmount ?? 0).toFixed(2),
      })),
      byPaymentMethod: paymentGroups.map((g) => ({
        paymentMethod: g.paymentMethod,
        count: g._count._all,
        totalAmount: Number(g._sum.totalAmount ?? 0).toFixed(2),
      })),
      byBrand,
      dailyTrend,
    };
  }

  async getDailyReport(
    query: Record<string, unknown>,
    principal: AuthenticatedPrincipal,
  ): Promise<DailyReportResponseDto> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const filters = resolveReportFilterQuery(query, principal);
    const where = buildPurchaseReportWhere(filters);
    const hasDeviceFilter = Boolean(filters.brandId || filters.modelId);

    const purchases = await prisma.purchase.findMany({
      where,
      orderBy: { purchasedAt: 'desc' },
      select: {
        id: true,
        purchasedAt: true,
        status: true,
        totalAmount: true,
        createdBy: { select: { id: true, employeeCode: true, fullName: true } },
        items: {
          select: {
            agreedUnitPrice: true,
            device: { select: { deletedAt: true, brandId: true, modelId: true } },
          },
        },
      },
    });

    interface DayAcc {
      transactionCount: number;
      deviceCount: number;
      totalPurchaseValue: number;
      pendingTransactions: number;
      completedTransactions: number;
      excludedTransactions: number;
      employees: Map<
        string,
        {
          employeeId: string;
          employeeCode: string;
          employeeName: string;
          transactionCount: number;
          deviceCount: number;
          totalPurchaseValue: number;
          pendingTransactions: number;
          completedTransactions: number;
        }
      >;
    }

    const dayMap = new Map<string, DayAcc>();

    for (const p of purchases) {
      const matchingItems = p.items.filter(
        (item) =>
          item.device.deletedAt === null &&
          (!filters.brandId || item.device.brandId === filters.brandId) &&
          (!filters.modelId || item.device.modelId === filters.modelId),
      );
      if (hasDeviceFilter && matchingItems.length === 0) continue;

      const dayKey = p.purchasedAt.toISOString().slice(0, 10);
      const day =
        dayMap.get(dayKey) ??
        {
          transactionCount: 0,
          deviceCount: 0,
          totalPurchaseValue: 0,
          pendingTransactions: 0,
          completedTransactions: 0,
          excludedTransactions: 0,
          employees: new Map(),
        };

      const excluded = isExcludedStatus(p.status);
      const pending = isPendingStatus(p.status);
      const completed = p.status === 'COMPLETED';
      const txValue = hasDeviceFilter
        ? matchingItems.reduce((sum, i) => sum + Number(i.agreedUnitPrice), 0)
        : Number(p.totalAmount);

      if (excluded) {
        day.excludedTransactions += 1;
      } else {
        day.transactionCount += 1;
        day.deviceCount += matchingItems.length;
        day.totalPurchaseValue += txValue;
        if (completed) day.completedTransactions += 1;
        if (pending) day.pendingTransactions += 1;

        const emp =
          day.employees.get(p.createdBy.id) ??
          {
            employeeId: p.createdBy.id,
            employeeCode: p.createdBy.employeeCode,
            employeeName: p.createdBy.fullName,
            transactionCount: 0,
            deviceCount: 0,
            totalPurchaseValue: 0,
            pendingTransactions: 0,
            completedTransactions: 0,
          };
        emp.transactionCount += 1;
        emp.deviceCount += matchingItems.length;
        emp.totalPurchaseValue += txValue;
        if (completed) emp.completedTransactions += 1;
        if (pending) emp.pendingTransactions += 1;
        day.employees.set(p.createdBy.id, emp);
      }

      dayMap.set(dayKey, day);
    }

    const rows: DailyReportRowDto[] = Array.from(dayMap.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([date, day]) => ({
        date,
        transactionCount: day.transactionCount,
        deviceCount: day.deviceCount,
        totalPurchaseValue: day.totalPurchaseValue.toFixed(2),
        pendingTransactions: day.pendingTransactions,
        completedTransactions: day.completedTransactions,
        excludedTransactions: day.excludedTransactions,
        employeeSummary: Array.from(day.employees.values())
          .sort((a, b) => b.totalPurchaseValue - a.totalPurchaseValue || a.employeeName.localeCompare(b.employeeName))
          .map(
            (e): DailyReportEmployeeSummaryItem => ({
              employeeId: e.employeeId,
              employeeCode: e.employeeCode,
              employeeName: e.employeeName,
              transactionCount: e.transactionCount,
              deviceCount: e.deviceCount,
              totalPurchaseValue: e.totalPurchaseValue.toFixed(2),
              pendingTransactions: e.pendingTransactions,
              completedTransactions: e.completedTransactions,
            }),
          ),
      }));

    let totalTx = 0;
    let totalDevices = 0;
    let totalValue = 0;
    let totalPending = 0;
    let totalCompleted = 0;
    let totalExcluded = 0;

    for (const day of dayMap.values()) {
      totalTx += day.transactionCount;
      totalDevices += day.deviceCount;
      totalValue += day.totalPurchaseValue;
      totalPending += day.pendingTransactions;
      totalCompleted += day.completedTransactions;
      totalExcluded += day.excludedTransactions;
    }

    return {
      rows,
      totals: {
        daysCount: rows.length,
        transactionCount: totalTx,
        deviceCount: totalDevices,
        totalPurchaseValue: totalValue.toFixed(2),
        pendingTransactions: totalPending,
        completedTransactions: totalCompleted,
        excludedTransactions: totalExcluded,
      },
    };
  }

  async getPartyReport(
    query: Record<string, unknown>,
    principal: AuthenticatedPrincipal,
  ): Promise<PartyReportRowDto[]> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const filters = resolveReportFilterQuery(query, principal);
    const where = buildPurchaseReportWhere(filters);
    const hasDeviceFilter = Boolean(filters.brandId || filters.modelId);

    const purchases = await prisma.purchase.findMany({
      where: {
        ...where,
        // Never book cancelled/rejected/voided transactions into Party procurement spend
        status: filters.status ?? { notIn: [...EXCLUDED_PURCHASE_STATUSES] },
      },
      orderBy: { purchasedAt: 'asc' },
      select: {
        id: true,
        purchasedAt: true,
        status: true,
        totalAmount: true,
        party: {
          select: {
            id: true,
            partyCode: true,
            partyType: true,
            legalName: true,
            tradeName: true,
            primaryPhone: true,
            email: true,
          },
        },
        seller: {
          select: {
            id: true,
            sellerCode: true,
            sellerType: true,
            fullName: true,
            businessName: true,
            primaryPhone: true,
            email: true,
          },
        },
        items: {
          select: {
            agreedUnitPrice: true,
            device: { select: { deletedAt: true, brandId: true, modelId: true } },
          },
        },
      },
    });

    interface PartyAcc {
      partyKey: string;
      partyId: string | null;
      partyCode: string | null;
      sellerId: string | null;
      sellerCode: string | null;
      partyName: string;
      partyType: string;
      rawPhone: string;
      rawEmail: string | null;
      transactionCount: number;
      deviceCount: number;
      totalPurchaseValue: number;
      completedTransactions: number;
      pendingTransactions: number;
      firstPurchaseDate: Date;
      latestPurchaseDate: Date;
    }

    const map = new Map<string, PartyAcc>();

    for (const p of purchases) {
      if (isExcludedStatus(p.status)) continue;

      const matchingItems = p.items.filter(
        (item) =>
          item.device.deletedAt === null &&
          (!filters.brandId || item.device.brandId === filters.brandId) &&
          (!filters.modelId || item.device.modelId === filters.modelId),
      );
      if (hasDeviceFilter && matchingItems.length === 0) continue;

      const partyKey = p.party ? `party:${p.party.id}` : `seller:${p.seller.id}`;
      const txValue = hasDeviceFilter
        ? matchingItems.reduce((sum, i) => sum + Number(i.agreedUnitPrice), 0)
        : Number(p.totalAmount);

      const existing = map.get(partyKey);
      if (!existing) {
        map.set(partyKey, {
          partyKey,
          partyId: p.party?.id ?? null,
          partyCode: p.party?.partyCode ?? null,
          sellerId: p.seller.id,
          sellerCode: p.seller.sellerCode,
          partyName: p.party
            ? p.party.tradeName
              ? `${p.party.legalName} (${p.party.tradeName})`
              : p.party.legalName
            : p.seller.businessName
              ? `${p.seller.businessName} (${p.seller.fullName})`
              : p.seller.fullName,
          partyType: p.party ? p.party.partyType : p.seller.sellerType,
          rawPhone: p.party ? p.party.primaryPhone : p.seller.primaryPhone,
          rawEmail: p.party ? p.party.email : p.seller.email,
          transactionCount: 1,
          deviceCount: matchingItems.length,
          totalPurchaseValue: txValue,
          completedTransactions: p.status === 'COMPLETED' ? 1 : 0,
          pendingTransactions: isPendingStatus(p.status) ? 1 : 0,
          firstPurchaseDate: p.purchasedAt,
          latestPurchaseDate: p.purchasedAt,
        });
      } else {
        existing.transactionCount += 1;
        existing.deviceCount += matchingItems.length;
        existing.totalPurchaseValue += txValue;
        if (p.status === 'COMPLETED') existing.completedTransactions += 1;
        if (isPendingStatus(p.status)) existing.pendingTransactions += 1;
        if (p.purchasedAt < existing.firstPurchaseDate) existing.firstPurchaseDate = p.purchasedAt;
        if (p.purchasedAt > existing.latestPurchaseDate) existing.latestPurchaseDate = p.purchasedAt;
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.totalPurchaseValue - a.totalPurchaseValue || b.transactionCount - a.transactionCount)
      .map((row) => ({
        partyKey: row.partyKey,
        partyId: row.partyId,
        partyCode: row.partyCode,
        sellerId: row.sellerId,
        sellerCode: row.sellerCode,
        partyName: row.partyName,
        partyType: row.partyType,
        contactPhone: filters.canReadSensitive ? row.rawPhone : maskPhone(row.rawPhone),
        contactEmail: filters.canReadSensitive ? row.rawEmail : maskEmail(row.rawEmail),
        contactMasked: !filters.canReadSensitive,
        transactionCount: row.transactionCount,
        deviceCount: row.deviceCount,
        totalPurchaseValue: row.totalPurchaseValue.toFixed(2),
        completedTransactions: row.completedTransactions,
        pendingTransactions: row.pendingTransactions,
        firstPurchaseDate: row.firstPurchaseDate.toISOString(),
        latestPurchaseDate: row.latestPurchaseDate.toISOString(),
      }));
  }

  async getBrandReport(
    query: Record<string, unknown>,
    principal: AuthenticatedPrincipal,
  ): Promise<BrandModelReportRowDto[]> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const filters = resolveReportFilterQuery(query, principal);
    const where = buildPurchaseReportWhere(filters);

    if (filters.status && isExcludedStatus(filters.status)) {
      return [];
    }

    const purchases = await prisma.purchase.findMany({
      where: {
        ...where,
        status: filters.status ?? { notIn: [...EXCLUDED_PURCHASE_STATUSES] },
      },
      select: {
        id: true,
        items: {
          select: {
            agreedUnitPrice: true,
            device: {
              select: {
                deletedAt: true,
                brandId: true,
                modelId: true,
                brand: { select: { name: true } },
                model: { select: { name: true, storageSpec: true } },
              },
            },
          },
        },
      },
    });

    interface BrandAcc {
      brandId: string;
      brandName: string;
      modelId: string;
      modelName: string;
      storageSpec: string;
      deviceCount: number;
      purchaseIds: Set<string>;
      totalPurchaseValue: number;
    }

    const map = new Map<string, BrandAcc>();

    for (const p of purchases) {
      for (const item of p.items) {
        if (item.device.deletedAt !== null) continue;
        if (filters.brandId && item.device.brandId !== filters.brandId) continue;
        if (filters.modelId && item.device.modelId !== filters.modelId) continue;

        const key = `${item.device.brandId}:${item.device.modelId}`;
        const acc =
          map.get(key) ??
          {
            brandId: item.device.brandId,
            brandName: item.device.brand.name,
            modelId: item.device.modelId,
            modelName: item.device.model.name,
            storageSpec: item.device.model.storageSpec,
            deviceCount: 0,
            purchaseIds: new Set<string>(),
            totalPurchaseValue: 0,
          };

        acc.deviceCount += 1;
        acc.purchaseIds.add(p.id);
        acc.totalPurchaseValue += Number(item.agreedUnitPrice);
        map.set(key, acc);
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.totalPurchaseValue - a.totalPurchaseValue || b.deviceCount - a.deviceCount)
      .map((row) => ({
        brandId: row.brandId,
        brandName: row.brandName,
        modelId: row.modelId,
        modelName: row.modelName,
        storageSpec: row.storageSpec,
        deviceCount: row.deviceCount,
        transactionCount: row.purchaseIds.size,
        totalPurchaseValue: row.totalPurchaseValue.toFixed(2),
        averagePurchasePrice: (row.deviceCount > 0 ? row.totalPurchaseValue / row.deviceCount : 0).toFixed(2),
      }));
  }

  async getEmployeeReport(
    query: Record<string, unknown>,
    principal: AuthenticatedPrincipal,
  ): Promise<EmployeeReportRowDto[]> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const filters = resolveReportFilterQuery(query, principal);
    const where = buildPurchaseReportWhere(filters);
    const hasDeviceFilter = Boolean(filters.brandId || filters.modelId);

    const purchases = await prisma.purchase.findMany({
      where,
      select: {
        id: true,
        status: true,
        totalAmount: true,
        createdBy: {
          select: { id: true, employeeCode: true, fullName: true, branchName: true },
        },
        items: {
          select: {
            agreedUnitPrice: true,
            device: { select: { deletedAt: true, brandId: true, modelId: true } },
          },
        },
      },
    });

    interface EmpAcc {
      employeeId: string;
      employeeCode: string;
      employeeName: string;
      branchName: string;
      purchaseCount: number;
      deviceCount: number;
      totalPurchaseValue: number;
      pendingTransactions: number;
      completedTransactions: number;
      excludedTransactions: number;
    }

    const map = new Map<string, EmpAcc>();

    for (const p of purchases) {
      const matchingItems = p.items.filter(
        (item) =>
          item.device.deletedAt === null &&
          (!filters.brandId || item.device.brandId === filters.brandId) &&
          (!filters.modelId || item.device.modelId === filters.modelId),
      );
      if (hasDeviceFilter && matchingItems.length === 0) continue;

      const acc =
        map.get(p.createdBy.id) ??
        {
          employeeId: p.createdBy.id,
          employeeCode: p.createdBy.employeeCode,
          employeeName: p.createdBy.fullName,
          branchName: p.createdBy.branchName,
          purchaseCount: 0,
          deviceCount: 0,
          totalPurchaseValue: 0,
          pendingTransactions: 0,
          completedTransactions: 0,
          excludedTransactions: 0,
        };

      if (isExcludedStatus(p.status)) {
        acc.excludedTransactions += 1;
      } else {
        acc.purchaseCount += 1;
        acc.deviceCount += matchingItems.length;
        acc.totalPurchaseValue += hasDeviceFilter
          ? matchingItems.reduce((sum, i) => sum + Number(i.agreedUnitPrice), 0)
          : Number(p.totalAmount);
        if (p.status === 'COMPLETED') acc.completedTransactions += 1;
        if (isPendingStatus(p.status)) acc.pendingTransactions += 1;
      }

      map.set(p.createdBy.id, acc);
    }

    return Array.from(map.values())
      .sort((a, b) => b.totalPurchaseValue - a.totalPurchaseValue || b.purchaseCount - a.purchaseCount)
      .map((row) => ({
        employeeId: row.employeeId,
        employeeCode: row.employeeCode,
        employeeName: row.employeeName,
        branchName: row.branchName,
        purchaseCount: row.purchaseCount,
        deviceCount: row.deviceCount,
        totalPurchaseValue: row.totalPurchaseValue.toFixed(2),
        pendingTransactions: row.pendingTransactions,
        completedTransactions: row.completedTransactions,
        excludedTransactions: row.excludedTransactions,
      }));
  }

  private buildImeiReportDeviceWhere(filters: ResolvedReportFilters) {
    const purchaseRelFilter: Record<string, unknown> = {};
    if (!filters.canReadAll) {
      purchaseRelFilter.createdByUserId = filters.employeeId;
    } else if (filters.employeeId) {
      purchaseRelFilter.createdByUserId = filters.employeeId;
    }
    if (filters.sellerId) purchaseRelFilter.sellerId = filters.sellerId;
    if (filters.partyId) purchaseRelFilter.partyId = filters.partyId;
    if (filters.status) purchaseRelFilter.status = filters.status;
    if (filters.dateRange) purchaseRelFilter.purchasedAt = filters.dateRange;

    const hasPurchaseFilter = Object.keys(purchaseRelFilter).length > 0;

    return {
      deletedAt: null,
      ...(filters.brandId ? { brandId: filters.brandId } : {}),
      ...(filters.modelId ? { modelId: filters.modelId } : {}),
      ...(hasPurchaseFilter ? { purchaseItems: { some: { purchase: purchaseRelFilter } } } : {}),
      ...(filters.search
        ? {
            OR: [
              { deviceCode: { contains: filters.search } },
              { serialNumber: { contains: filters.search } },
              { model: { name: { contains: filters.search } } },
              { brand: { name: { contains: filters.search } } },
              { imeis: { some: { imeiNumber: { contains: filters.search } } } },
              {
                purchaseItems: {
                  some: {
                    purchase: {
                      OR: [
                        { id: { contains: filters.search } },
                        { transactionNumber: { contains: filters.search } },
                      ],
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };
  }

  async getImeiReport(query: Record<string, unknown>, principal: AuthenticatedPrincipal) {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    const filters = resolveReportFilterQuery(query, principal);
    const { page, limit, skip, sortOrder } = parseListQuery(query, ['createdAt'], 'createdAt');
    const where = this.buildImeiReportDeviceWhere(filters);

    const [devices, total] = await Promise.all([
      prisma.device.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: sortOrder },
        include: {
          brand: { select: { name: true } },
          model: { select: { name: true, storageSpec: true } },
          imeis: { orderBy: { slotIndex: 'asc' } },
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
                  createdBy: { select: { fullName: true } },
                },
              },
            },
          },
        },
      }),
      prisma.device.count({ where }),
    ]);

    const items: ImeiReportRowDto[] = devices.map((d) => {
      const slot1 = d.imeis.find((i) => i.slotIndex === 1) ?? d.imeis[0];
      const slot2 = d.imeis.find((i) => i.slotIndex === 2) ?? null;
      const latestPi = d.purchaseItems[0] ?? null;
      return {
        id: d.id,
        imei1: slot1?.imeiNumber ?? '',
        imei2: slot2?.imeiNumber ?? null,
        serialNumber: d.serialNumber,
        brandName: d.brand.name,
        modelName: d.model.name,
        storageSpec: d.model.storageSpec,
        color: d.color,
        conditionGrade: d.conditionGrade,
        deviceCode: d.deviceCode,
        agreedUnitPrice: latestPi ? latestPi.agreedUnitPrice.toFixed(2) : '0.00',
        purchaseId: latestPi?.purchase.id ?? null,
        transactionNumber: latestPi?.purchase.transactionNumber ?? null,
        purchaseStatus: (latestPi?.purchase.status as PurchaseStatusType | undefined) ?? null,
        purchasedAt: latestPi?.purchase.purchasedAt.toISOString() ?? null,
        sellerName: latestPi?.purchase.seller.fullName ?? null,
        sellerCode: latestPi?.purchase.seller.sellerCode ?? null,
        employeeName: latestPi?.purchase.createdBy.fullName ?? null,
        recordStatus: slot1?.recordStatus ?? 'ACTIVE_INVENTORY',
        duplicateDisposition: slot1?.duplicateDisposition ?? 'CLEAR',
        isValidLuhn: slot1?.isValidLuhn ?? true,
      };
    });

    return {
      items,
      pagination: buildPaginationMeta(page, limit, total),
    };
  }

  async exportReport(
    exportTypeRaw: string,
    formatRaw: string,
    query: Record<string, unknown>,
    principal: AuthenticatedPrincipal,
    ipAddress?: string,
  ): Promise<{ contentType: string; fileName: string; body: string | Buffer }> {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const exportType = exportTypeRaw as ReportDatasetType;
    const format: ReportExportFormat =
      formatRaw === 'xlsx' || formatRaw === 'pdf' || formatRaw === 'csv' ? formatRaw : 'csv';
    if (!['csv', 'xlsx', 'pdf'].includes(formatRaw || 'csv')) {
      throw new AppHttpError(400, 'INVALID_EXPORT_FORMAT', `Unsupported export format "${formatRaw}". Use csv, xlsx, or pdf.`);
    }

    const filters = resolveReportFilterQuery(query, principal);
    const filterSummary = describeAppliedFilters(filters);

    let title = 'Operational Report';
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];
    let summaryCards: Array<{ label: string; value: string }> = [];

    if (exportType === 'daily') {
      title = 'Daily Purchase Report';
      const data = await this.getDailyReport(query, principal);
      headers = [
        'Date',
        'Active Transactions',
        'Devices Purchased',
        'Total Value (INR)',
        'Pending Tx',
        'Completed Tx',
        'Excluded (Cancel/Void)',
        'Employee Summary',
      ];
      rows = data.rows.map((r) => [
        r.date,
        r.transactionCount,
        r.deviceCount,
        Number(r.totalPurchaseValue),
        r.pendingTransactions,
        r.completedTransactions,
        r.excludedTransactions,
        r.employeeSummary.map((e) => `${e.employeeName}: ${e.transactionCount} tx / INR ${e.totalPurchaseValue}`).join('; '),
      ]);
      summaryCards = [
        { label: 'Days', value: String(data.totals.daysCount) },
        { label: 'Transactions', value: String(data.totals.transactionCount) },
        { label: 'Devices', value: String(data.totals.deviceCount) },
        { label: 'Total Spend', value: `INR ${data.totals.totalPurchaseValue}` },
      ];
    } else if (exportType === 'parties') {
      title = 'Party-Wise Procurement Report';
      const data = await this.getPartyReport(query, principal);
      headers = [
        'Party / Seller Name',
        'Type',
        'Contact Phone',
        'Contact Email',
        'Transactions',
        'Devices',
        'Total Value (INR)',
        'First Purchase',
        'Latest Purchase',
      ];
      rows = data.map((r) => [
        r.partyName,
        r.partyType,
        r.contactPhone,
        r.contactEmail ?? '',
        r.transactionCount,
        r.deviceCount,
        Number(r.totalPurchaseValue),
        r.firstPurchaseDate.slice(0, 10),
        r.latestPurchaseDate.slice(0, 10),
      ]);
      summaryCards = [
        { label: 'Parties', value: String(data.length) },
        { label: 'Transactions', value: String(data.reduce((s, r) => s + r.transactionCount, 0)) },
        { label: 'Devices', value: String(data.reduce((s, r) => s + r.deviceCount, 0)) },
        {
          label: 'Total Spend',
          value: `INR ${data.reduce((s, r) => s + Number(r.totalPurchaseValue), 0).toFixed(2)}`,
        },
      ];
    } else if (exportType === 'brands') {
      title = 'Brand & Model Analytics Report';
      const data = await this.getBrandReport(query, principal);
      headers = ['Brand', 'Model', 'Storage', 'Devices', 'Transactions', 'Total Value (INR)', 'Avg Price (INR)'];
      rows = data.map((r) => [
        r.brandName,
        r.modelName,
        r.storageSpec,
        r.deviceCount,
        r.transactionCount,
        Number(r.totalPurchaseValue),
        Number(r.averagePurchasePrice),
      ]);
      const totalDevices = data.reduce((s, r) => s + r.deviceCount, 0);
      const totalVal = data.reduce((s, r) => s + Number(r.totalPurchaseValue), 0);
      summaryCards = [
        { label: 'Brand/Models', value: String(data.length) },
        { label: 'Total Devices', value: String(totalDevices) },
        { label: 'Total Spend', value: `INR ${totalVal.toFixed(2)}` },
        { label: 'Overall Avg', value: `INR ${(totalDevices > 0 ? totalVal / totalDevices : 0).toFixed(2)}` },
      ];
    } else if (exportType === 'employees') {
      title = 'Employee-Wise Procurement Report';
      const data = await this.getEmployeeReport(query, principal);
      headers = [
        'Employee Code',
        'Employee Name',
        'Branch',
        'Active Purchases',
        'Total Devices',
        'Total Value (INR)',
        'Pending Tx',
        'Completed Tx',
      ];
      rows = data.map((r) => [
        r.employeeCode,
        r.employeeName,
        r.branchName,
        r.purchaseCount,
        r.deviceCount,
        Number(r.totalPurchaseValue),
        r.pendingTransactions,
        r.completedTransactions,
      ]);
      summaryCards = [
        { label: 'Employees', value: String(data.length) },
        { label: 'Purchases', value: String(data.reduce((s, r) => s + r.purchaseCount, 0)) },
        { label: 'Devices', value: String(data.reduce((s, r) => s + r.deviceCount, 0)) },
        {
          label: 'Total Spend',
          value: `INR ${data.reduce((s, r) => s + Number(r.totalPurchaseValue), 0).toFixed(2)}`,
        },
      ];
    } else if (exportType === 'imeis') {
      title = 'IMEI & Serial Compliance Report';
      const imeiRes = await this.getImeiReport({ ...query, page: '1', limit: '100' }, principal);
      // For export, query up to 5000 devices cleanly matching exact filters
      const deviceRows = await prisma.device.findMany({
        where: this.buildImeiReportDeviceWhere(filters),
        orderBy: { createdAt: 'desc' },
        take: 5000,
        include: {
          brand: { select: { name: true } },
          model: { select: { name: true, storageSpec: true } },
          imeis: { orderBy: { slotIndex: 'asc' } },
          purchaseItems: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: {
              purchase: {
                select: {
                  id: true,
                  transactionNumber: true,
                  status: true,
                  seller: { select: { fullName: true } },
                },
              },
            },
          },
        },
      });
      headers = [
        'IMEI 1',
        'IMEI 2',
        'Serial #',
        'Brand',
        'Model',
        'Condition',
        'Purchase Tx',
        'Purchase Status',
        'Seller',
        'Unit Price (INR)',
      ];
      rows = deviceRows.map((d) => {
        const s1 = d.imeis.find((i) => i.slotIndex === 1) ?? d.imeis[0];
        const s2 = d.imeis.find((i) => i.slotIndex === 2);
        const pi = d.purchaseItems[0];
        return [
          s1?.imeiNumber ?? '',
          s2?.imeiNumber ?? '',
          d.serialNumber ?? '',
          d.brand.name,
          `${d.model.name} (${d.model.storageSpec})`,
          d.conditionGrade,
          pi?.purchase.transactionNumber ?? '',
          pi?.purchase.status ?? '',
          pi?.purchase.seller.fullName ?? '',
          pi ? Number(pi.agreedUnitPrice) : 0,
        ];
      });
      summaryCards = [
        { label: 'Devices Exported', value: String(rows.length) },
        { label: 'Total Matched', value: String(imeiRes.pagination.totalItems) },
      ];
    } else if (exportType === 'purchases') {
      title = 'Purchase Transactions Register';
      const purchaseRows = await prisma.purchase.findMany({
        where: buildPurchaseReportWhere(filters),
        orderBy: { purchasedAt: 'desc' },
        take: 5000,
        include: {
          seller: { select: { fullName: true, sellerCode: true } },
          createdBy: { select: { fullName: true, employeeCode: true } },
          _count: { select: { items: true } },
        },
      });
      headers = [
        'Transaction #',
        'Date',
        'Seller Name',
        'Seller Code',
        'Employee',
        'Devices',
        'Payment Method',
        'Total (INR)',
        'Status',
      ];
      rows = purchaseRows.map((r) => [
        r.transactionNumber,
        r.purchasedAt.toISOString(),
        r.seller.fullName,
        r.seller.sellerCode,
        `${r.createdBy.fullName} (${r.createdBy.employeeCode})`,
        r._count.items,
        r.paymentMethod,
        r.totalAmount.toFixed(2),
        r.status,
      ]);
      summaryCards = [
        { label: 'Transactions', value: String(purchaseRows.length) },
        {
          label: 'Active Value',
          value: `INR ${purchaseRows
            .filter((r) => !isExcludedStatus(r.status))
            .reduce((s, r) => s + Number(r.totalAmount), 0)
            .toFixed(2)}`,
        },
      ];
    } else if (exportType === 'devices') {
      title = 'Device Inventory Export';
      const deviceRows = await prisma.device.findMany({
        where: this.buildImeiReportDeviceWhere(filters),
        orderBy: { createdAt: 'desc' },
        take: 5000,
        include: {
          brand: { select: { name: true } },
          model: { select: { name: true, storageSpec: true } },
          imeis: { orderBy: { slotIndex: 'asc' } },
          purchaseItems: {
            take: 1,
            orderBy: { createdAt: 'desc' },
            include: { purchase: { select: { transactionNumber: true, status: true } } },
          },
        },
      });
      headers = [
        'Device Code',
        'Brand',
        'Model',
        'Storage',
        'Color',
        'Serial #',
        'IMEI 1',
        'IMEI 2',
        'Condition',
        'Purchase Tx',
        'Unit Price (INR)',
      ];
      rows = deviceRows.map((d) => [
        d.deviceCode,
        d.brand.name,
        d.model.name,
        d.model.storageSpec,
        d.color ?? '',
        d.serialNumber ?? '',
        d.imeis.find((i) => i.slotIndex === 1)?.imeiNumber ?? '',
        d.imeis.find((i) => i.slotIndex === 2)?.imeiNumber ?? '',
        d.conditionGrade,
        d.purchaseItems[0]?.purchase.transactionNumber ?? '',
        d.purchaseItems[0]?.agreedUnitPrice.toFixed(2) ?? '',
      ]);
      summaryCards = [{ label: 'Devices', value: String(rows.length) }];
    } else if (exportType === 'sellers') {
      title = 'Registered Sellers Directory';
      const sellerRows = await prisma.seller.findMany({
        where: {
          deletedAt: null,
          ...(filters.sellerId ? { id: filters.sellerId } : {}),
          ...(filters.partyId ? { partyId: filters.partyId } : {}),
          ...(filters.dateRange ? { createdAt: filters.dateRange } : {}),
          ...(filters.search
            ? {
                OR: [
                  { fullName: { contains: filters.search } },
                  { sellerCode: { contains: filters.search } },
                  { primaryPhone: { contains: filters.search } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 5000,
        include: {
          addresses: { where: { isPrimary: true, deletedAt: null }, take: 1 },
          verifications: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });
      headers = [
        'Seller Code',
        'Full Name',
        'Category',
        'Phone',
        'City',
        'State',
        'PIN',
        'KYC Status',
        'Account Status',
      ];
      rows = sellerRows.map((s) => [
        s.sellerCode,
        s.fullName,
        s.sellerType,
        filters.canReadSensitive ? s.primaryPhone : maskPhone(s.primaryPhone),
        s.addresses[0]?.city ?? '',
        s.addresses[0]?.state ?? '',
        s.addresses[0]?.postalCode ?? '',
        s.verifications[0]?.status ?? 'NOT_STARTED',
        s.status,
      ]);
      summaryCards = [{ label: 'Sellers', value: String(rows.length) }];
    } else if (exportType === 'challans') {
      title = 'Delivery Challans Register';
      const challanRows = await prisma.deliveryChallan.findMany({
        where: {
          deletedAt: null,
          ...(!filters.canReadAll ? { createdByUserId: principal.id } : {}),
          ...(filters.employeeId ? { createdByUserId: filters.employeeId } : {}),
          ...(filters.dateRange ? { challanDate: filters.dateRange } : {}),
          ...(filters.search
            ? {
                OR: [
                  { challanNumber: { contains: filters.search } },
                  { trackingReference: { contains: filters.search } },
                  { dispatchingPartyName: { contains: filters.search } },
                ],
              }
            : {}),
        },
        orderBy: { challanDate: 'desc' },
        take: 5000,
        include: { _count: { select: { items: true } } },
      });
      headers = [
        'Challan #',
        'Date',
        'Document Type',
        'Dispatching Party',
        'Receiving Party',
        'Transport',
        'Courier',
        'Tracking Ref',
        'Items',
        'Status',
      ];
      rows = challanRows.map((c) => [
        c.challanNumber,
        c.challanDate.toISOString(),
        c.documentType,
        c.dispatchingPartyName,
        c.receivingPartyName,
        c.transportMode,
        c.courierName ?? '',
        c.trackingReference ?? '',
        c._count.items,
        c.status,
      ]);
      summaryCards = [{ label: 'Challans', value: String(rows.length) }];
    } else if (exportType === 'receipts') {
      title = 'Purchase Receipts Ledger';
      const receiptRows = await prisma.purchaseReceipt.findMany({
        where: {
          ...(!filters.canReadAll ? { purchase: { createdByUserId: principal.id } } : {}),
          ...(filters.employeeId ? { purchase: { createdByUserId: filters.employeeId } } : {}),
          ...(filters.sellerId ? { purchase: { sellerId: filters.sellerId } } : {}),
          ...(filters.dateRange ? { generatedAt: filters.dateRange } : {}),
          ...(filters.search
            ? {
                OR: [
                  { receiptNumber: { contains: filters.search } },
                  { verificationCode: { contains: filters.search } },
                  { purchase: { transactionNumber: { contains: filters.search } } },
                ],
              }
            : {}),
        },
        orderBy: { generatedAt: 'desc' },
        take: 5000,
        include: {
          purchase: { select: { transactionNumber: true, totalAmount: true, seller: { select: { fullName: true } } } },
        },
      });
      headers = [
        'Receipt #',
        'Verification Code',
        'Version',
        'Purchase Tx',
        'Seller',
        'Total (INR)',
        'Issue Type',
        'Status',
        'Generated At',
      ];
      rows = receiptRows.map((r) => [
        r.receiptNumber,
        r.verificationCode,
        r.version,
        r.purchase.transactionNumber,
        r.purchase.seller.fullName,
        r.purchase.totalAmount.toFixed(2),
        r.issueType,
        r.status,
        r.generatedAt.toISOString(),
      ]);
      summaryCards = [{ label: 'Receipts', value: String(rows.length) }];
    } else if (exportType === 'audit-logs') {
      if (!principal.roles.includes('SUPER_ADMIN') && !principal.permissions.includes('audit:read')) {
        throw new AppHttpError(403, 'FORBIDDEN', 'Missing audit:read permission to export audit logs.');
      }
      title = 'Immutable Audit Log Trail';
      const auditRows = await prisma.auditLog.findMany({
        where: {
          ...(filters.dateRange ? { createdAt: filters.dateRange } : {}),
          ...(filters.employeeId ? { actorUserId: filters.employeeId } : {}),
          ...(filters.search
            ? {
                OR: [
                  { action: { contains: filters.search } },
                  { entityType: { contains: filters.search } },
                  { entityId: { contains: filters.search } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 5000,
        include: { actor: { select: { fullName: true, employeeCode: true } } },
      });
      headers = ['Timestamp', 'Action', 'Entity Type', 'Entity ID', 'Actor', 'Reason'];
      rows = auditRows.map((l) => [
        l.createdAt.toISOString(),
        l.action,
        l.entityType,
        l.entityId,
        l.actor ? `${l.actor.fullName} (${l.actor.employeeCode})` : 'System',
        l.reason ?? '',
      ]);
      summaryCards = [{ label: 'Audit Events', value: String(rows.length) }];
    } else {
      throw new AppHttpError(400, 'INVALID_EXPORT_TYPE', `Unsupported export type "${exportType}".`);
    }

    await recordAudit({
      actorUserId: principal.id,
      actorRole: principal.roles[0],
      action: 'REPORT_EXPORTED',
      entityType: 'ReportExport',
      entityId: exportType,
      after: {
        exportType,
        format,
        rowCount: rows.length,
        filters: filterSummary,
      },
      ipAddress,
    });

    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const baseFileName = `masq-trading-${exportType}-${stamp}`;

    if (format === 'xlsx') {
      const workbook = buildXlsxWorkbook([
        {
          name: title,
          headers,
          rows,
        },
        {
          name: 'Report Filters',
          headers: ['Parameter', 'Value'],
          rows: [
            ['Report Title', title],
            ['Exported By', `${principal.fullName} (${principal.employeeCode})`],
            ['Generated At (UTC)', new Date().toISOString()],
            ['Rows Count', rows.length],
            ...filterSummary.map((f, idx) => [`Filter #${idx + 1}`, f]),
          ],
        },
      ]);
      return {
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        fileName: `${baseFileName}.xlsx`,
        body: workbook,
      };
    }

    if (format === 'pdf') {
      const pdfBuf = await generateReportPdfBuffer({
        title,
        subtitle: `Database-backed enterprise export (${rows.length} rows)`,
        generatedBy: `${principal.fullName} (${principal.employeeCode})`,
        generatedAtIso: new Date().toISOString(),
        filtersApplied: filterSummary,
        summaryCards,
        headers,
        rows: rows.slice(0, 1000),
      });
      return {
        contentType: 'application/pdf',
        fileName: `${baseFileName}.pdf`,
        body: pdfBuf,
      };
    }

    return {
      contentType: 'text/csv; charset=utf-8',
      fileName: `${baseFileName}.csv`,
      body: toCsv(headers, rows),
    };
  }
}
