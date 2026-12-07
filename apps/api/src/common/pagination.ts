import type { PaginationMeta } from '@masq/api-contracts';

export interface ParsedListQuery {
  page: number;
  limit: number;
  skip: number;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  search?: string;
}

export function parseListQuery(
  query: Record<string, unknown>,
  allowedSortFields: readonly string[],
  defaultSortField = 'createdAt',
): ParsedListQuery {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 20;
  const skip = (page - 1) * limit;

  const requestedSort = typeof query.sortBy === 'string' ? query.sortBy : defaultSortField;
  const sortBy = allowedSortFields.includes(requestedSort) ? requestedSort : defaultSortField;
  const sortOrder: 'asc' | 'desc' = query.sortOrder === 'asc' ? 'asc' : 'desc';

  const rawSearch = typeof query.search === 'string' ? query.search.trim() : '';
  const search = rawSearch.length > 0 ? rawSearch.slice(0, 120) : undefined;

  return { page, limit, skip, sortBy, sortOrder, search };
}

export function parseDateRange(query: Record<string, unknown>): { gte?: Date; lte?: Date } | undefined {
  const rawFrom = typeof query.dateFrom === 'string' ? query.dateFrom.trim() : '';
  const rawTo = typeof query.dateTo === 'string' ? query.dateTo.trim() : '';

  let gte: Date | undefined;
  let lte: Date | undefined;

  if (rawFrom) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(rawFrom) ? new Date(`${rawFrom}T00:00:00.000Z`) : new Date(rawFrom);
    if (!Number.isNaN(d.getTime())) gte = d;
  }

  if (rawTo) {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(rawTo) ? new Date(`${rawTo}T23:59:59.999Z`) : new Date(rawTo);
    if (!Number.isNaN(d.getTime())) lte = d;
  }

  if (!gte && !lte) return undefined;
  return { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };
}

export function buildPaginationMeta(page: number, limit: number, totalItems: number): PaginationMeta {
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}
