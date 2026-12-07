import { API_ROUTES, type ApiResponse } from '@masq/api-contracts';
import type {
  CatalogBrandItem,
  ImeiCheckResult,
  MobileProcurementRepository,
} from '../domain/imei-validator.ts';

export class HttpMobileProcurementRepository implements MobileProcurementRepository {
  async fetchActiveCatalog(): Promise<CatalogBrandItem[]> {
    const response = await fetch(API_ROUTES.V1.CATALOG_BRANDS, {
      headers: { Accept: 'application/json' },
    });
    const payload = (await response.json()) as ApiResponse<CatalogBrandItem[]>;
    if (!response.ok || !payload.success) {
      throw new Error(payload.success ? 'Failed to load catalog.' : payload.error.message);
    }
    return payload.data;
  }

  async checkImei(imeiNumber: string): Promise<ImeiCheckResult> {
    const response = await fetch(API_ROUTES.V1.IMEI_VALIDATE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ imeiNumber }),
    });
    const payload = (await response.json()) as ApiResponse<ImeiCheckResult>;
    if (!response.ok || !payload.success) {
      throw new Error(payload.success ? 'IMEI validation failed.' : payload.error.message);
    }
    return payload.data;
  }
}
