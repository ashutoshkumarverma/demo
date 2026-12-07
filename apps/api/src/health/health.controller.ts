import { ImeiDuplicateStatus, validateImeiLuhn } from '@masq/shared-types';
import type { SystemArchitectureSnapshot } from '@masq/api-contracts';
import { loadEnvironment } from '../../../../infrastructure/env/env.schema.ts';
import { ensureForeignKeys, getPrismaClient } from '../prisma/prisma.service.ts';

export class SystemService {
  async getHealthSnapshot(): Promise<SystemArchitectureSnapshot> {
    const env = loadEnvironment();
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const [roles, permissions, brands, deviceModels, termsVersions, companySettings, purchases] =
      await Promise.all([
        prisma.role.count(),
        prisma.permission.count(),
        prisma.brand.count({ where: { deletedAt: null } }),
        prisma.deviceModel.count({ where: { deletedAt: null } }),
        prisma.termsVersion.count(),
        prisma.companySetting.count(),
        prisma.purchase.count(),
      ]);

    const engine = env.DATABASE_URL.startsWith('postgres') ? 'PostgreSQL' : 'SQLite (Prisma Dev Runtime)';

    return {
      service: 'mas-q-trading-api',
      version: '1.0.0',
      environment: env.NODE_ENV,
      database: {
        engine,
        connected: true,
        schemaEntitiesCount: 29,
        counts: {
          roles,
          permissions,
          brands,
          deviceModels,
          termsVersions,
          companySettings,
          purchases,
        },
      },
      storageDriver: env.STORAGE_DRIVER,
    };
  }

  async listActiveBrands() {
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);
    return prisma.brand.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: { name: 'asc' },
      include: {
        models: {
          where: { isActive: true, deletedAt: null },
          orderBy: [{ name: 'asc' }, { storageSpec: 'asc' }],
        },
      },
    });
  }

  async validateAndCheckImei(imeiNumber: string) {
    const luhnResult = validateImeiLuhn(imeiNumber);
    const prisma = getPrismaClient();
    await ensureForeignKeys(prisma);

    const existingRecords = luhnResult.isFormatValid
      ? await prisma.deviceImei.findMany({
          where: { imeiNumber: luhnResult.normalized },
          include: {
            device: {
              include: {
                brand: true,
                model: true,
                purchaseItems: {
                  include: { purchase: { select: { transactionNumber: true, status: true, purchasedAt: true } } },
                },
              },
            },
          },
        })
      : [];

    let disposition: ImeiDuplicateStatus = ImeiDuplicateStatus.CLEAR;
    if (existingRecords.some((r) => r.recordStatus === 'ACTIVE_INVENTORY' || r.recordStatus === 'DISPATCHED')) {
      disposition = ImeiDuplicateStatus.ACTIVE_DUPLICATE;
    } else if (existingRecords.some((r) => r.recordStatus === 'HISTORICAL_REPURCHASE')) {
      disposition = ImeiDuplicateStatus.LEGITIMATE_MULTI_RECORD;
    } else if (existingRecords.length > 0) {
      disposition = ImeiDuplicateStatus.HISTORICAL_VOIDED;
    }

    return {
      ...luhnResult,
      disposition,
      matchedRecordsCount: existingRecords.length,
      matchedTransactions: existingRecords.flatMap((r) =>
        r.device.purchaseItems.map((pi) => ({
          transactionNumber: pi.purchase.transactionNumber,
          purchaseStatus: pi.purchase.status,
          recordStatus: r.recordStatus,
          brand: r.device.brand.name,
          model: r.device.model.name,
        })),
      ),
    };
  }
}
