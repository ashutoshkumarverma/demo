import { validateImeiLuhn } from '@masq/shared-types';

export interface CompressedPhotoData {
  fileName: string;
  mimeType: string;
  base64Data: string;
  compressedBytes: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

export async function compressDevicePhoto(
  file: File,
  options?: { quality?: number; maxDimension?: number },
): Promise<CompressedPhotoData> {
  const quality = Math.min(0.95, Math.max(0.4, (options?.quality ?? 78) / 100));
  const maxDim = options?.maxDimension ?? 1600;
  const rawDataUrl = await readFileAsDataUrl(file);

  // Gracefully fall back if Canvas / Image decoding is unavailable (e.g. unit test DOM).
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return {
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      base64Data: rawDataUrl,
      compressedBytes: file.size,
    };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode unavailable'));
      el.src = rawDataUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      return {
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        base64Data: rawDataUrl,
        compressedBytes: file.size,
      };
    }

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        base64Data: rawDataUrl,
        compressedBytes: file.size,
      };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const compressedUrl = canvas.toDataURL('image/jpeg', quality);
    const base64Body = compressedUrl.split(',')[1] ?? '';
    const approxBytes = Math.round((base64Body.length * 3) / 4);
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'device_photo';

    return {
      fileName: `${baseName}.jpg`,
      mimeType: 'image/jpeg',
      base64Data: compressedUrl,
      compressedBytes: approxBytes,
    };
  } catch {
    return {
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      base64Data: rawDataUrl,
      compressedBytes: file.size,
    };
  }
}

export function extractImeiCandidatesFromOcr(rawText: string): string[] {
  const matches = rawText.match(/(?:\d[\s-]?){14}\d/g) ?? [];
  const seen = new Set<string>();
  const valid: string[] = [];
  const other: string[] = [];

  for (const raw of matches) {
    const digits = raw.replace(/\D/g, '');
    if (digits.length !== 15 || seen.has(digits)) continue;
    seen.add(digits);
    if (validateImeiLuhn(digits).isLuhnValid) {
      valid.push(digits);
    } else {
      other.push(digits);
    }
  }
  return [...valid, ...other];
}
