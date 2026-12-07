import { useEffect, useState } from 'react';
import { API_ROUTES } from '@masq/api-contracts';
import { Download, Eye, Printer, RefreshCw, Share2, X } from 'lucide-react';
import { useEnterpriseAuth } from '../contexts/EnterpriseAuthContext.tsx';

export interface ReceiptActionTarget {
  id: string;
  receiptNumber: string;
  verificationCode: string | null;
  version?: number;
  issueType?: string;
  status: string;
  reprintCount: number;
  contentUrl: string;
  downloadUrl: string;
}

export function ReceiptActionsBar({
  receipt,
  reprintEndpointPrefix = API_ROUTES.V1.RECEIPTS,
  documentLabel = 'Purchase Receipt',
  onReprintLogged,
}: {
  receipt: ReceiptActionTarget;
  reprintEndpointPrefix?: string;
  documentLabel?: string;
  onReprintLogged?: () => void;
}) {
  const { authFetch, authFetchBlob } = useEnterpriseAuth();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function fetchPdfUrl(): Promise<string | null> {
    const objectUrl = await authFetchBlob(receipt.contentUrl);
    if (!objectUrl) {
      setStatusNote(`Unable to load ${documentLabel.toLowerCase()} PDF. Please check session or permissions.`);
      return null;
    }
    return objectUrl;
  }

  async function handlePreview() {
    setBusy(true);
    setStatusNote(null);
    try {
      const objectUrl = await fetchPdfUrl();
      if (!objectUrl) return;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(objectUrl);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload() {
    setBusy(true);
    setStatusNote(null);
    try {
      const url = await fetchPdfUrl();
      if (!url) return;
      const a = document.createElement('a');
      a.href = url;
      a.download = `${receipt.receiptNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusNote(`Downloaded ${receipt.receiptNumber}.pdf`);
    } finally {
      setBusy(false);
    }
  }

  async function handlePrint(logReprint: boolean) {
    setBusy(true);
    setStatusNote(null);
    try {
      if (logReprint) {
        const rep = await authFetch(`${reprintEndpointPrefix}/${receipt.id}/reprint`, { method: 'POST' });
        if (!rep.success) {
          setStatusNote(rep.error.message);
          return;
        }
        onReprintLogged?.();
      }
      const url = await fetchPdfUrl();
      if (!url) return;
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = url;
      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          setPreviewUrl(url);
        }
        setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(url);
        }, 60_000);
      };
      document.body.appendChild(iframe);
      setStatusNote(logReprint ? 'Reprint logged and sent to print dialog.' : 'Opened print dialog.');
    } finally {
      setBusy(false);
    }
  }

  async function handleShare() {
    setBusy(true);
    setStatusNote(null);
    try {
      const versionStr = receipt.version ? ` (v${receipt.version})` : '';
      const verifyStr = receipt.verificationCode ? ` · Verification Ref: ${receipt.verificationCode}` : '';
      const shareSummary = `MAS Q TRADING ${documentLabel} ${receipt.receiptNumber}${versionStr}${verifyStr}`;
      const url = await fetchPdfUrl();
      if (url) {
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            const blob = await (await fetch(url)).blob();
            const file = new File([blob], `${receipt.receiptNumber}.pdf`, { type: 'application/pdf' });
            const canShareFile =
              typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
            if (canShareFile) {
              await navigator.share({
                title: `${documentLabel} ${receipt.receiptNumber}`,
                text: shareSummary,
                files: [file],
              });
              setStatusNote(`${documentLabel} PDF shared.`);
              return;
            }
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareSummary);
        setStatusNote('Verification reference copied to clipboard for sharing.');
      }
    } catch {
      setStatusNote('Share cancelled.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handlePreview()}
          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <Eye className="h-3 w-3" />
          <span>Preview</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDownload()}
          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <Download className="h-3 w-3" />
          <span>Download</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handlePrint(false)}
          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <Printer className="h-3 w-3" />
          <span>Print</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handlePrint(true)}
          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" />
          <span>Reprint ({receipt.reprintCount})</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleShare()}
          className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
        >
          <Share2 className="h-3 w-3" />
          <span>Share</span>
        </button>
      </div>

      {statusNote && <p className="text-[11px] text-slate-600">{statusNote}</p>}

      {previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="flex h-[88vh] w-full max-w-4xl flex-col rounded-xl bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {receipt.receiptNumber} (v{receipt.version}) · {receipt.status}
                </p>
                <p className="text-xs font-mono text-slate-500">Verify Ref: {receipt.verificationCode}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                  }}
                  className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <iframe title={`Receipt ${receipt.receiptNumber}`} src={previewUrl} className="w-full flex-1 bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
}
