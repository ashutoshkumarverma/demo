import type { Prisma } from '@prisma/client';
import type { PurchaseStatusType, ReportDatePreset } from '@masq/api-contracts';
import { AppHttpError } from '../../common/api-response.ts';
import { parseDateRange } from '../../common/pagination.ts';
import type { AuthenticatedPrincipal } from '../auth/auth.guard.ts';

export const EXCLUDED_PURCHASE_STATUSES: readonly PurchaseStatusType[] = ['CANCELLED', 'REJECTED', 'VOIDED'];
export const PENDING_PURCHASE_STATUSES: readonly PurchaseStatusType[] = [
  'DRAFT',
  'PENDING_VERIFICATION',
  'PENDING_APPROVAL',
];

const VALID_PURCHASE_STATUSES = new Set<string>([
  'DRAFT',
  'PENDING_VERIFICATION',
  'PENDING_APPROVAL',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
  'VOIDED',
]);

const VALID_PRESETS = new Set<string>([
  'all',
  'today',
  'yesterday',
  'this_week',
  'this_month',
  'last_month',
  'custom',
]);

export interface ResolvedReportFilters {
  preset: ReportDatePreset;
  dateRange?: { gte?: Date; lte?: Date };
  dateFromLabel?: string;
  dateToLabel?: string;
  sellerId?: string;
  partyId?: string;
  brandId?: string;
  modelId?: string;
  employeeId?: string;
  status?: PurchaseStatusType;
  search?: string;
  canReadAll: boolean;
  canReadSensitive: boolean;
}

export function sanitizeSpreadsheetValue(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r\n]/.test(raw) || /^\s+[=+\-@]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

export function csvCell(value: unknown): string {
  const safe = sanitizeSpreadsheetValue(value);
  return `"${safe.replace(/"/g, '""')}"`;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const headLine = headers.map(csvCell).join(',');
  const bodyLines = rows.map((row) => row.map(csvCell).join(','));
  return [headLine, ...bodyLines].join('\r\n');
}

export function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 1) return '***@***';
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  return `${local[0]}***@${domain}`;
}

export function resolvePresetDateRange(
  presetInput: string | undefined,
  query: Record<string, unknown>,
  now: Date = new Date(),
): { preset: ReportDatePreset; dateRange?: { gte?: Date; lte?: Date }; dateFromLabel?: string; dateToLabel?: string } {
  const normalizedPreset = presetInput && VALID_PRESETS.has(presetInput) ? (presetInput as ReportDatePreset) : 'all';

  if (normalizedPreset === 'today') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
    return {
      preset: 'today',
      dateRange: { gte: start, lte: end },
      dateFromLabel: start.toISOString().slice(0, 10),
      dateToLabel: end.toISOString().slice(0, 10),
    };
  }

  if (normalizedPreset === 'yesterday') {
    const y = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 0, 0, 0, 0));
    const yEnd = new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate(), 23, 59, 59, 999));
    return {
      preset: 'yesterday',
      dateRange: { gte: y, lte: yEnd },
      dateFromLabel: y.toISOString().slice(0, 10),
      dateToLabel: yEnd.toISOString().slice(0, 10),
    };
  }

  if (normalizedPreset === 'this_week') {
    // Monday-start UTC week
    const dayOfWeek = now.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diffToMonday, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
    return {
      preset: 'this_week',
      dateRange: { gte: start, lte: end },
      dateFromLabel: start.toISOString().slice(0, 10),
      dateToLabel: end.toISOString().slice(0, 10),
    };
  }

  if (normalizedPreset === 'this_month') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999));
    return {
      preset: 'this_month',
      dateRange: { gte: start, lte: end },
      dateFromLabel: start.toISOString().slice(0, 10),
      dateToLabel: end.toISOString().slice(0, 10),
    };
  }

  if (normalizedPreset === 'last_month') {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59, 999));
    return {
      preset: 'last_month',
      dateRange: { gte: start, lte: end },
      dateFromLabel: start.toISOString().slice(0, 10),
      dateToLabel: end.toISOString().slice(0, 10),
    };
  }

  const customRange = parseDateRange(query);
  if (customRange) {
    return {
      preset: normalizedPreset === 'custom' ? 'custom' : 'custom',
      dateRange: customRange,
      dateFromLabel: customRange.gte?.toISOString().slice(0, 10),
      dateToLabel: customRange.lte?.toISOString().slice(0, 10),
    };
  }

  return { preset: 'all' };
}

export function resolveReportFilterQuery(
  query: Record<string, unknown>,
  principal: AuthenticatedPrincipal,
  now: Date = new Date(),
): ResolvedReportFilters {
  const canReadAll =
    principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('purchases:read_all');
  const canReadSensitive =
    principal.roles.includes('SUPER_ADMIN') || principal.permissions.includes('sellers:sensitive_read');

  const rawEmployeeId = typeof query.employeeId === 'string' && query.employeeId.trim() ? query.employeeId.trim() : undefined;
  if (!canReadAll && rawEmployeeId && rawEmployeeId !== principal.id) {
    throw new AppHttpError(403, 'FORBIDDEN', 'You are only permitted to view reports for your own transactions.');
  }

  const rawPreset = typeof query.preset === 'string' ? query.preset.trim() : undefined;
  const resolvedDates = resolvePresetDateRange(rawPreset, query, now);

  const rawStatus = typeof query.status === 'string' && query.status.trim() ? query.status.trim() : undefined;
  const status = rawStatus && VALID_PURCHASE_STATUSES.has(rawStatus) ? (rawStatus as PurchaseStatusType) : undefined;

  const cleanStr = (val: unknown): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed.slice(0, 120) : undefined;
  };

  return {
    ...resolvedDates,
    sellerId: cleanStr(query.sellerId),
    partyId: cleanStr(query.partyId),
    brandId: cleanStr(query.brandId),
    modelId: cleanStr(query.modelId),
    employeeId: canReadAll ? rawEmployeeId : principal.id,
    status,
    search: cleanStr(query.search),
    canReadAll,
    canReadSensitive,
  };
}

export function buildPurchaseReportWhere(filters: ResolvedReportFilters): Prisma.PurchaseWhereInput {
  const where: Prisma.PurchaseWhereInput = {};

  if (filters.dateRange) {
    where.purchasedAt = filters.dateRange;
  }
  if (filters.sellerId) {
    where.sellerId = filters.sellerId;
  }
  if (filters.partyId) {
    where.partyId = filters.partyId;
  }
  if (filters.employeeId) {
    where.createdByUserId = filters.employeeId;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.brandId || filters.modelId) {
    where.items = {
      some: {
        device: {
          deletedAt: null,
          ...(filters.brandId ? { brandId: filters.brandId } : {}),
          ...(filters.modelId ? { modelId: filters.modelId } : {}),
        },
      },
    };
  }
  if (filters.search) {
    const q = filters.search;
    where.OR = [
      { id: { contains: q } },
      { transactionNumber: { contains: q } },
      { seller: { fullName: { contains: q } } },
      { seller: { sellerCode: { contains: q } } },
      { party: { legalName: { contains: q } } },
      { createdBy: { fullName: { contains: q } } },
      { items: { some: { device: { serialNumber: { contains: q } } } } },
      { items: { some: { device: { model: { name: { contains: q } } } } } },
      { items: { some: { device: { imeis: { some: { imeiNumber: { contains: q } } } } } } },
    ];
  }

  return where;
}

export function describeAppliedFilters(filters: ResolvedReportFilters): string[] {
  const parts: string[] = [];
  parts.push(`Preset: ${filters.preset}`);
  if (filters.dateFromLabel || filters.dateToLabel) {
    parts.push(`Dates: ${filters.dateFromLabel ?? '...'} to ${filters.dateToLabel ?? '...'}`);
  }
  if (filters.status) parts.push(`Status: ${filters.status}`);
  if (filters.brandId) parts.push(`Brand ID: ${filters.brandId}`);
  if (filters.modelId) parts.push(`Model ID: ${filters.modelId}`);
  if (filters.sellerId) parts.push(`Seller ID: ${filters.sellerId}`);
  if (filters.partyId) parts.push(`Party ID: ${filters.partyId}`);
  if (filters.employeeId) parts.push(`Employee Scope: ${filters.canReadAll ? filters.employeeId : 'Own Transactions'}`);
  if (filters.search) parts.push(`Search: ${filters.search}`);
  return parts;
}
