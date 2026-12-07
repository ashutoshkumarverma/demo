import { useEffect, useState, type FormEvent } from 'react';
import {
  API_ROUTES,
  type ChallanPurposeType,
  type DeliveryChallanRecordDto,
  type DocumentTemplateDto,
  type PurchaseDetailDto,
} from '@masq/api-contracts';
import { AlertTriangle, CheckCircle2, FileCheck2, Truck, X } from 'lucide-react';
import { useEnterpriseAuth } from '../contexts/EnterpriseAuthContext.tsx';
import { ReceiptActionsBar } from './ReceiptActionsBar.tsx';

export function GenerateChallanModal({
  purchase,
  onClose,
  onGenerated,
}: {
  purchase: PurchaseDetailDto;
  onClose: () => void;
  onGenerated: (challan: DeliveryChallanRecordDto) => void;
}) {
  const { authFetch, user } = useEnterpriseAuth();
  const [templates, setTemplates] = useState<DocumentTemplateDto[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [purpose, setPurpose] = useState<ChallanPurposeType>('INTER_STATE_INWARD_COURIER');
  const [documentType, setDocumentType] = useState('INTER_STATE_INWARD_COURIER');
  const [challanDate, setChallanDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shipmentReference, setShipmentReference] = useState('');

  const defaultDispatchAddress = [purchase.seller.city, purchase.seller.state, purchase.seller.postalCode]
    .filter(Boolean)
    .join(', ');

  const [dispatchingPartyName, setDispatchingPartyName] = useState(
    purchase.seller.businessName || purchase.seller.fullName,
  );
  const [fromLocation, setFromLocation] = useState(defaultDispatchAddress || 'Dealer Origin Address');
  const [receivingPartyName, setReceivingPartyName] = useState('MAS Q TRADING');
  const [toLocation, setToLocation] = useState('Sector 63, Noida, Gautam Buddha Nagar, Uttar Pradesh — 201301');

  const [transportMode, setTransportMode] = useState('COURIER');
  const [courierName, setCourierName] = useState('');
  const [trackingReference, setTrackingReference] = useState('');
  const [handlerName, setHandlerName] = useState(user?.fullName || 'Logistics Desk');
  const [handlerPhone, setHandlerPhone] = useState(user?.phone || '');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [remarks, setRemarks] = useState('');
  const [dispatchImmediately, setDispatchImmediately] = useState(true);
  const [destinationConfirmed, setDestinationConfirmed] = useState(false);

  const [selectedDeviceIds, setSelectedDeviceIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(purchase.items.map((it) => [it.device.id, true])),
  );
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(purchase.items.map((it) => [it.device.id, 1])),
  );
  const [customFields, setCustomFields] = useState<Record<string, string>>({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdChallan, setCreatedChallan] = useState<DeliveryChallanRecordDto | null>(null);

  useEffect(() => {
    let active = true;
    authFetch<DocumentTemplateDto[]>(`${API_ROUTES.V1.DOCUMENTS_TEMPLATES}?templateType=DELIVERY_CHALLAN`)
      .then((res) => {
        if (!active || !res.success || res.data.length === 0) return;
        setTemplates(res.data);
        const def = res.data.find((t) => t.isDefault) ?? res.data[0];
        setSelectedTemplateId(def.id);
        setDocumentType(def.challanDocType || 'INTER_STATE_INWARD_COURIER');
        setReceivingPartyName(def.companyName);
        setToLocation(def.addressLine);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authFetch]);

  const activeTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;
  const chosenItems = purchase.items.filter((it) => selectedDeviceIds[it.device.id]);

  function handleTemplateChange(templateId: string) {
    setSelectedTemplateId(templateId);
    const tpl = templates.find((t) => t.id === templateId);
    if (tpl) {
      setDocumentType(tpl.challanDocType || 'INTER_STATE_INWARD_COURIER');
      setReceivingPartyName(tpl.companyName);
      setToLocation(tpl.addressLine);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (chosenItems.length === 0) {
      setError('Select at least one device from the purchase transaction.');
      return;
    }

    setBusy(true);
    try {
      const res = await authFetch<DeliveryChallanRecordDto>(API_ROUTES.V1.CHALLANS, {
        method: 'POST',
        body: JSON.stringify({
          purchaseId: purchase.id,
          templateId: selectedTemplateId || undefined,
          documentType,
          purpose,
          challanDate: new Date(`${challanDate}T09:00:00Z`).toISOString(),
          purchaseReference: purchase.transactionNumber,
          shipmentReference: shipmentReference.trim() || undefined,
          dispatchingPartyName: dispatchingPartyName.trim(),
          fromLocation: fromLocation.trim(),
          receivingPartyName: receivingPartyName.trim(),
          toLocation: toLocation.trim(),
          destinationConfirmed,
          transportMode,
          courierName: courierName.trim() || undefined,
          trackingReference: trackingReference.trim() || undefined,
          handlerName: handlerName.trim(),
          handlerPhone: handlerPhone.trim() || undefined,
          vehicleNumber: vehicleNumber.trim() || undefined,
          remarks: remarks.trim() || undefined,
          dispatchImmediately,
          customFields,
          items: chosenItems.map((it) => ({
            deviceId: it.device.id,
            quantity: quantities[it.device.id] ?? 1,
            declaredValue: activeTemplate?.fieldConfig.showDeclaredValue ? Number(it.agreedUnitPrice) : undefined,
          })),
        }),
      });
      if (!res.success) {
        setError(res.error.message);
        return;
      }
      setCreatedChallan(res.data);
      onGenerated(res.data);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl bg-white shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Truck className="h-5 w-5 text-slate-900" />
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Generate Delivery Challan · {purchase.transactionNumber}
              </h3>
              <p className="text-xs text-slate-500">
                Apply approved company letterhead, authorised signatory configuration, courier details, and verified device list.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5 space-y-5">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              <strong>Legal & CA Advisory:</strong> A delivery challan does not replace a GST invoice or statutory e-Way Bill, and a static signature image is a visual specimen rather than a certified DSC. Confirm template configuration with your CA.
            </span>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>
          )}

          {createdChallan ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 space-y-4">
              <div className="flex items-start gap-2 text-emerald-900">
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-700" />
                <div>
                  <p className="text-sm font-bold">
                    Delivery Challan {createdChallan.challanNumber} Generated & Saved
                  </p>
                  <p className="text-xs font-mono text-emerald-800 mt-0.5">
                    Verify Ref: {createdChallan.verificationCode} · Status: {createdChallan.status} · Route:{' '}
                    {createdChallan.dispatchingPartyName} → {createdChallan.receivingPartyName}
                  </p>
                </div>
              </div>

              {createdChallan.contentUrl && createdChallan.downloadUrl && (
                <ReceiptActionsBar
                  documentLabel="Delivery Challan"
                  reprintEndpointPrefix={API_ROUTES.V1.CHALLANS}
                  receipt={{
                    id: createdChallan.id,
                    receiptNumber: createdChallan.challanNumber,
                    verificationCode: createdChallan.verificationCode,
                    status: createdChallan.status,
                    reprintCount: createdChallan.reprintCount,
                    contentUrl: createdChallan.contentUrl,
                    downloadUrl: createdChallan.downloadUrl,
                  }}
                />
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Step 1: Template, Type & Numbering */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Challan Template / Letterhead</label>
                  <select
                    value={selectedTemplateId}
                    onChange={(e) => handleTemplateChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.numberingFormat})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Movement Purpose</label>
                  <select
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value as ChallanPurposeType)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="INTER_STATE_INWARD_COURIER">Inter-State Inward Courier (Dealer → Noida)</option>
                    <option value="DEALER_PICKUP">Dealer Pickup</option>
                    <option value="BRANCH_TRANSFER">Branch Transfer</option>
                    <option value="WAREHOUSE_INWARD">Warehouse Inward</option>
                    <option value="REPAIR_TRANSIT">Repair / Service Transit</option>
                    <option value="RETURN_DISPATCH">Return Dispatch</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Challan Date *</label>
                  <input
                    type="date"
                    required
                    value={challanDate}
                    onChange={(e) => setChallanDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              {/* Step 2: Dispatching Party (Origin) & Receiving Party (Destination) */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 p-3.5 space-y-2.5 bg-slate-50">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Dispatching Party (Origin)
                  </p>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Party / Dealer Name *</label>
                    <input
                      type="text"
                      required
                      value={dispatchingPartyName}
                      onChange={(e) => setDispatchingPartyName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Dispatch Address *</label>
                    <textarea
                      rows={2}
                      required
                      value={fromLocation}
                      onChange={(e) => setFromLocation(e.target.value)}
                      placeholder="Full origin address (e.g. Kochi, Ernakulam, Kerala - 682001)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 p-3.5 space-y-2.5 bg-slate-50">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Receiving Party (Destination)
                  </p>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Consignee Name *</label>
                    <input
                      type="text"
                      required
                      value={receivingPartyName}
                      onChange={(e) => setReceivingPartyName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Destination Address *</label>
                    <textarea
                      rows={2}
                      required
                      value={toLocation}
                      onChange={(e) => setToLocation(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Step 3: Transport, Courier & Tracking Info */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Transport Mode *</label>
                  <select
                    value={transportMode}
                    onChange={(e) => setTransportMode(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="COURIER">Courier Service</option>
                    <option value="AIR_CARGO">Air Cargo</option>
                    <option value="SURFACE_TRANSPORT">Surface / Road Cargo</option>
                    <option value="HAND_DELIVERY">Hand Delivery / Field Staff</option>
                    <option value="INTERNAL_VAN">Company Vehicle</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Courier Name (if courier)</label>
                  <input
                    type="text"
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    placeholder="e.g. Blue Dart / Delhivery / DTDC"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tracking / AWB Reference</label>
                  <input
                    type="text"
                    value={trackingReference}
                    onChange={(e) => setTrackingReference(e.target.value)}
                    placeholder="AWB or Docket No."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Shipment Reference</label>
                  <input
                    type="text"
                    value={shipmentReference}
                    onChange={(e) => setShipmentReference(e.target.value)}
                    placeholder="e.g. SHP-KRL-NOIDA-01"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Handler / Dispatch Contact *</label>
                  <input
                    type="text"
                    required
                    value={handlerName}
                    onChange={(e) => setHandlerName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Handler Phone / Vehicle No.</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={handlerPhone}
                      onChange={(e) => setHandlerPhone(e.target.value)}
                      placeholder="Phone"
                      className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={vehicleNumber}
                      onChange={(e) => setVehicleNumber(e.target.value)}
                      placeholder="Vehicle #"
                      className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Configurable Template Custom Fields */}
              {activeTemplate && activeTemplate.fieldConfig.customFields.length > 0 && (
                <div className="rounded-lg border border-slate-200 p-3.5 space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Template-Configured Fields ({activeTemplate.challanDocType})
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {activeTemplate.fieldConfig.customFields.map((cf) => (
                      <div key={cf.key}>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          {cf.label} {cf.required ? '*' : ''}
                        </label>
                        <input
                          type="text"
                          required={Boolean(cf.required)}
                          value={customFields[cf.key] ?? ''}
                          onChange={(e) => setCustomFields((prev) => ({ ...prev, [cf.key]: e.target.value }))}
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 4: Select & Review Devices */}
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Select & Review Consignment Devices ({chosenItems.length} of {purchase.items.length} selected)
                </p>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                        <th className="p-2.5">Include</th>
                        <th className="p-2.5">Brand / Model</th>
                        <th className="p-2.5">Colour</th>
                        <th className="p-2.5">IMEI / Serial No.</th>
                        <th className="p-2.5">Qty</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {purchase.items.map((it) => {
                        const checked = Boolean(selectedDeviceIds[it.device.id]);
                        return (
                          <tr key={it.id} className={checked ? 'bg-white' : 'bg-slate-50 opacity-60'}>
                            <td className="p-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedDeviceIds((prev) => ({ ...prev, [it.device.id]: e.target.checked }))
                                }
                                className="h-4 w-4"
                              />
                            </td>
                            <td className="p-2.5 font-semibold text-slate-900">
                              {it.device.brand.name} {it.device.model.name} ({it.device.model.storageSpec})
                            </td>
                            <td className="p-2.5 text-slate-600">{it.device.color ?? '—'}</td>
                            <td className="p-2.5 font-mono text-[11px] text-slate-700">
                              {it.device.imeis.map((i) => `IMEI${i.slotIndex}: ${i.imeiNumber}`).join(' · ')}
                              {it.device.serialNumber ? ` · SN: ${it.device.serialNumber}` : ''}
                            </td>
                            <td className="p-2.5">
                              <input
                                type="number"
                                min={1}
                                max={1000}
                                disabled={!checked}
                                value={quantities[it.device.id] ?? 1}
                                onChange={(e) =>
                                  setQuantities((prev) => ({
                                    ...prev,
                                    [it.device.id]: Math.max(1, Number(e.target.value) || 1),
                                  }))
                                }
                                className="w-16 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Dispatch Remarks</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Package handling or transit instructions..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={dispatchImmediately}
                    onChange={(e) => setDispatchImmediately(e.target.checked)}
                    className="h-4 w-4"
                  />
                  <span>Mark status as DISPATCHED immediately upon generating challan PDF</span>
                </label>

                <label className="flex items-start gap-2 cursor-pointer font-semibold text-slate-900">
                  <input
                    type="checkbox"
                    checked={destinationConfirmed}
                    onChange={(e) => setDestinationConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    I confirm the dispatching & receiving destination address, courier/device manifest list, and understand that this Delivery Challan does not replace a GST invoice or required tax documentation.
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || chosenItems.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  <FileCheck2 className="h-4 w-4" />
                  <span>{busy ? 'Generating Challan PDF...' : 'Generate Challan PDF & Save'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
