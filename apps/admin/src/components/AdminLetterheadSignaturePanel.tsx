import { useState } from 'react';
import { FileText, Stamp } from 'lucide-react';
import { AdminDeliveryChallansPanel } from './AdminDeliveryChallansPanel.tsx';
import { AdminTermsReceiptsPanel } from './AdminTermsReceiptsPanel.tsx';

export function AdminLetterheadSignaturePanel() {
  const [section, setSection] = useState<'challan_templates' | 'receipt_letterhead'>('challan_templates');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSection('challan_templates')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            section === 'challan_templates'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          <Stamp className="h-3.5 w-3.5" />
          <span>Delivery Challan Letterhead & Signatory</span>
        </button>
        <button
          type="button"
          onClick={() => setSection('receipt_letterhead')}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            section === 'receipt_letterhead'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          <span>Purchase Receipt Letterhead & Logo</span>
        </button>
      </div>

      {section === 'challan_templates' ? (
        <AdminDeliveryChallansPanel mode="templates" />
      ) : (
        <AdminTermsReceiptsPanel mode="letterhead" />
      )}
    </div>
  );
}
