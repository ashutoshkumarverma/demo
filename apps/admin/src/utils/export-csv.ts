import { API_ROUTES, type ReportDatasetType, type ReportDatePreset, type ReportExportFormat } from '@masq/api-contracts';

export type CsvExportType =
  | 'purchases'
  | 'devices'
  | 'imeis'
  | 'sellers'
  | 'challans'
  | 'receipts'
  | 'audit-logs';

export interface ReportExportFilterParams {
  preset?: ReportDatePreset;
  dateFrom?: string;
  dateTo?: string;
  sellerId?: string;
  partyId?: string;
  brandId?: string;
  modelId?: string;
  employeeId?: string;
  status?: string;
  search?: string;
}

export async function downloadAuthorizedReport(
  authFetchBlob: (url: string) => Promise<string | null>,
  type: ReportDatasetType,
  format: ReportExportFormat,
  filters?: ReportExportFilterParams,
): Promise<boolean> {
  const params = new URLSearchParams({ type, format });
  if (filters?.preset && filters.preset !== 'all') params.set('preset', filters.preset);
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  if (filters?.status) params.set('status', filters.status);
  if (filters?.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters?.dateTo) params.set('dateTo', filters.dateTo);
  if (filters?.sellerId) params.set('sellerId', filters.sellerId);
  if (filters?.partyId) params.set('partyId', filters.partyId);
  if (filters?.brandId) params.set('brandId', filters.brandId);
  if (filters?.modelId) params.set('modelId', filters.modelId);
  if (filters?.employeeId) params.set('employeeId', filters.employeeId);

  const rawResult = (await authFetchBlob(`${API_ROUTES.V1.REPORTS_EXPORT}?${params.toString()}`)) as
    | string
    | Blob
    | null;
  if (!rawResult) {
    return false;
  }

  const objectUrl = typeof rawResult === 'string' ? rawResult : URL.createObjectURL(rawResult);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = `masq-trading-${type}-${stamp}.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return true;
}

export async function downloadAuthorizedCsv(
  authFetchBlob: (url: string) => Promise<string | null>,
  type: CsvExportType,
  filters?: {
    search?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
  },
): Promise<boolean> {
  return downloadAuthorizedReport(authFetchBlob, type, 'csv', filters);
}
