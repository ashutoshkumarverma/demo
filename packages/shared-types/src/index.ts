export type AppInterfaceMode = 'admin' | 'mobile';

export enum SystemRoleCode {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  SUPERVISOR = 'SUPERVISOR',
  EMPLOYEE = 'EMPLOYEE',
  AUDITOR = 'AUDITOR',
}

export enum UserAccountStatus {
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  DEACTIVATED = 'DEACTIVATED',
}

export enum SellerCategory {
  INDIVIDUAL = 'INDIVIDUAL',
  DEALER = 'DEALER',
  BUSINESS = 'BUSINESS',
}

export enum DeviceConditionCode {
  GRADE_A_MINT = 'GRADE_A_MINT',
  GRADE_B_GOOD = 'GRADE_B_GOOD',
  GRADE_C_FAIR = 'GRADE_C_FAIR',
  GRADE_D_DAMAGED = 'GRADE_D_DAMAGED',
}

export enum PurchaseLifecycleStatus {
  DRAFT = 'DRAFT',
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  COMPLETED = 'COMPLETED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  VOIDED = 'VOIDED',
}

export enum ImeiDuplicateStatus {
  CLEAR = 'CLEAR',
  INTRA_PURCHASE_DUPLICATE = 'INTRA_PURCHASE_DUPLICATE',
  ACTIVE_DUPLICATE = 'ACTIVE_DUPLICATE',
  HISTORICAL_VOIDED = 'HISTORICAL_VOIDED',
  LEGITIMATE_MULTI_RECORD = 'LEGITIMATE_MULTI_RECORD',
}

export interface ImeiValidationResult {
  normalized: string;
  isFormatValid: boolean;
  isLuhnValid: boolean;
  error?: string;
}

/**
 * Validates a 15-digit IMEI using the standard Luhn (mod-10) check digit algorithm.
 * Pure domain logic shared between API, Admin, and Mobile Clean Architecture layers.
 */
export function validateImeiLuhn(rawImei: string): ImeiValidationResult {
  const normalized = rawImei.replace(/[\s-]/g, '');
  if (!/^\d{15}$/.test(normalized)) {
    return {
      normalized,
      isFormatValid: false,
      isLuhnValid: false,
      error: 'IMEI must contain exactly 15 numeric digits.',
    };
  }

  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let digit = Number(normalized[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }

  const isLuhnValid = sum % 10 === 0;
  return {
    normalized,
    isFormatValid: true,
    isLuhnValid,
    error: isLuhnValid ? undefined : 'IMEI failed Luhn check-digit verification.',
  };
}

/**
 * Masks sensitive national/government identifiers leaving at most the last 4 characters visible.
 */
export function maskSensitiveIdentifier(rawIdentifier: string): string {
  const clean = rawIdentifier.replace(/\s+/g, '');
  if (clean.length <= 4) {
    return 'XXXX';
  }
  const tail = clean.slice(-4);
  return `XXXX-XXXX-${tail}`;
}
