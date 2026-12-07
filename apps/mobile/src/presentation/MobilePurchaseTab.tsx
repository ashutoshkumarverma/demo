import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import {
  API_ROUTES,
  type CatalogBrandItem,
  type ConditionGradeType,
  type DeviceImageSlotType,
  type ImeiCheckResult,
  type PaymentMethodType,
  type PurchaseDetailDto,
  type PurchaseReceiptRecordDto,
  type PurchaseSummaryRow,
  type SellerSummaryRow,
  type TermsVersionDto,
  type UploadedDocumentResult,
} from '@masq/api-contracts';
import { validateImeiLuhn } from '@masq/shared-types';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  FileCheck2,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  WifiOff,
  X,
} from 'lucide-react';
import { GenerateChallanModal } from '../../../../src/components/GenerateChallanModal.tsx';
import { ProtectedDocumentImage } from '../../../../src/components/ProtectedDocumentImage.tsx';
import { ReceiptActionsBar } from '../../../../src/components/ReceiptActionsBar.tsx';
import { SignaturePad } from '../../../../src/components/SignaturePad.tsx';
import { useEnterpriseAuth } from '../../../../src/contexts/EnterpriseAuthContext.tsx';
import { compressDevicePhoto, extractImeiCandidatesFromOcr } from '../domain/image-compressor.ts';
import {
  createOfflineQueuedDraft,
  enqueueOfflineDraft,
  removeOfflineDraft,
  type OfflineQueuedDraft,
  type OfflineQueuedPhoto,
} from '../domain/offline-draft-queue.ts';

const WIZARD_STEP_TITLES = [
  'Seller Selection',
  'Seller Reg / KYC',
  'Device Details',
  'IMEI Scanning',
  'Product Photos',
  'Purchase Amount',
  'Terms & Acceptance',
  'Review',
  'Submission',
  'Receipt',
] as const;

interface DraftDeviceForm {
  key: string;
  brandId: string;
  modelId: string;
  color: string;
  serialNumber: string;
  conditionGrade: ConditionGradeType;
  imei1: string;
  imei2: string;
  agreedUnitPrice: string;
  imeiOverrideReason: string;
  functionalChecks: {
    screenOk: boolean;
    batteryOk: boolean;
    cameraOk: boolean;
    accountLockCleared: boolean;
  };
  images: OfflineQueuedPhoto[];
}

function createEmptyDevice(catalog: CatalogBrandItem[]): DraftDeviceForm {
  const firstBrand = catalog[0];
  const firstModel = firstBrand?.models[0];
  return {
    key: crypto.randomUUID(),
    brandId: firstBrand?.id ?? '',
    modelId: firstModel?.id ?? '',
    color: '',
    serialNumber: '',
    conditionGrade: 'GRADE_B_GOOD',
    imei1: '',
    imei2: '',
    agreedUnitPrice: '',
    imeiOverrideReason: '',
    functionalChecks: {
      screenOk: true,
      batteryOk: true,
      cameraOk: true,
      accountLockCleared: true,
    },
    images: [],
  };
}

export function MobilePurchaseTab({
  catalog,
  sellers,
  offlineDrafts,
  syncingOffline,
  compressionQuality = 78,
  initialMode = 'list',
  preselectedSellerId,
  selectedPurchaseId,
  onNeedNewSeller,
  onOpenSellerKyc,
  onOfflineDraftsChanged,
  onSyncOfflineNow,
  onTransactionChanged,
}: {
  catalog: CatalogBrandItem[];
  sellers: SellerSummaryRow[];
  offlineDrafts: OfflineQueuedDraft[];
  syncingOffline: boolean;
  compressionQuality?: number;
  initialMode?: 'list' | 'new';
  preselectedSellerId?: string;
  selectedPurchaseId?: string | null;
  onNeedNewSeller: () => void;
  onOpenSellerKyc: (sellerId: string) => void;
  onOfflineDraftsChanged: (next: OfflineQueuedDraft[]) => void;
  onSyncOfflineNow: () => Promise<void>;
  onTransactionChanged?: () => void;
}) {
  const { authFetch, hasPermission } = useEnterpriseAuth();
  const canCreate = hasPermission('purchases:create');
  const canAdjust = hasPermission('purchases:adjust');
  const canCreateChallan = hasPermission('challans:manage');

  const [viewMode, setViewMode] = useState<'list' | 'new' | 'detail'>(initialMode);
  const [wizardStep, setWizardStep] = useState<number>(1);
  const [purchases, setPurchases] = useState<PurchaseSummaryRow[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<PurchaseDetailDto | null>(null);
  const [issuedReceipt, setIssuedReceipt] = useState<PurchaseReceiptRecordDto | null>(null);
  const [activeTerms, setActiveTerms] = useState<TermsVersionDto | null>(null);
  const [queuedConfirmation, setQueuedConfirmation] = useState<OfflineQueuedDraft | null>(null);

  const [idempotencyKey, setIdempotencyKey] = useState(() => `pur_${crypto.randomUUID()}`);
  const [sellerId, setSellerId] = useState(preselectedSellerId ?? '');
  const [devices, setDevices] = useState<DraftDeviceForm[]>(() => [createEmptyDevice(catalog)]);
  const [photoSlots, setPhotoSlots] = useState<Record<string, DeviceImageSlotType>>({});
  const [previewPhoto, setPreviewPhoto] = useState<OfflineQueuedPhoto | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('CASH');
  const [paymentReference, setPaymentReference] = useState('');
  const [adjustmentAmount, setAdjustmentAmount] = useState('0');
  const [adjustmentReason, setAdjustmentReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [declarationConfirmed, setDeclarationConfirmed] = useState(false);
  const [sellerReviewedCompleteText, setSellerReviewedCompleteText] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [acceptedByName, setAcceptedByName] = useState('');
  const [sellerSignatureBase64, setSellerSignatureBase64] = useState<string | null>(null);
  const [employeeWitnessNote, setEmployeeWitnessNote] = useState('');

  // IMEI OCR / Scanner modal state
  const [scannerDeviceKey, setScannerDeviceKey] = useState<string | null>(null);
  const [ocrSampleText, setOcrSampleText] = useState('');
  const [ocrCandidates, setOcrCandidates] = useState<string[]>([]);
  const [imeiServerChecks, setImeiServerChecks] = useState<Record<string, ImeiCheckResult>>({});

  // Challan modal state
  const [challanTargetPurchase, setChallanTargetPurchase] = useState<PurchaseDetailDto | null>(null);

  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPurchases = useCallback(async () => {
    const params = new URLSearchParams({ limit: '25' });
    if (searchQuery.trim()) params.set('search', searchQuery.trim());
    if (statusFilter) params.set('status', statusFilter);

    const [listRes, termsRes] = await Promise.all([
      authFetch<PurchaseSummaryRow[]>(`${API_ROUTES.V1.PURCHASES}?${params.toString()}`),
      authFetch<TermsVersionDto>(API_ROUTES.V1.PURCHASES_ACTIVE_TERMS),
    ]);
    if (listRes.success) setPurchases(listRes.data);
    if (termsRes.success) setActiveTerms(termsRes.data);
  }, [authFetch, searchQuery, statusFilter]);

  useEffect(() => {
    void loadPurchases();
  }, [loadPurchases]);

  useEffect(() => {
    if (initialMode === 'new' && canCreate) {
      setViewMode('new');
      setWizardStep(1);
    }
  }, [initialMode, canCreate]);

  useEffect(() => {
    if (preselectedSellerId) {
      setSellerId(preselectedSellerId);
    }
  }, [preselectedSellerId]);

  const openPurchaseDetail = useCallback(
    async (id: string) => {
      setError(null);
      const res = await authFetch<PurchaseDetailDto>(`${API_ROUTES.V1.PURCHASES}/${id}`);
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setSelectedDetail(res.data);
      setViewMode('detail');
    },
    [authFetch],
  );

  useEffect(() => {
    if (selectedPurchaseId) {
      void openPurchaseDetail(selectedPurchaseId);
    }
  }, [selectedPurchaseId, openPurchaseDetail]);

  useEffect(() => {
    if (catalog.length > 0 && devices.length === 1 && !devices[0].brandId) {
      setDevices([createEmptyDevice(catalog)]);
    }
  }, [catalog, devices]);

  const selectedSeller = sellers.find((s) => s.id === sellerId) ?? null;

  useEffect(() => {
    if (selectedSeller && !acceptedByName) {
      setAcceptedByName(selectedSeller.fullName);
    }
  }, [acceptedByName, selectedSeller]);

  const subtotal = devices.reduce((sum, d) => sum + (Number(d.agreedUnitPrice) || 0), 0);
  const adjNum = canAdjust ? Number(adjustmentAmount) || 0 : 0;
  const totalAmount = subtotal + adjNum;

  function resetWizardState() {
    setIdempotencyKey(`pur_${crypto.randomUUID()}`);
    setDevices([createEmptyDevice(catalog)]);
    setPaymentMethod('CASH');
    setPaymentReference('');
    setAdjustmentAmount('0');
    setAdjustmentReason('');
    setRemarks('');
    setDeclarationConfirmed(false);
    setSellerReviewedCompleteText(false);
    setTermsAccepted(false);
    setSellerSignatureBase64(null);
    setEmployeeWitnessNote('');
    setQueuedConfirmation(null);
    setIssuedReceipt(null);
    setSelectedDetail(null);
    setWizardStep(1);
  }

  function validateStep(step: number): string | null {
    switch (step) {
      case 1:
        if (!sellerId) return 'Select an existing seller or register a new seller before continuing.';
        return null;
      case 3:
        if (devices.length === 0) return 'Add at least one mobile device before continuing.';
        for (const d of devices) {
          if (!d.brandId || !d.modelId) return 'Select brand and model for every device.';
        }
        return null;
      case 4:
        for (const d of devices) {
          const check = validateImeiLuhn(d.imei1);
          if (!check.isFormatValid || !check.isLuhnValid) {
            return check.error ?? 'Enter a valid 15-digit Luhn IMEI-1 for every device.';
          }
        }
        return null;
      case 6:
        for (const d of devices) {
          if (!d.agreedUnitPrice || Number(d.agreedUnitPrice) <= 0) {
            return 'Enter a valid purchase amount (INR) for every device.';
          }
        }
        return null;
      case 7:
        if (!sellerReviewedCompleteText || !termsAccepted) {
          return 'Seller must review and explicitly accept the complete agreement.';
        }
        if (activeTerms?.requiresSellerSignature && !sellerSignatureBase64) {
          return 'Capture the seller handwritten digital signature before proceeding.';
        }
        return null;
      case 8:
        if (!declarationConfirmed) {
          return 'Confirm the employee declaration before continuing to submission.';
        }
        return null;
      default:
        return null;
    }
  }

  function handleNextStep() {
    const err = validateStep(wizardStep);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setWizardStep((prev) => Math.min(10, prev + 1));
  }

  async function handlePhotoCapture(deviceKey: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const slot = photoSlots[deviceKey] ?? 'FRONT_SCREEN';
    setError(null);
    setUploadingKey(deviceKey);

    try {
      const compressed = await compressDevicePhoto(file, { quality: compressionQuality });
      let queuedPhoto: OfflineQueuedPhoto = {
        slot,
        fileName: compressed.fileName,
        mimeType: compressed.mimeType,
        localBase64: compressed.base64Data,
      };

      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          const res = await authFetch<UploadedDocumentResult>(API_ROUTES.V1.DOCUMENTS_UPLOAD, {
            method: 'POST',
            body: JSON.stringify({
              category: 'DEVICE_IMAGE',
              fileName: compressed.fileName,
              mimeType: compressed.mimeType,
              base64Data: compressed.base64Data,
            }),
          });
          if (res.success) {
            queuedPhoto = {
              slot,
              fileName: res.data.originalName,
              mimeType: compressed.mimeType,
              uploadedFileId: res.data.id,
              contentUrl: res.data.contentUrl,
              localBase64: compressed.base64Data,
            };
          }
        } catch {
          // Offline or temporary network loss — retain compressed localBase64 for queue sync.
        }
      }

      setDevices((prev) =>
        prev.map((d) => (d.key === deviceKey ? { ...d, images: [...d.images, queuedPhoto] } : d)),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to process photograph.');
    } finally {
      setUploadingKey(null);
    }
  }

  async function handleServerImeiCheck(deviceKey: string, imeiValue: string) {
    const local = validateImeiLuhn(imeiValue);
    if (!local.isFormatValid || !local.isLuhnValid) {
      setError(local.error ?? 'Invalid IMEI format.');
      return;
    }
    setError(null);
    try {
      const res = await authFetch<ImeiCheckResult>(API_ROUTES.V1.IMEI_VALIDATE, {
        method: 'POST',
        body: JSON.stringify({ imeiNumber: local.normalized }),
      });
      if (res.success) {
        setImeiServerChecks((prev) => ({ ...prev, [deviceKey]: res.data }));
      }
    } catch {
      setNotice('Offline mode: local Luhn check passed; server duplicate check will run on sync.');
    }
  }

  function queueCurrentPurchaseOffline(submitMode: 'SAVE_DRAFT' | 'SUBMIT') {
    const draft = createOfflineQueuedDraft({
      idempotencyKey,
      sellerId,
      sellerName: selectedSeller?.fullName ?? 'Selected Seller',
      paymentMethod,
      paymentReference: paymentReference.trim() || undefined,
      adjustmentAmount: adjNum,
      adjustmentReason: adjustmentReason.trim() || undefined,
      remarks: remarks.trim() || undefined,
      declarationConfirmed,
      termsAccepted,
      sellerReviewedCompleteText,
      acceptedByName: acceptedByName.trim() || selectedSeller?.fullName || 'Seller',
      employeeConfirmationNote: employeeWitnessNote.trim() || undefined,
      sellerSignatureBase64: sellerSignatureBase64 || undefined,
      submitMode,
      totalAmount,
      devices: devices.map((d) => {
        const brandObj = catalog.find((b) => b.id === d.brandId);
        const modelObj = brandObj?.models.find((m) => m.id === d.modelId);
        return {
          brandId: d.brandId,
          modelId: d.modelId,
          brandName: brandObj?.name ?? 'Brand',
          modelName: modelObj?.name ?? 'Model',
          color: d.color.trim() || undefined,
          serialNumber: d.serialNumber.trim() || undefined,
          conditionGrade: d.conditionGrade,
          functionalChecks: d.functionalChecks,
          imei1: d.imei1,
          imei2: d.imei2.trim() || undefined,
          agreedUnitPrice: Number(d.agreedUnitPrice) || 0,
          imeiOverrideReason: d.imeiOverrideReason.trim() || undefined,
          photos: d.images,
        };
      }),
    });

    const updatedQueue = enqueueOfflineDraft(draft);
    onOfflineDraftsChanged(updatedQueue);
    setQueuedConfirmation(draft);
    setNotice('Offline draft queued locally (OFFLINE QUEUED · NOT COMPLETED). Sync when online.');
  }

  async function handleSubmitTransaction(submitMode: 'SAVE_DRAFT' | 'SUBMIT') {
    if (!sellerId) {
      setError('Select an existing seller first.');
      return;
    }
    setError(null);
    setNotice(null);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueCurrentPurchaseOffline(submitMode);
      return;
    }

    setSubmitting(true);
    try {
      const preparedDevices = [];
      for (const dev of devices) {
        const uploadedImages: Array<{ fileId: string; slot: DeviceImageSlotType }> = [];
        for (const img of dev.images) {
          if (img.uploadedFileId) {
            uploadedImages.push({ fileId: img.uploadedFileId, slot: img.slot });
          } else if (img.localBase64) {
            const up = await authFetch<UploadedDocumentResult>(API_ROUTES.V1.DOCUMENTS_UPLOAD, {
              method: 'POST',
              body: JSON.stringify({
                category: 'DEVICE_IMAGE',
                fileName: img.fileName,
                mimeType: img.mimeType,
                base64Data: img.localBase64,
              }),
            });
            if (!up.success) {
              throw new Error(up.error.message);
            }
            uploadedImages.push({ fileId: up.data.id, slot: img.slot });
          }
        }
        preparedDevices.push({
          brandId: dev.brandId,
          modelId: dev.modelId,
          color: dev.color.trim() || undefined,
          serialNumber: dev.serialNumber.trim() || undefined,
          conditionGrade: dev.conditionGrade,
          functionalChecks: dev.functionalChecks,
          imei1: dev.imei1,
          imei2: dev.imei2.trim() || undefined,
          agreedUnitPrice: Number(dev.agreedUnitPrice) || 0,
          imeiOverrideReason: dev.imeiOverrideReason.trim() || undefined,
          images: uploadedImages,
        });
      }

      const res = await authFetch<PurchaseDetailDto>(API_ROUTES.V1.PURCHASES, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey,
          sellerId,
          paymentMethod,
          paymentReference: paymentReference.trim() || undefined,
          ...(canAdjust
            ? {
                adjustmentAmount: adjNum,
                adjustmentReason: adjustmentReason.trim() || undefined,
              }
            : {}),
          remarks: remarks.trim() || undefined,
          declarationConfirmed,
          termsAccepted,
          sellerReviewedCompleteText,
          acceptanceMode: sellerReviewedCompleteText ? undefined : 'EMPLOYEE_CHECKBOX_ONLY',
          acceptedByName: acceptedByName.trim() || selectedSeller?.fullName,
          employeeConfirmationNote: employeeWitnessNote.trim() || undefined,
          sellerSignatureBase64: sellerSignatureBase64 || undefined,
          submitMode,
          devices: preparedDevices,
        }),
      });

      if (!res.success) {
        setError(res.error.message);
        return;
      }

      setSelectedDetail(res.data);
      setNotice(`Purchase ${res.data.transactionNumber} saved (${res.data.status}).`);
      if (res.data.status === 'COMPLETED') {
        const recRes = await authFetch<PurchaseReceiptRecordDto>(
          `${API_ROUTES.V1.PURCHASES}/${res.data.id}/receipts`,
          { method: 'POST' },
        );
        if (recRes.success) {
          setIssuedReceipt(recRes.data);
        }
      }
      setWizardStep(10);
      await loadPurchases();
      onTransactionChanged?.();
    } catch {
      queueCurrentPurchaseOffline(submitMode);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setViewMode('list')}
          className={`flex-1 min-h-[40px] rounded-lg border text-xs font-semibold cursor-pointer ${
            viewMode === 'list' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
          }`}
        >
          History & Queue ({purchases.length})
        </button>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setNotice(null);
              resetWizardState();
              setViewMode('new');
            }}
            className={`flex-1 min-h-[40px] rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              viewMode === 'new' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New 10-Step Purchase</span>
          </button>
        )}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">{notice}</div>
      )}

      {viewMode === 'list' && (
        <div className="space-y-4">
          {offlineDrafts.length > 0 && (
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <WifiOff className="h-4 w-4 text-amber-800" />
                  <p className="text-xs font-bold text-amber-950">
                    Offline Queue ({offlineDrafts.length}) · Not Completed
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncingOffline}
                  onClick={() => void onSyncOfflineNow()}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${syncingOffline ? 'animate-spin' : ''}`} />
                  <span>{syncingOffline ? 'Syncing...' : 'Sync All Now'}</span>
                </button>
              </div>
              {offlineDrafts.map((d) => (
                <div
                  key={d.localQueueId}
                  className="rounded-lg border border-amber-200 bg-white p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{d.sellerName}</span>
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                      {d.displayLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-600">
                    <span>
                      {d.devices.length} device(s) · INR {d.totalAmount.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOfflineDraftsChanged(removeOfflineDraft(d.localQueueId))}
                      className="text-red-700 font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                  {d.lastSyncError && <p className="text-[11px] text-red-700">{d.lastSyncError}</p>}
                </div>
              ))}
            </section>
          )}

          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search transaction # or seller..."
                className="w-full min-h-[40px] rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-2 text-xs"
            >
              <option value="">All Status</option>
              <option value="COMPLETED">Completed</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="PENDING_VERIFICATION">Pending KYC</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>

          <div className="space-y-2">
            {purchases.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-500">
                <ShoppingBag className="h-5 w-5 mx-auto mb-1.5 text-slate-400" />
                No server transactions found.
              </div>
            ) : (
              purchases.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void openPurchaseDetail(p.id)}
                  className="w-full text-left rounded-xl border border-slate-200 bg-white p-3.5 hover:border-slate-400 cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-slate-900">{p.transactionNumber}</span>
                    <span
                      className={`text-xs font-semibold ${
                        p.status === 'COMPLETED'
                          ? 'text-emerald-700'
                          : p.status === 'REJECTED' || p.status === 'VOIDED' || p.status === 'CANCELLED'
                            ? 'text-red-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      {p.sellerName} · {p.deviceCount} device(s)
                    </span>
                    <span className="font-mono font-bold tabular-nums text-slate-900">INR {p.totalAmount}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {viewMode === 'new' && canCreate && (
        <div className="space-y-4">
          {/* 10-Step Progress Header */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                Step {wizardStep} of 10
              </span>
              <span className="text-xs font-bold text-slate-900">{WIZARD_STEP_TITLES[wizardStep - 1]}</span>
            </div>
            <div className="grid grid-cols-10 gap-1">
              {WIZARD_STEP_TITLES.map((label, idx) => {
                const num = idx + 1;
                const active = num === wizardStep;
                const done = num < wizardStep;
                return (
                  <button
                    key={label}
                    type="button"
                    title={label}
                    onClick={() => {
                      if (num < wizardStep) setWizardStep(num);
                    }}
                    className={`h-2 rounded-full transition ${
                      active ? 'bg-amber-600' : done ? 'bg-slate-900 cursor-pointer' : 'bg-slate-200'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Step 1: Seller Selection */}
          {wizardStep === 1 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">1. Select Seller</h3>
                <button
                  type="button"
                  onClick={onNeedNewSeller}
                  className="text-xs font-semibold text-amber-700 hover:underline cursor-pointer"
                >
                  + Register New Seller
                </button>
              </div>
              <select
                value={sellerId}
                onChange={(e) => setSellerId(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Choose registered seller...</option>
                {sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.sellerCode}) · KYC: {s.latestVerificationStatus}
                  </option>
                ))}
              </select>
            </section>
          )}

          {/* Step 2: Seller Registration / Verification */}
          {wizardStep === 2 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                2. Seller Verification Check
              </h3>
              {selectedSeller ? (
                <div className="space-y-2 text-xs">
                  <p className="text-sm font-bold text-slate-900">{selectedSeller.fullName}</p>
                  <p className="font-mono text-slate-600">
                    {selectedSeller.sellerCode} · {selectedSeller.primaryPhone}
                  </p>
                  <p>
                    KYC Status:{' '}
                    <span
                      className={`font-bold ${
                        selectedSeller.latestVerificationStatus === 'VERIFIED' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {selectedSeller.latestVerificationStatus}
                    </span>
                  </p>
                  {selectedSeller.latestVerificationStatus !== 'VERIFIED' && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-950 space-y-2">
                      <p>Seller KYC is not verified yet. You may verify now or continue (transaction holds for KYC).</p>
                      <button
                        type="button"
                        onClick={() => onOpenSellerKyc(selectedSeller.id)}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        Open KYC Verification Screen
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Go back to Step 1 and select a seller.</p>
              )}
            </section>
          )}

          {/* Step 3: Device Details */}
          {wizardStep === 3 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  3. Device Specifications ({devices.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setDevices((prev) => [...prev, createEmptyDevice(catalog)])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Device</span>
                </button>
              </div>
              {devices.map((dev, index) => {
                const selectedBrand = catalog.find((b) => b.id === dev.brandId) ?? catalog[0];
                const models = selectedBrand?.models ?? [];
                return (
                  <div key={dev.key} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="text-xs font-bold text-slate-900">Device #{index + 1}</span>
                      {devices.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setDevices((prev) => prev.filter((d) => d.key !== dev.key))}
                          className="text-xs text-red-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={dev.brandId}
                        onChange={(e) => {
                          const nextBrand = catalog.find((b) => b.id === e.target.value);
                          setDevices((prev) =>
                            prev.map((d) =>
                              d.key === dev.key
                                ? { ...d, brandId: e.target.value, modelId: nextBrand?.models[0]?.id ?? '' }
                                : d,
                            ),
                          );
                        }}
                        className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      >
                        {catalog.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={dev.modelId}
                        onChange={(e) =>
                          setDevices((prev) =>
                            prev.map((d) => (d.key === dev.key ? { ...d, modelId: e.target.value } : d)),
                          )
                        }
                        className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                      >
                        {models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.storageSpec})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={dev.color}
                        onChange={(e) =>
                          setDevices((prev) =>
                            prev.map((d) => (d.key === dev.key ? { ...d, color: e.target.value } : d)),
                          )
                        }
                        placeholder="Color"
                        className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs"
                      />
                      <input
                        type="text"
                        value={dev.serialNumber}
                        onChange={(e) =>
                          setDevices((prev) =>
                            prev.map((d) => (d.key === dev.key ? { ...d, serialNumber: e.target.value } : d)),
                          )
                        }
                        placeholder="Serial Number"
                        className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs font-mono"
                      />
                    </div>
                    <select
                      value={dev.conditionGrade}
                      onChange={(e) =>
                        setDevices((prev) =>
                          prev.map((d) =>
                            d.key === dev.key ? { ...d, conditionGrade: e.target.value as ConditionGradeType } : d,
                          ),
                        )
                      }
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="GRADE_A_MINT">Grade A (Mint)</option>
                      <option value="GRADE_B_GOOD">Grade B (Good)</option>
                      <option value="GRADE_C_FAIR">Grade C (Fair)</option>
                      <option value="GRADE_D_DAMAGED">Grade D (Damaged)</option>
                    </select>
                  </div>
                );
              })}
            </section>
          )}

          {/* Step 4: IMEI Scanning & OCR */}
          {wizardStep === 4 && (
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                4. IMEI Scanning & Duplicate Verification
              </h3>
              {devices.map((dev, index) => {
                const imeiCheck = dev.imei1.trim() ? validateImeiLuhn(dev.imei1) : null;
                const serverCheck = imeiServerChecks[dev.key];
                return (
                  <div key={dev.key} className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">Device #{index + 1} IMEI</span>
                      <button
                        type="button"
                        onClick={() => {
                          setScannerDeviceKey(dev.key);
                          setOcrSampleText('');
                          setOcrCandidates([]);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-900 cursor-pointer"
                      >
                        <ScanBarcode className="h-3.5 w-3.5" />
                        <span>Scan / OCR Extractor</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={dev.imei1}
                      onChange={(e) =>
                        setDevices((prev) =>
                          prev.map((d) => (d.key === dev.key ? { ...d, imei1: e.target.value } : d)),
                        )
                      }
                      placeholder="IMEI-1 (15 digits) *"
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs font-mono tabular-nums"
                    />
                    {imeiCheck && (
                      <p className={`text-[11px] ${imeiCheck.isLuhnValid ? 'text-emerald-700' : 'text-red-700'}`}>
                        {imeiCheck.isLuhnValid ? 'Luhn checksum verified' : imeiCheck.error}
                      </p>
                    )}
                    <input
                      type="text"
                      inputMode="numeric"
                      value={dev.imei2}
                      onChange={(e) =>
                        setDevices((prev) =>
                          prev.map((d) => (d.key === dev.key ? { ...d, imei2: e.target.value } : d)),
                        )
                      }
                      placeholder="IMEI-2 (optional dual-SIM)"
                      className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs font-mono tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => void handleServerImeiCheck(dev.key, dev.imei1)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      Verify Against Purchase Records
                    </button>
                    {serverCheck && (
                      <p className="text-[11px] font-semibold text-slate-700">
                        Registry Check: {serverCheck.disposition} ({serverCheck.matchedRecordsCount} prior record(s))
                      </p>
                    )}
                  </div>
                );
              })}
            </section>
          )}

          {/* Step 5: Product Photographs (Compressed + Image Preview) */}
          {wizardStep === 5 && (
            <section className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                5. Product Photographs (Auto-Compressed JPEG)
              </h3>
              {devices.map((dev, idx) => (
                <div key={dev.key} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                  <p className="text-xs font-bold text-slate-900">
                    Device #{idx + 1} · {dev.images.length} photo(s)
                  </p>
                  <div className="flex gap-2">
                    <select
                      value={photoSlots[dev.key] ?? 'FRONT_SCREEN'}
                      onChange={(e) =>
                        setPhotoSlots((prev) => ({
                          ...prev,
                          [dev.key]: e.target.value as DeviceImageSlotType,
                        }))
                      }
                      className="flex-1 min-h-[40px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="FRONT_SCREEN">Front Screen</option>
                      <option value="BACK_PANEL">Back Panel</option>
                      <option value="IMEI_SCREEN_PHOTO">IMEI Screen (*#06#)</option>
                      <option value="BOX_STICKER">Box / Sticker</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white cursor-pointer">
                      <Camera className="h-3.5 w-3.5" />
                      <span>{uploadingKey === dev.key ? 'Compressing...' : 'Capture / Add'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => void handlePhotoCapture(dev.key, e)}
                      />
                    </label>
                  </div>

                  {dev.images.length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {dev.images.map((im, imgIdx) => (
                        <div key={`${im.fileName}_${imgIdx}`} className="relative rounded-lg border border-slate-200 p-1">
                          {im.contentUrl ? (
                            <ProtectedDocumentImage
                              contentUrl={im.contentUrl}
                              alt={im.fileName}
                              className="h-20 w-full rounded object-cover"
                            />
                          ) : (
                            <img src={im.localBase64} alt={im.fileName} className="h-20 w-full rounded object-cover" />
                          )}
                          <div className="mt-1 flex items-center justify-between text-[10px]">
                            <button
                              type="button"
                              onClick={() => setPreviewPhoto(im)}
                              className="inline-flex items-center gap-0.5 font-semibold text-slate-800 cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              <span>Preview</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDevices((prev) =>
                                  prev.map((d) =>
                                    d.key === dev.key
                                      ? { ...d, images: d.images.filter((_, k) => k !== imgIdx) }
                                      : d,
                                  ),
                                )
                              }
                              className="text-red-700 font-semibold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {/* Step 6: Purchase Amount & Payment */}
          {wizardStep === 6 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">6. Purchase Amount</h3>
              {devices.map((dev, idx) => (
                <div key={dev.key} className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    Device #{idx + 1} Agreed Purchase Price (INR) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    value={dev.agreedUnitPrice}
                    onChange={(e) =>
                      setDevices((prev) =>
                        prev.map((d) => (d.key === dev.key ? { ...d, agreedUnitPrice: e.target.value } : d)),
                      )
                    }
                    placeholder="e.g. 24500"
                    className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums"
                  />
                </div>
              ))}

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodType)}
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                >
                  <option value="CASH">Cash Payout</option>
                  <option value="UPI">UPI Transfer</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                  <option value="CREDIT_ADJUSTMENT">Credit Adjustment</option>
                </select>
                <input
                  type="text"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="UTR / Voucher Ref"
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs font-mono"
                />
              </div>

              {canAdjust && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={adjustmentAmount}
                    onChange={(e) => setAdjustmentAmount(e.target.value)}
                    placeholder="Adjustment (+/- INR)"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={adjustmentReason}
                    onChange={(e) => setAdjustmentReason(e.target.value)}
                    placeholder="Adjustment Reason"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
              )}

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex justify-between text-xs font-bold text-slate-900">
                <span>Net Payable Total</span>
                <span className="font-mono tabular-nums">INR {totalAmount.toFixed(2)}</span>
              </div>
            </section>
          )}

          {/* Step 7: Terms, Acceptance & Signature */}
          {wizardStep === 7 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                7. Terms & Seller Digital Signature
              </h3>
              {activeTerms && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-2">
                  <p className="font-bold text-slate-900">
                    {activeTerms.title} ({activeTerms.versionCode})
                  </p>
                  <p className="whitespace-pre-line text-[11px] leading-relaxed bg-white rounded border border-slate-200 p-2.5">
                    {activeTerms.content}
                  </p>
                </div>
              )}
              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sellerReviewedCompleteText}
                  onChange={(e) => {
                    setSellerReviewedCompleteText(e.target.checked);
                    setTermsAccepted(e.target.checked);
                  }}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  Seller personally reviewed the complete Terms & Conditions above and explicitly accepted them.
                </span>
              </label>
              <input
                type="text"
                value={acceptedByName}
                onChange={(e) => setAcceptedByName(e.target.value)}
                placeholder="Seller Signatory Full Name *"
                className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-xs"
              />
              <SignaturePad
                label="Seller Handwritten Digital Signature"
                required={Boolean(activeTerms?.requiresSellerSignature)}
                onChange={setSellerSignatureBase64}
              />
              <input
                type="text"
                value={employeeWitnessNote}
                onChange={(e) => setEmployeeWitnessNote(e.target.value)}
                placeholder="Employee witness note (optional)"
                className="w-full min-h-[40px] rounded-lg border border-slate-300 px-3 text-xs"
              />
            </section>
          )}

          {/* Step 8: Review & Employee Declaration */}
          {wizardStep === 8 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">8. Purchase Review</h3>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1.5">
                <p>
                  Seller: <span className="font-bold text-slate-900">{selectedSeller?.fullName}</span>
                </p>
                <p>Devices: {devices.length}</p>
                <p>Payment Method: {paymentMethod}</p>
                <p className="font-bold text-slate-900">Net Total: INR {totalAmount.toFixed(2)}</p>
                <p>
                  Agreement & Signature:{' '}
                  {sellerSignatureBase64 ? 'Seller signature captured' : 'No signature attached'}
                </p>
              </div>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Transaction remarks (optional)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={declarationConfirmed}
                  onChange={(e) => setDeclarationConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  Employee declaration: IMEIs, condition grading, device photographs, and lock clearance are verified.
                </span>
              </label>
            </section>
          )}

          {/* Step 9: Submission (Online or Offline Draft Queue) */}
          {wizardStep === 9 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">9. Transaction Submission</h3>
              {queuedConfirmation ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2 text-xs text-amber-950">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="h-4 w-4 text-amber-700" />
                    <span>{queuedConfirmation.displayLabel}</span>
                  </div>
                  <p>
                    This draft was saved securely on your device and will sync when internet returns. It has NOT been
                    completed on the server yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className="w-full min-h-[40px] rounded-lg bg-slate-900 text-xs font-semibold text-white cursor-pointer"
                  >
                    View Offline Sync Queue
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmitTransaction('SUBMIT')}
                    className="w-full min-h-[46px] rounded-lg bg-slate-900 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4 text-amber-400" />
                    <span>{submitting ? 'Submitting Transaction...' : 'Confirm & Submit Now'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmitTransaction('SAVE_DRAFT')}
                    className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    Save as Server Draft
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => queueCurrentPurchaseOffline('SUBMIT')}
                    className="w-full min-h-[42px] rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-950 cursor-pointer"
                  >
                    Queue Offline Draft (No Signal)
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Step 10: Receipt Preview & RBAC-Gated Challan */}
          {wizardStep === 10 && selectedDetail && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 text-emerald-600" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">10. Purchase Receipt & Dispatch</h3>
                  <p className="text-xs text-slate-600">
                    {selectedDetail.transactionNumber} · Status: {selectedDetail.status}
                  </p>
                </div>
              </div>

              {issuedReceipt ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-xs font-bold text-slate-900">
                    Receipt {issuedReceipt.receiptNumber} · Code: {issuedReceipt.verificationCode}
                  </p>
                  <ReceiptActionsBar receipt={issuedReceipt} />
                </div>
              ) : (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  Transaction status is {selectedDetail.status}. Official receipt PDF is issued once verification /
                  approval is COMPLETED.
                </div>
              )}

              {canCreateChallan && (
                <button
                  type="button"
                  onClick={() => setChallanTargetPurchase(selectedDetail)}
                  className="w-full min-h-[42px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Truck className="h-4 w-4" />
                  <span>Generate Delivery Challan</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setViewMode('detail')}
                className="w-full min-h-[42px] rounded-lg bg-slate-900 text-xs font-semibold text-white cursor-pointer"
              >
                Open Complete Transaction Record
              </button>
            </section>
          )}

          {/* Step Footer Controls */}
          {wizardStep < 9 && (
            <div className="flex gap-2">
              {wizardStep > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setWizardStep((s) => Math.max(1, s - 1));
                  }}
                  className="flex-1 min-h-[44px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleNextStep}
                className="flex-[2] min-h-[44px] rounded-lg bg-slate-900 text-xs font-semibold text-white inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <span>{wizardStep === 8 ? 'Proceed to Submission' : 'Next Step'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {viewMode === 'detail' && selectedDetail && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-xs font-bold text-slate-900">{selectedDetail.transactionNumber}</p>
                <p className="text-xs text-slate-600">
                  {selectedDetail.seller.fullName} · {selectedDetail.status}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Back to List
              </button>
            </div>
            <p className="text-sm font-bold font-mono text-slate-900">
              {selectedDetail.currencyCode} {selectedDetail.totalAmount}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {selectedDetail.receipts.map((r) => (
                <ReceiptActionsBar key={r.id} receipt={r} />
              ))}
              {canCreateChallan && (
                <button
                  type="button"
                  onClick={() => setChallanTargetPurchase(selectedDetail)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 cursor-pointer"
                >
                  <Truck className="h-3.5 w-3.5" />
                  <span>Generate Delivery Challan</span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Devices ({selectedDetail.items.length})
            </h4>
            {selectedDetail.items.map((it) => (
              <div key={it.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs">
                <p className="font-bold text-slate-900">
                  {it.device.brand.name} {it.device.model.name} ({it.device.model.storageSpec})
                </p>
                <p className="font-mono text-[11px] text-slate-600">
                  IMEI: {it.device.imeis.map((i) => i.imeiNumber).join(', ')}
                </p>
                <p className="text-[11px] text-slate-600">
                  Grade: {it.device.conditionGrade} · Price: INR {it.agreedUnitPrice}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      {previewPhoto && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900">Preview · {previewPhoto.slot}</p>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="rounded-lg border border-slate-300 p-1 text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {previewPhoto.contentUrl ? (
              <ProtectedDocumentImage
                contentUrl={previewPhoto.contentUrl}
                alt={previewPhoto.fileName}
                className="max-h-72 w-full rounded-lg object-contain bg-slate-100"
              />
            ) : (
              <img
                src={previewPhoto.localBase64}
                alt={previewPhoto.fileName}
                className="max-h-72 w-full rounded-lg object-contain bg-slate-100"
              />
            )}
          </div>
        </div>
      )}

      {/* IMEI OCR / Label Extractor Modal */}
      {scannerDeviceKey && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900">IMEI OCR & Label Extractor</p>
              <button
                type="button"
                onClick={() => setScannerDeviceKey(null)}
                className="rounded-lg border border-slate-300 p-1 text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={ocrSampleText}
              onChange={(e) => {
                setOcrSampleText(e.target.value);
                setOcrCandidates(extractImeiCandidatesFromOcr(e.target.value));
              }}
              placeholder="Paste box label / *#06# OCR text to detect 15-digit IMEIs..."
              className="w-full rounded-lg border border-slate-300 p-2.5 text-xs font-mono"
            />
            {ocrCandidates.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-700">Detected IMEI Candidates:</p>
                {ocrCandidates.map((cand) => (
                  <button
                    key={cand}
                    type="button"
                    onClick={() => {
                      setDevices((prev) =>
                        prev.map((d) => (d.key === scannerDeviceKey ? { ...d, imei1: cand } : d)),
                      );
                      setScannerDeviceKey(null);
                    }}
                    className="w-full rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-left font-mono text-xs font-bold text-emerald-900 cursor-pointer"
                  >
                    Use {cand}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {challanTargetPurchase && canCreateChallan && (
        <GenerateChallanModal
          purchase={challanTargetPurchase}
          onClose={() => setChallanTargetPurchase(null)}
          onGenerated={() => {
            setChallanTargetPurchase(null);
            setNotice('Delivery challan generated on company letterhead.');
            void openPurchaseDetail(challanTargetPurchase.id);
          }}
        />
      )}
    </div>
  );
}
