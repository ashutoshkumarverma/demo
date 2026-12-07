import { API_ROUTES, type ApiResponse, type CatalogBrandItem, type ImeiCheckResult } from '@masq/api-contracts';

export async function fetchAdminCatalog(): Promise<CatalogBrandItem[]> {
  const response = await fetch(API_ROUTES.V1.CATALOG_BRANDS);
  const payload = (await response.json()) as ApiResponse<CatalogBrandItem[]>;
  if (!response.ok || !payload.success) {
    throw new Error(payload.success ? 'Failed to fetch catalog' : payload.error.message);
  }
  return payload.data;
}

export async function validateAdminImei(imeiNumber: string): Promise<ImeiCheckResult> {
  const response = await fetch(API_ROUTES.V1.IMEI_VALIDATE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imeiNumber }),
  });
  const payload = (await response.json()) as ApiResponse<ImeiCheckResult>;
  if (!response.ok || !payload.success) {
    throw new Error(payload.success ? 'Failed to validate IMEI' : payload.error.message);
  }
  return payload.data;
}
