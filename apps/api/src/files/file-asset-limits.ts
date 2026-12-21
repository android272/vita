/** 10 MiB. The FileAsset status check in PostgreSQL uses the same number. */
export const MAX_FILE_ASSET_BYTES = 10 * 1024 * 1024;

export const MAX_FILE_ASSET_LABEL = '10 MiB';

/** Longest edge of a generated thumbnail, in pixels. */
export const THUMBNAIL_MAX_EDGE = 512;

/** Reject decoded images larger than this so a small file cannot expand without bound. */
export const MAX_IMAGE_PIXELS = 40_000_000;

export const IMAGE_FORMATS = ['jpeg', 'png', 'webp'] as const;

export type ImageFormat = (typeof IMAGE_FORMATS)[number];

export const IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

export const ALLOWED_IMAGE_TYPES = 'JPEG, PNG, and WebP';

export function fileTooLargeMessage(byteSize: number): string {
  return `File is ${byteSize} bytes, which is larger than the ${MAX_FILE_ASSET_LABEL} limit.`;
}

export function formatLabel(format: ImageFormat): string {
  switch (format) {
    case 'jpeg':
      return 'JPEG';
    case 'png':
      return 'PNG';
    case 'webp':
      return 'WebP';
    default: {
      const unexpected: never = format;
      throw new Error(`Unexpected image format ${String(unexpected)}.`);
    }
  }
}

export function mimeTypeForFormat(format: ImageFormat): ImageMimeType {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    default: {
      const unexpected: never = format;
      throw new Error(`Unexpected image format ${String(unexpected)}.`);
    }
  }
}

export function extensionForMime(mimeType: string): string {
  switch (mimeType) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      throw new Error(`Unexpected image type ${mimeType}.`);
  }
}

/**
 * Reads a declared Content-Type.
 * Parameters are ignored. `image/jpg` is accepted as JPEG.
 * Any other value is returned trimmed and lowercased so the caller can reject it.
 */
export function normalizeDeclaredMime(value: string): string {
  const separator = value.indexOf(';');
  const base = (separator === -1 ? value : value.slice(0, separator))
    .trim()
    .toLowerCase();
  if (base === 'image/jpg' || base === 'image/pjpeg') {
    return 'image/jpeg';
  }
  return base;
}

export function formatForMime(mimeType: string): ImageFormat | null {
  switch (normalizeDeclaredMime(mimeType)) {
    case 'image/jpeg':
      return 'jpeg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return null;
  }
}

/**
 * Identifies JPEG, PNG, or WebP from the file header.
 * A match is not proof the file decodes. Callers still decode it.
 */
export function detectImageFormat(bytes: Buffer): ImageFormat | null {
  if (isJpeg(bytes)) {
    return 'jpeg';
  }
  if (isPng(bytes)) {
    return 'png';
  }
  if (isWebp(bytes)) {
    return 'webp';
  }
  return null;
}

function isJpeg(bytes: Buffer): boolean {
  return (
    byteAt(bytes, 0) === 0xff &&
    byteAt(bytes, 1) === 0xd8 &&
    byteAt(bytes, 2) === 0xff
  );
}

function isPng(bytes: Buffer): boolean {
  return (
    byteAt(bytes, 0) === 0x89 &&
    byteAt(bytes, 1) === 0x50 &&
    byteAt(bytes, 2) === 0x4e &&
    byteAt(bytes, 3) === 0x47 &&
    byteAt(bytes, 4) === 0x0d &&
    byteAt(bytes, 5) === 0x0a &&
    byteAt(bytes, 6) === 0x1a &&
    byteAt(bytes, 7) === 0x0a
  );
}

function isWebp(bytes: Buffer): boolean {
  return (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  );
}

function byteAt(bytes: Buffer, index: number): number | undefined {
  return bytes[index];
}
