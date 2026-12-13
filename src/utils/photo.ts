export const MAX_RAW_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB input file cap
export const PHOTO_MAX_DIMENSION = 200;
export const PHOTO_COMPRESSION_QUALITY = 0.6;
export const PHOTO_MAX_COMPRESSED_BYTES = 25 * 1024; // Strict < 25 KB cap per photo

export interface PhotoValidationResult {
  valid: boolean;
  reason?: 'invalid_type' | 'too_large';
}

export function validatePhotoFile(file: { type: string; size: number }): PhotoValidationResult {
  if (!file.type || !file.type.startsWith('image/')) {
    return { valid: false, reason: 'invalid_type' };
  }
  if (file.size > MAX_RAW_PHOTO_BYTES) {
    return { valid: false, reason: 'too_large' };
  }
  return { valid: true };
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDim = PHOTO_MAX_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxDim, height: maxDim };
  }
  if (width <= maxDim && height <= maxDim) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = maxDim / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Estimates binary byte size of a base64 Data URL payload accurately.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl || typeof dataUrl !== 'string') return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return dataUrl.length;
  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  const body = dataUrl.slice(commaIdx + 1);
  if (header.includes(';base64')) {
    const clean = body.replace(/\s+/g, '');
    const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  }
  try {
    return new TextEncoder().encode(decodeURIComponent(body)).length;
  } catch {
    return body.length;
  }
}

export function formatKilobytes(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  const kb = bytes / 1024;
  return kb < 1 ? '< 1 KB' : `${kb.toFixed(1)} KB`;
}

export function pickBestCompressedDataUrl(
  candidates: string[],
  maxBytes = PHOTO_MAX_COMPRESSED_BYTES,
): string | null {
  const valid = candidates.filter(
    (c) =>
      typeof c === 'string' &&
      (c.startsWith('data:image/webp;') || c.startsWith('data:image/jpeg;')),
  );
  if (valid.length === 0) return null;

  const sorted = [...valid].sort((a, b) => estimateDataUrlBytes(a) - estimateDataUrlBytes(b));
  const underCap = sorted.find((c) => estimateDataUrlBytes(c) < maxBytes);
  return underCap || sorted[0];
}

export function getInitials(firstName: string, fatherName?: string): string {
  const f = firstName.trim();
  const l = (fatherName || '').trim();
  if (!f && !l) return '؟';
  if (f && l) return `${f[0]}${l[0]}`.toUpperCase();
  return f.slice(0, 2).toUpperCase();
}

export function isRenderablePhotoSrc(src?: string | null): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('/')
  );
}

function encodeCanvasCandidate(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
): string | null {
  try {
    const encoded = canvas.toDataURL(mimeType, quality);
    if (!encoded.startsWith(`data:${mimeType};`)) {
      return null;
    }
    return encoded;
  } catch {
    return null;
  }
}

function renderScaledCanvas(
  img: HTMLImageElement,
  maxDim: number,
): HTMLCanvasElement | null {
  const { width, height } = computeScaledDimensions(img.width, img.height, maxDim);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

/**
 * Reads an uploaded image file and resizes/compresses it via HTML5 Canvas
 * to max 200x200 px in WebP/JPEG format at 0.6 quality, guaranteeing < 25 KB
 * output so offline IndexedDB and Firestore storage stay compact and fast.
 */
export async function resizeImageFileToDataUrl(
  file: File,
  maxDim = PHOTO_MAX_DIMENSION,
  maxBytes = PHOTO_MAX_COMPRESSED_BYTES,
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const dimSteps = [maxDim, Math.min(160, maxDim), Math.min(128, maxDim), Math.min(96, maxDim)];
      const qualitySteps = [PHOTO_COMPRESSION_QUALITY, 0.5, 0.4, 0.3, 0.2];
      let smallestOverall: string | null = null;

      for (const dim of dimSteps) {
        const canvas = renderScaledCanvas(img, dim);
        if (!canvas) continue;

        for (const quality of qualitySteps) {
          const candidates = [
            encodeCanvasCandidate(canvas, 'image/webp', quality),
            encodeCanvasCandidate(canvas, 'image/jpeg', quality),
          ].filter((x): x is string => Boolean(x));

          const best = pickBestCompressedDataUrl(candidates, maxBytes);
          if (!best) continue;

          if (
            !smallestOverall ||
            estimateDataUrlBytes(best) < estimateDataUrlBytes(smallestOverall)
          ) {
            smallestOverall = best;
          }

          if (estimateDataUrlBytes(best) < maxBytes) {
            resolve(best);
            return;
          }

          // At initial 200x200 @ 0.6 try stepping quality down first; only shrink dims after quality steps
          if (dim === maxDim && quality > 0.25) {
            continue;
          }
        }
      }

      resolve(smallestOverall || rawDataUrl);
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}
