import type { SellerCategory } from '@masq/api-contracts';

export const SELLER_CATEGORY_OPTIONS: Array<{ value: SellerCategory; label: string }> = [
  { value: 'INDIVIDUAL', label: 'Individual Seller' },
  { value: 'DEALER', label: 'Mobile Dealer' },
  { value: 'BUSINESS', label: 'Business / Company' },
  { value: 'OTHER_AUTHORISED', label: 'Other Authorised Category' },
];

export function validateSellerRegistrationDraft(input: {
  fullName: string;
  primaryPhone: string;
  line1: string;
  city: string;
  state: string;
  postalCode: string;
}): string | null {
  if (input.fullName.trim().length < 2) {
    return 'Seller full name must be at least 2 characters.';
  }
  if (input.primaryPhone.replace(/\D/g, '').length < 10) {
    return 'Enter a valid 10+ digit mobile number.';
  }
  if (input.line1.trim().length < 3 || input.city.trim().length < 2 || input.state.trim().length < 2) {
    return 'Complete street address, city, and state are required.';
  }
  if (!/^[0-9]{6}$/.test(input.postalCode.trim())) {
    return 'PIN code must be exactly 6 digits.';
  }
  return null;
}

export function validateMaskedLastFour(raw: string): string | null {
  const compact = raw.replace(/[\s-]/g, '');
  if (/^\d{12}$/.test(compact)) {
    return 'Do not enter a full 12-digit Aadhaar number. Enter only the last 4 digits.';
  }
  if (!/^[A-Za-z0-9]{4}$/.test(compact)) {
    return 'Enter exactly the last 4 digits or characters.';
  }
  return null;
}
