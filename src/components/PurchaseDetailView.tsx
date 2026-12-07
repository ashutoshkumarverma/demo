import { useState, type FormEvent } from 'react';
import { API_ROUTES, type PurchaseDetailDto } from '@masq/api-contracts';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Clock,
  FilePlus2,
  FileText,
  PenLine,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Truck,
} from 'lucide-react';
import { useEnterpriseAuth } from '../contexts/EnterpriseAuthContext.tsx';
import { GenerateChallanModal } from './GenerateChallanModal.tsx';
import { ProtectedDocumentImage } from './ProtectedDocumentImage.tsx';
import { ReceiptActionsBar } from './ReceiptActionsBar.tsx';
import { SignaturePad } from './SignaturePad.tsx';

export function PurchaseDetailView({
  purchase,
  onUpdated,
  onOpenCorrectionDraft,
  onClose,
}: {
  purchase: PurchaseDetailDto;
  onUpdated: (updated: PurchaseDetailDto) => void;
  onOpenCorrectionDraft?: (replacement: PurchaseDetailDto) => void;
  onClose?: () => void;
}) {
  const { authFetch, hasPermission, user } = useEnterpriseAuth();
  const canApprove = hasPermission('purchases:approve');
  const canVoid = hasPermission('purchases:void');
  const canAdjust = hasPermission('purchases:adjust');
  const canCreateChallan = hasPermission('challans:manage') || hasPermission('purchases:create');
  const isCreator = purchase.createdBy.id === user?.id;

  const [showChallanModal, setShowChallanModal] = useState(false);

  const [actionReason, setActionReason] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [showCorrectForm, setShowCorrectForm] = useState(false);

  const [adjAmount, setAdjAmount] = useState(purchase.adjustmentAmount);
  const [adjReason, setAdjReason] = useState(purchase.adjustmentReason ?? '');
  const [paymentRef, setPaymentRef] = useState(purchase.paymentReference ?? '');

  const [showFullAgreement, setShowFullAgreement] = useState(false);
  const [showAgreementCapture, setShowAgreementCapture] = useState(false);
  const [sellerSignatoryName, setSellerSignatoryName] = useState(purchase.seller.fullName);
  const [sellerReviewedComplete, setSellerReviewedComplete] = useState(false);
  const [employeeWitnessNote, setEmployeeWitnessNote] = useState('');
  const [sellerSigBase64, setSellerSigBase64] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isMutable =
    purchase.status === 'DRAFT' || purchase.status === 'PENDING_VERIFICATION' || purchase.status === 'REJECTED';

  async function runStatusAction(action: 'SUBMIT' | 'CONFIRM' | 'APPROVE' | 'REJECT' | 'CANCEL' | 'REOPEN_DRAFT') {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<PurchaseDetailDto>(`${API_ROUTES.V1.PURCHASES}/${purchase.id}/status`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          reason: actionReason.trim() || undefined,
        }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setActionReason('');
      setNotice(`Transaction status updated to ${res.data.status}.`);
      onUpdated(res.data);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDraftEdits(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<PurchaseDetailDto>(`${API_ROUTES.V1.PURCHASES}/${purchase.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          paymentReference: paymentRef || undefined,
          ...(canAdjust
            ? {
                adjustmentAmount: Number(adjAmount) || 0,
                adjustmentReason: adjReason.trim() || undefined,
              }
            : {}),
        }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setNotice('Draft transaction details updated.');
      onUpdated(res.data);
    } finally {
      setBusy(false);
    }
  }

  async function handleControlledCorrection(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<PurchaseDetailDto>(`${API_ROUTES.V1.PURCHASES}/${purchase.id}/correct`, {
        method: 'POST',
        body: JSON.stringify({ correctionReason }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setCorrectionReason('');
      setShowCorrectForm(false);
      if (onOpenCorrectionDraft) {
        onOpenCorrectionDraft(res.data);
      }
    } finally {
      setBusy(false);
    }
  }

  async function refreshPurchaseDetail() {
    const res = await authFetch<PurchaseDetailDto>(`${API_ROUTES.V1.PURCHASES}/${purchase.id}`);
    if (res.success) {
      onUpdated(res.data);
    }
  }

  async function handleAcceptAgreement(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch<PurchaseDetailDto>(`${API_ROUTES.V1.PURCHASES}/${purchase.id}/agreement/accept`, {
        method: 'POST',
        body: JSON.stringify({
          acceptedByName: sellerSignatoryName.trim() || purchase.seller.fullName,
          sellerReviewedCompleteText: sellerReviewedComplete,
          employeeConfirmationNote: employeeWitnessNote.trim() || undefined,
          sellerSignatureBase64: sellerSigBase64 || undefined,
        }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setShowAgreementCapture(false);
      setNotice('Seller agreement acceptance and digital signature recorded.');
      onUpdated(res.data);
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateReceipt() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await authFetch(`${API_ROUTES.V1.PURCHASES}/${purchase.id}/receipts`, { method: 'POST' });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setNotice('Official PDF Purchase Receipt generated.');
      await refreshPurchaseDetail();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-100 pb-4">
        <div>
          <p className="text-xs font-mono text-slate-500">
            {purchase.transactionNumber} · {purchase.branchName} · Created{' '}
            {purchase.createdAt.replace('T', ' ').slice(0, 16)}
          </p>
          <h3 className="mt-0.5 text-lg font-bold text-slate-900">
            Purchase Transaction ·{' '}
            <span
              className={
                purchase.status === 'COMPLETED'
                  ? 'text-emerald-700'
                  : purchase.status === 'REJECTED' || purchase.status === 'VOIDED' || purchase.status === 'CANCELLED'
                    ? 'text-red-700'
                    : 'text-amber-700'
              }
            >
              {purchase.status}
            </span>
          </h3>
          <p className="text-xs text-slate-600 mt-1">
            Responsible Buyer: <span className="font-semibold text-slate-900">{purchase.createdBy.fullName}</span> (
            <span className="font-mono">{purchase.createdBy.employeeCode}</span>)
            {purchase.approvedBy && (
              <>
                {' '}
                · Approved by <span className="font-semibold">{purchase.approvedBy.fullName}</span>
              </>
            )}
          </p>
          {purchase.correctionOfPurchase && (
            <p className="text-xs text-amber-800 font-medium mt-1">
              Controlled correction of voided transaction {purchase.correctionOfPurchase.transactionNumber}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-xs text-slate-500 uppercase font-semibold">Total Amount</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
              {purchase.currencyCode} {purchase.totalAmount}
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Seller, Verification, Payment, and Terms Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Seller & KYC Verification</p>
          <p className="text-sm font-bold text-slate-900">{purchase.seller.fullName}</p>
          <p className="text-xs font-mono text-slate-600 tabular-nums">
            {purchase.seller.sellerCode} · {purchase.seller.sellerType} · {purchase.seller.primaryPhone}
          </p>
          <p className="text-xs text-slate-600">
            {purchase.seller.city ?? '—'} {purchase.seller.postalCode ?? ''}
          </p>
          <p className="text-xs font-semibold pt-1">
            KYC Status:{' '}
            <span
              className={
                purchase.seller.latestVerificationStatus === 'VERIFIED' ? 'text-emerald-700' : 'text-amber-700'
              }
            >
              {purchase.seller.latestVerificationStatus}
            </span>
          </p>
          {purchase.seller.verifications[0] && (
            <p className="text-[11px] font-mono text-slate-500">
              {purchase.seller.verifications[0].verificationRef} ·{' '}
              {purchase.seller.verifications[0].maskedIdentifier}
            </p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Amounts & Payout</p>
          <div className="flex justify-between text-xs text-slate-700">
            <span>Devices ({purchase.items.length}) Subtotal</span>
            <span className="font-mono tabular-nums">{purchase.subtotalAmount}</span>
          </div>
          <div className="flex justify-between text-xs text-slate-700">
            <span>Adjustment</span>
            <span className="font-mono tabular-nums">{purchase.adjustmentAmount}</span>
          </div>
          {purchase.adjustmentReason && (
            <p className="text-[11px] text-slate-500">Reason: {purchase.adjustmentReason}</p>
          )}
          <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-100 pt-1.5">
            <span>Total</span>
            <span className="font-mono tabular-nums">
              {purchase.currencyCode} {purchase.totalAmount}
            </span>
          </div>
          <p className="text-xs text-slate-600 pt-1">
            Method: <span className="font-semibold text-slate-900">{purchase.paymentMethod}</span>
            {purchase.paymentReference ? ` · Ref: ${purchase.paymentReference}` : ''}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 p-4 space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Declarations & Terms</p>
          <p className="text-xs text-slate-700 flex items-center gap-1.5">
            {purchase.declarationConfirmed ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-600" />
            )}
            <span>Declaration: {purchase.declarationConfirmed ? 'Confirmed' : 'Pending'}</span>
          </p>
          {purchase.termsAcceptance ? (
            <div className="text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-emerald-700">
                Accepted ({purchase.termsAcceptance.versionCode})
              </p>
              <p>
                Seller: <span className="font-semibold">{purchase.termsAcceptance.acceptedByName}</span> ·{' '}
                <span className="font-mono text-[11px]">{purchase.termsAcceptance.acceptanceMode}</span>
              </p>
              {purchase.termsAcceptance.employeeConfirmedBy && (
                <p className="text-[11px] text-slate-500">
                  Witnessed: {purchase.termsAcceptance.employeeConfirmedBy.fullName} (
                  {purchase.termsAcceptance.employeeConfirmedBy.employeeCode})
                </p>
              )}
              {purchase.termsAcceptance.signatureContentUrl && (
                <ProtectedDocumentImage
                  contentUrl={purchase.termsAcceptance.signatureContentUrl}
                  alt="Seller Digital Signature"
                  className="h-10 w-28 rounded border border-slate-200 bg-white object-contain"
                />
              )}
              <div className="flex flex-wrap gap-2 pt-0.5">
                {purchase.termsAcceptance.snapshotContent && (
                  <button
                    type="button"
                    onClick={() => setShowFullAgreement((v) => !v)}
                    className="text-[11px] font-semibold text-slate-800 underline cursor-pointer"
                  >
                    {showFullAgreement ? 'Hide Agreement Text' : 'View Accepted Agreement'}
                  </button>
                )}
                {isMutable && (isCreator || canApprove) && (
                  <button
                    type="button"
                    onClick={() => setShowAgreementCapture((v) => !v)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 underline cursor-pointer"
                  >
                    <PenLine className="h-3 w-3" />
                    <span>Capture Signature</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <p className="text-xs text-amber-700 font-medium">Terms not yet accepted</p>
              {isMutable && (isCreator || canApprove) && (
                <button
                  type="button"
                  onClick={() => setShowAgreementCapture((v) => !v)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <PenLine className="h-3 w-3" />
                  <span>Review & Accept Agreement</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {showFullAgreement && purchase.termsAcceptance?.snapshotContent && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5 text-xs">
          <p className="font-bold text-slate-900">
            Accepted Snapshot — {purchase.termsAcceptance.title} ({purchase.termsAcceptance.versionCode})
          </p>
          <p className="whitespace-pre-line text-slate-700 leading-relaxed">
            {purchase.termsAcceptance.snapshotContent}
          </p>
          <p className="font-mono text-[11px] text-slate-500">
            SHA-256 Snapshot Hash: {purchase.termsAcceptance.snapshotHash}
          </p>
        </div>
      )}

      {showAgreementCapture && isMutable && (isCreator || canApprove) && (
        <form onSubmit={handleAcceptAgreement} className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Seller Agreement Review & Digital Signature Capture
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Seller Signatory Name *</label>
              <input
                type="text"
                required
                value={sellerSignatoryName}
                onChange={(e) => setSellerSignatoryName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Employee Witness Note</label>
              <input
                type="text"
                value={employeeWitnessNote}
                onChange={(e) => setEmployeeWitnessNote(e.target.value)}
                placeholder="Confirmed seller reviewed full terms in person"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
            </div>
          </div>
          <SignaturePad label="Seller Handwritten Signature" onChange={setSellerSigBase64} />
          <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={sellerReviewedComplete}
              onChange={(e) => setSellerReviewedComplete(e.target.checked)}
              className="mt-0.5 h-4 w-4"
            />
            <span>
              Seller personally reviewed the complete purchase agreement and explicitly confirmed acceptance (employee confirmation alone is insufficient).
            </span>
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Record Acceptance & Signature
            </button>
            <button
              type="button"
              onClick={() => setShowAgreementCapture(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Associated Devices, IMEIs & Private Device Photographs */}
      <div className="space-y-3">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-slate-800" />
          <span>Purchased Mobile Devices ({purchase.items.length})</span>
        </h4>
        <div className="space-y-3">
          {purchase.items.map((item, idx) => (
            <div key={item.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-mono text-slate-500">
                    #{idx + 1} · {item.device.deviceCode} · {item.device.conditionGrade}
                  </p>
                  <p className="text-sm font-bold text-slate-900">
                    {item.device.brand.name} {item.device.model.name} ({item.device.model.storageSpec}
                    {item.device.model.ramSpec ? ` / ${item.device.model.ramSpec}` : ''})
                  </p>
                  <p className="text-xs text-slate-600">
                    Color: {item.device.color ?? '—'} · Serial:{' '}
                    <span className="font-mono">{item.device.serialNumber ?? '—'}</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Agreed Purchase Amount</p>
                  <p className="text-base font-bold font-mono tabular-nums text-slate-900">
                    INR {item.agreedUnitPrice}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                <div className="space-y-1">
                  <p className="font-semibold text-slate-700">IMEI Records</p>
                  {item.device.imeis.map((im) => (
                    <p key={im.id} className="font-mono tabular-nums text-slate-800">
                      IMEI-{im.slotIndex}: {im.imeiNumber} · {im.isValidLuhn ? 'Luhn OK' : 'Invalid'} ·{' '}
                      {im.duplicateDisposition}
                    </p>
                  ))}
                </div>
                <div className="space-y-1">
                  <p className="font-semibold text-slate-700">Inspection Checks</p>
                  <p className="text-slate-600">
                    {Object.entries(item.device.functionalChecks)
                      .map(([k, v]) => `${k}: ${v ? 'Pass' : 'Issue'}`)
                      .join(' · ') || 'Standard checks recorded'}
                  </p>
                </div>
              </div>

              {item.device.images.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-700">Device Photographs</p>
                  <div className="flex flex-wrap gap-3">
                    {item.device.images.map((img) => (
                      <div key={img.id} className="space-y-1">
                        <ProtectedDocumentImage
                          contentUrl={img.contentUrl}
                          alt={`${item.device.model.name} ${img.slot}`}
                        />
                        <p className="text-[11px] font-mono text-slate-500">{img.slot}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Receipts & Delivery Challans */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5" />
              <span>Purchase Receipts ({purchase.receipts.length})</span>
            </h4>
            {purchase.status === 'COMPLETED' && !purchase.receipts.some((r) => r.status === 'ISSUED') && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGenerateReceipt()}
                className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <FilePlus2 className="h-3 w-3" />
                <span>Generate Official PDF Receipt</span>
              </button>
            )}
          </div>
          {purchase.receipts.length === 0 ? (
            <p className="text-xs text-slate-500">
              {purchase.status === 'COMPLETED'
                ? 'Click Generate Official PDF Receipt to issue the PDF.'
                : 'PDF receipt is automatically generated once the purchase is COMPLETED.'}
            </p>
          ) : (
            purchase.receipts.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono font-bold text-slate-900">
                      {r.receiptNumber} (v{r.version})
                    </span>
                    <span
                      className={`ml-2 font-semibold ${r.status === 'ISSUED' ? 'text-emerald-700' : 'text-red-700'}`}
                    >
                      {r.status}
                    </span>
                    <p className="font-mono text-[11px] text-slate-500">
                      Verify Ref: {r.verificationCode} · {r.issueType}
                      {r.reissueOfReceiptNumber ? ` (Supersedes ${r.reissueOfReceiptNumber})` : ''}
                    </p>
                  </div>
                  <span className="text-slate-500 font-mono text-[11px]">{r.generatedAt.slice(0, 10)}</span>
                </div>
                <ReceiptActionsBar receipt={r} onReprintLogged={() => void refreshPurchaseDetail()} />
              </div>
            ))
          )}
        </div>

        <div className="rounded-lg border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Truck className="h-3.5 w-3.5" />
              <span>Linked Delivery Challans ({purchase.deliveryChallans.length})</span>
            </h4>
            {canCreateChallan && purchase.status !== 'VOIDED' && purchase.status !== 'CANCELLED' && (
              <button
                type="button"
                onClick={() => setShowChallanModal(true)}
                className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Truck className="h-3 w-3" />
                <span>Generate Challan</span>
              </button>
            )}
          </div>
          {purchase.deliveryChallans.length === 0 ? (
            <p className="text-xs text-slate-500">
              No delivery challans generated for these devices yet. Click Generate Challan to select devices and issue a dispatch challan PDF.
            </p>
          ) : (
            purchase.deliveryChallans.map((dc) => (
              <div key={dc.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{dc.challanNumber}</span>
                    <span className="ml-2 font-semibold text-slate-700">{dc.status}</span>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {dc.dispatchingPartyName || dc.fromLocation} → {dc.receivingPartyName || dc.toLocation}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {dc.transportMode}
                      {dc.courierName ? ` · ${dc.courierName}` : ''}
                      {dc.trackingReference ? ` · Track: ${dc.trackingReference}` : ''}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{dc.challanDate.slice(0, 10)}</span>
                </div>
                {dc.contentUrl && dc.downloadUrl && (
                  <ReceiptActionsBar
                    documentLabel="Delivery Challan"
                    reprintEndpointPrefix={API_ROUTES.V1.CHALLANS}
                    receipt={{
                      id: dc.id,
                      receiptNumber: dc.challanNumber,
                      verificationCode: dc.verificationCode,
                      status: dc.status,
                      reprintCount: dc.reprintCount,
                      contentUrl: dc.contentUrl,
                      downloadUrl: dc.downloadUrl,
                    }}
                    onReprintLogged={() => void refreshPurchaseDetail()}
                  />
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {showChallanModal && (
        <GenerateChallanModal
          purchase={purchase}
          onClose={() => setShowChallanModal(false)}
          onGenerated={() => {
            setNotice('Delivery Challan generated and linked to this purchase.');
            void refreshPurchaseDetail();
          }}
        />
      )}

      {/* Controlled Workflow Actions */}
      {isMutable && (isCreator || canApprove) && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <ClipboardList className="h-3.5 w-3.5" />
            <span>Draft Correction & Submission Controls</span>
          </h4>
          <form onSubmit={handleSaveDraftEdits} className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Reference</label>
              <input
                type="text"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="UPI / UTR / Ref"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono"
              />
            </div>
            {canAdjust && (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Adjustment (INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Adjustment Reason</label>
                  <input
                    type="text"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="Reason if non-zero"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              </>
            )}
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Save Draft Updates
            </button>
          </form>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center pt-2 border-t border-slate-200">
            <input
              type="text"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Status note or cancellation reason..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              {purchase.status === 'REJECTED' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runStatusAction('REOPEN_DRAFT')}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Reopen Draft
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runStatusAction('SUBMIT')}
                    className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    Submit / Confirm
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runStatusAction('CANCEL')}
                    className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    Cancel Transaction
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {(purchase.status === 'PENDING_APPROVAL' || purchase.status === 'PENDING_VERIFICATION') && canApprove && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-900">Admin Approval Decision</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Approval remarks or mandatory rejection reason..."
              className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void runStatusAction('APPROVE')}
              className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              Approve & Complete
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runStatusAction('REJECT')}
              className="rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {purchase.status === 'COMPLETED' && canVoid && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-900">Controlled Correction Governance</p>
              <p className="text-xs text-slate-600">
                Completed transactions are immutable. Corrections void this record cleanly and open a linked replacement draft.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCorrectForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{showCorrectForm ? 'Hide' : 'Initiate Controlled Correction'}</span>
            </button>
          </div>
          {showCorrectForm && (
            <form onSubmit={handleControlledCorrection} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                required
                minLength={5}
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="Mandatory audit reason for void-and-reissue correction..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-red-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
              >
                Void & Open Replacement Draft
              </button>
            </form>
          )}
        </div>
      )}

      {/* Transaction Timeline */}
      <div className="space-y-2 pt-2 border-t border-slate-100">
        <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Clock className="h-4 w-4 text-slate-800" />
          <span>Transaction Timeline</span>
        </h4>
        <div className="space-y-2">
          {purchase.statusHistory.map((step) => (
            <div key={step.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between text-xs border border-slate-100 rounded-lg px-3 py-2">
              <div>
                <span className="font-mono font-semibold text-slate-900">
                  {step.fromStatus ? `${step.fromStatus} → ${step.toStatus}` : step.toStatus}
                </span>
                {step.reason && <span className="text-slate-600"> · {step.reason}</span>}
              </div>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {step.changedBy.fullName} · {step.createdAt.replace('T', ' ').slice(0, 16)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
