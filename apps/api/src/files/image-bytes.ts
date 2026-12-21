import { createHash } from 'node:crypto';
import sharp from 'sharp';
import {
  ALLOWED_IMAGE_TYPES,
  detectImageFormat,
  fileTooLargeMessage,
  formatForMime,
  formatLabel,
  MAX_FILE_ASSET_BYTES,
  MAX_IMAGE_PIXELS,
  mimeTypeForFormat,
  normalizeDeclaredMime,
  THUMBNAIL_MAX_EDGE,
  type ImageFormat,
  type ImageMimeType,
} from './file-asset-limits.js';

export type FileRejectionCode =
  | 'empty'
  | 'too-large'
  | 'unsupported-type'
  | 'type-mismatch'
  | 'invalid-image';

/** The bytes are not an allowed image. The message is safe to return to the client. */
export class FileAssetRejectedError extends Error {
  readonly code: FileRejectionCode;

  constructor(code: FileRejectionCode, message: string) {
    super(message);
    this.name = 'FileAssetRejectedError';
    this.code = code;
  }
}

export interface InspectedImage {
  format: ImageFormat;
  mimeType: ImageMimeType;
}

const SHARP_OPTIONS = {
  limitInputPixels: MAX_IMAGE_PIXELS,
  failOn: 'error',
  sequentialRead: true,
} as const;

/**
 * Checks size, the declared type, the file header, and that the bytes decode.
 * `declaredMime` null means the caller did not send a Content-Type.
 */
export async function inspectImage(
  bytes: Buffer,
  declaredMime: string | null,
): Promise<InspectedImage> {
  if (bytes.length === 0) {
    throw new FileAssetRejectedError('empty', 'The file is empty.');
  }
  if (bytes.length > MAX_FILE_ASSET_BYTES) {
    throw new FileAssetRejectedError(
      'too-large',
      fileTooLargeMessage(bytes.length),
    );
  }

  const detected = detectImageFormat(bytes);
  assertDeclaredType(declaredMime, detected);
  if (detected === null) {
    throw new FileAssetRejectedError(
      'unsupported-type',
      `Only ${ALLOWED_IMAGE_TYPES} images are allowed.`,
    );
  }

  const metadata = await readMetadata(bytes);
  if (metadata.format !== detected) {
    throw new FileAssetRejectedError(
      'invalid-image',
      'The file is not a valid JPEG, PNG, or WebP image.',
    );
  }
  return { format: detected, mimeType: mimeTypeForFormat(detected) };
}

/** Builds a WebP thumbnail from image bytes that already passed `inspectImage`. */
export async function renderThumbnail(bytes: Buffer): Promise<Buffer> {
  try {
    const thumbnail = await sharp(bytes, SHARP_OPTIONS)
      .rotate()
      .resize({
        width: THUMBNAIL_MAX_EDGE,
        height: THUMBNAIL_MAX_EDGE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();
    if (thumbnail.length === 0) {
      throw new Error('Thumbnail was empty.');
    }
    return thumbnail;
  } catch (error: unknown) {
    if (error instanceof FileAssetRejectedError) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : 'unknown error';
    throw new Error(`Thumbnail generation failed: ${detail}`, { cause: error });
  }
}

export function sha256Hex(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function assertDeclaredType(
  declaredMime: string | null,
  detected: ImageFormat | null,
): void {
  if (declaredMime === null) {
    return;
  }
  const normalized = normalizeDeclaredMime(declaredMime);
  const declared = formatForMime(normalized);
  if (declared === null) {
    throw new FileAssetRejectedError(
      'unsupported-type',
      `Only ${ALLOWED_IMAGE_TYPES} images are allowed.`,
    );
  }
  if (detected === null) {
    throw new FileAssetRejectedError(
      'type-mismatch',
      `The file is not a ${formatLabel(declared)} image.`,
    );
  }
  if (detected !== declared) {
    throw new FileAssetRejectedError(
      'type-mismatch',
      `The file is a ${formatLabel(detected)} image, but the declared type is ${normalized}.`,
    );
  }
}

async function readMetadata(
  bytes: Buffer,
): Promise<{ format: string | undefined }> {
  try {
    return await sharp(bytes, SHARP_OPTIONS).metadata();
  } catch (error: unknown) {
    if (error instanceof FileAssetRejectedError) {
      throw error;
    }
    throw new FileAssetRejectedError(
      'invalid-image',
      'The file is not a valid JPEG, PNG, or WebP image.',
    );
  }
}
