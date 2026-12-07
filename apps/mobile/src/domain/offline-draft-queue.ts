import {
  API_ROUTES,
  type ApiResponse,
  type ConditionGradeType,
  type DeviceImageSlotType,
  type PaymentMethodType,
  type PurchaseDetailDto,
  type UploadedDocumentResult,
} from '@masq/api-contracts';

const STORAGE_KEY = 'masq_mobile_offline_drafts_v1';

export interface OfflineQueuedPhoto {
  slot: DeviceImageSlotType;
  fileName: string;
  mimeType: string;
  uploadedFileId?: string;
  contentUrl?: string;
  localBase64?: string;
}

export interface OfflineQueuedDevice {
  brandId: string;
  modelId: string;
  brandName: string;
  modelName: string;
  color?: string;
  serialNumber?: string;
  conditionGrade: ConditionGradeType;
  functionalChecks: {
    screenOk: boolean;
    batteryOk: boolean;
    cameraOk: boolean;
    accountLockCleared: boolean;
  };
  imei1: string;
  imei2?: string;
  agreedUnitPrice: number;
  imeiOverrideReason?: string;
  photos: OfflineQueuedPhoto[];
}

export interface OfflineQueuedDraft {
  localQueueId: string;
  idempotencyKey: string;
  sellerId: string;
  sellerName: string;
  paymentMethod: PaymentMethodType;
  paymentReference?: string;
  adjustmentAmount: number;
  adjustmentReason?: string;
  remarks?: string;
  declarationConfirmed: boolean;
  termsAccepted: boolean;
  sellerReviewedCompleteText: boolean;
  acceptedByName: string;
  employeeConfirmationNote?: string;
  sellerSignatureBase64?: string;
  submitMode: 'SAVE_DRAFT' | 'SUBMIT';
  devices: OfflineQueuedDevice[];
  totalAmount: number;
  createdAtIso: string;
  /** Strictly enforced invariant: offline drafts NEVER represent completed purchases */
  status: 'OFFLINE_QUEUED_NOT_SUBMITTED';
  isCompletedPurchase: false;
  displayLabel: 'OFFLINE QUEUED · NOT COMPLETED';
  lastSyncError?: string;
}

let inMemoryFallback: OfflineQueuedDraft[] = [];

export function createOfflineQueuedDraft(
  input: Omit<
    OfflineQueuedDraft,
    'localQueueId' | 'createdAtIso' | 'status' | 'isCompletedPurchase' | 'displayLabel'
  > & { localQueueId?: string },
): OfflineQueuedDraft {
  return {
    ...input,
    localQueueId: input.localQueueId ?? `off_${crypto.randomUUID()}`,
    createdAtIso: new Date().toISOString(),
    status: 'OFFLINE_QUEUED_NOT_SUBMITTED',
    isCompletedPurchase: false,
    displayLabel: 'OFFLINE QUEUED · NOT COMPLETED',
  };
}

export function loadOfflineDrafts(): OfflineQueuedDraft[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown[];
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item) => {
        const rec = item as OfflineQueuedDraft;
        return {
          ...rec,
          status: 'OFFLINE_QUEUED_NOT_SUBMITTED',
          isCompletedPurchase: false,
          displayLabel: 'OFFLINE QUEUED · NOT COMPLETED',
        };
      });
    }
  } catch {
    // Ignore storage read errors and fall back to memory store.
  }
  return inMemoryFallback;
}

function saveOfflineDrafts(drafts: OfflineQueuedDraft[]): OfflineQueuedDraft[] {
  const sanitized: OfflineQueuedDraft[] = drafts.map((d) => ({
    ...d,
    status: 'OFFLINE_QUEUED_NOT_SUBMITTED',
    isCompletedPurchase: false,
    displayLabel: 'OFFLINE QUEUED · NOT COMPLETED',
  }));
  inMemoryFallback = sanitized;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    }
  } catch {
    // Ignore storage quota errors in fallback mode.
  }
  return sanitized;
}

export function enqueueOfflineDraft(draft: OfflineQueuedDraft): OfflineQueuedDraft[] {
  const current = loadOfflineDrafts().filter((d) => d.localQueueId !== draft.localQueueId);
  return saveOfflineDrafts([draft, ...current]);
}

export function removeOfflineDraft(localQueueId: string): OfflineQueuedDraft[] {
  const current = loadOfflineDrafts().filter((d) => d.localQueueId !== localQueueId);
  return saveOfflineDrafts(current);
}

export function clearOfflineDraftsForTest(): void {
  saveOfflineDrafts([]);
}

export type AuthFetchFn = <T>(url: string, init?: RequestInit) => Promise<ApiResponse<T>>;

export async function syncOfflineDrafts(authFetch: AuthFetchFn): Promise<{
  syncedCount: number;
  failedCount: number;
  remaining: OfflineQueuedDraft[];
  syncedTransactions: PurchaseDetailDto[];
}> {
  const drafts = loadOfflineDrafts();
  if (drafts.length === 0) {
    return { syncedCount: 0, failedCount: 0, remaining: [], syncedTransactions: [] };
  }

  const remaining: OfflineQueuedDraft[] = [];
  const syncedTransactions: PurchaseDetailDto[] = [];

  for (const draft of drafts) {
    try {
      const resolvedDevices = [];
      for (const dev of draft.devices) {
        const images: Array<{ fileId: string; slot: DeviceImageSlotType }> = [];
        for (const photo of dev.photos) {
          if (photo.uploadedFileId) {
            images.push({ fileId: photo.uploadedFileId, slot: photo.slot });
          } else if (photo.localBase64) {
            const up = await authFetch<UploadedDocumentResult>(API_ROUTES.V1.DOCUMENTS_UPLOAD, {
              method: 'POST',
              body: JSON.stringify({
                category: 'DEVICE_IMAGE',
                fileName: photo.fileName,
                mimeType: photo.mimeType,
                base64Data: photo.localBase64,
              }),
            });
            if (!up.success) {
              throw new Error(up.error.message);
            }
            images.push({ fileId: up.data.id, slot: photo.slot });
          }
        }

        resolvedDevices.push({
          brandId: dev.brandId,
          modelId: dev.modelId,
          color: dev.color || undefined,
          serialNumber: dev.serialNumber || undefined,
          conditionGrade: dev.conditionGrade,
          functionalChecks: dev.functionalChecks,
          imei1: dev.imei1,
          imei2: dev.imei2 || undefined,
          agreedUnitPrice: dev.agreedUnitPrice,
          imeiOverrideReason: dev.imeiOverrideReason || undefined,
          images,
        });
      }

      const res = await authFetch<PurchaseDetailDto>(API_ROUTES.V1.PURCHASES, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: draft.idempotencyKey,
          sellerId: draft.sellerId,
          paymentMethod: draft.paymentMethod,
          paymentReference: draft.paymentReference || undefined,
          adjustmentAmount: draft.adjustmentAmount,
          adjustmentReason: draft.adjustmentReason || undefined,
          remarks: draft.remarks || undefined,
          declarationConfirmed: draft.declarationConfirmed,
          termsAccepted: draft.termsAccepted,
          sellerReviewedCompleteText: draft.sellerReviewedCompleteText,
          acceptanceMode: draft.sellerReviewedCompleteText ? undefined : 'EMPLOYEE_CHECKBOX_ONLY',
          acceptedByName: draft.acceptedByName,
          employeeConfirmationNote: draft.employeeConfirmationNote || undefined,
          sellerSignatureBase64: draft.sellerSignatureBase64 || undefined,
          submitMode: draft.submitMode,
          devices: resolvedDevices,
        }),
      });

      if (!res.success) {
        remaining.push({
          ...draft,
          lastSyncError: res.error.message,
        });
      } else {
        syncedTransactions.push(res.data);
      }
    } catch (err: unknown) {
      remaining.push({
        ...draft,
        lastSyncError: err instanceof Error ? err.message : 'Network error during sync.',
      });
    }
  }

  saveOfflineDrafts(remaining);
  return {
    syncedCount: syncedTransactions.length,
    failedCount: remaining.length,
    remaining,
    syncedTransactions,
  };
}
