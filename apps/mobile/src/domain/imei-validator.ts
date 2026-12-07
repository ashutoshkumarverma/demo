import { ImeiDuplicateStatus, validateImeiLuhn, type ImeiValidationResult } from '@masq/shared-types';
import type { CatalogBrandItem, CatalogModelItem, ImeiCheckResult } from '@masq/api-contracts';

export type { CatalogBrandItem, CatalogModelItem, ImeiCheckResult };

export interface MobileProcurementRepository {
  fetchActiveCatalog(): Promise<CatalogBrandItem[]>;
  checkImei(imeiNumber: string): Promise<ImeiCheckResult>;
}

export class CheckImeiUseCase {
  constructor(private readonly repository: MobileProcurementRepository) {}

  validateFormatLocally(imeiNumber: string): ImeiValidationResult {
    return validateImeiLuhn(imeiNumber);
  }

  async execute(imeiNumber: string): Promise<ImeiCheckResult> {
    const localValidation = this.validateFormatLocally(imeiNumber);
    if (!localValidation.isFormatValid) {
      return {
        ...localValidation,
        disposition: ImeiDuplicateStatus.CLEAR,
        matchedRecordsCount: 0,
        matchedTransactions: [],
      };
    }
    return this.repository.checkImei(localValidation.normalized);
  }
}
