export function formatInr(amount: string | number | null | undefined): string {
  const num = typeof amount === 'number' ? amount : Number(amount ?? 0);
  if (!Number.isFinite(num)) return 'INR 0.00';
  return `INR ${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.slice(0, 10);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return iso.replace('T', ' ').slice(0, 16);
}

export function statusBadgeClasses(status: string): string {
  switch (status) {
    case 'COMPLETED':
    case 'VERIFIED':
    case 'ACTIVE':
    case 'ISSUED':
    case 'RECEIVED':
    case 'CLEAN':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'PENDING':
    case 'PENDING_APPROVAL':
    case 'PENDING_VERIFICATION':
    case 'MANUAL_REVIEW_REQUIRED':
    case 'DRAFT':
    case 'DISPATCHED':
    case 'HOLD':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'FAILED':
    case 'REJECTED':
    case 'VOIDED':
    case 'CANCELLED':
    case 'SUSPENDED':
    case 'BLOCKED':
    case 'DEACTIVATED':
    case 'EXPIRED':
      return 'bg-red-50 text-red-800 border-red-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}
