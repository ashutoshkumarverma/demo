export function sanitizeText(value: string): string {
  return value.replace(/\0/g, '').trim();
}

export function normalizePhoneNumber(phone: string): string {
  const trimmed = sanitizeText(phone);
  return trimmed.replace(/[\s()-]/g, '');
}

const ALLOWED_UPLOAD_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export function validateUploadMetadata(mimeType: string, sizeBytes: number): { valid: boolean; reason?: string } {
  if (!ALLOWED_UPLOAD_MIMES.has(mimeType)) {
    return { valid: false, reason: `Unsupported file MIME type: ${mimeType}` };
  }
  const maxBytes = mimeType === 'application/pdf' ? 10 * 1024 * 1024 : 5 * 1024 * 1024;
  if (sizeBytes <= 0 || sizeBytes > maxBytes) {
    return { valid: false, reason: `File size must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB.` };
  }
  return { valid: true };
}
