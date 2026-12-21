import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { catchError, from, mergeAll, type Observable } from 'rxjs';
import {
  MAX_FILE_ASSET_BYTES,
  MAX_FILE_ASSET_LABEL,
} from './file-asset-limits.js';

/** Multipart field `file`, held in memory. The limit matches the FileAsset service. */
@Injectable()
export class ImageUploadInterceptor implements NestInterceptor {
  private readonly upload = new (FileInterceptor('file', {
    storage: memoryStorage(),
    limits: {
      fileSize: MAX_FILE_ASSET_BYTES,
      files: 1,
      fields: 4,
      parts: 6,
      fieldSize: 1024,
    },
  }))();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    // FileInterceptor.intercept is async and resolves to the handler observable.
    return from(this.upload.intercept(context, next)).pipe(
      mergeAll(),
      catchError((error: unknown) => {
        throw uploadHttpError(error);
      }),
    );
  }
}

export interface ReceivedUpload {
  buffer: Buffer;
  mimetype: string;
}

export function readUpload(file: unknown): ReceivedUpload {
  if (!isReceivedUpload(file)) {
    throw new Error('Choose a JPEG, PNG, or WebP image.');
  }
  return { buffer: file.buffer, mimetype: file.mimetype };
}

function isReceivedUpload(
  file: unknown,
): file is { buffer: Buffer; mimetype: string } {
  if (typeof file !== 'object' || file === null) {
    return false;
  }
  const record = file as { buffer?: unknown; mimetype?: unknown };
  return Buffer.isBuffer(record.buffer) && typeof record.mimetype === 'string';
}

function uploadHttpError(error: unknown): unknown {
  if (
    error instanceof PayloadTooLargeException &&
    limitCode(error.cause) === 'LIMIT_FILE_SIZE'
  ) {
    return new PayloadTooLargeException(
      `File is larger than the ${MAX_FILE_ASSET_LABEL} limit.`,
    );
  }
  const code = limitCode(error);
  if (code === 'LIMIT_FILE_SIZE') {
    return new PayloadTooLargeException(
      `File is larger than the ${MAX_FILE_ASSET_LABEL} limit.`,
    );
  }
  if (code !== null && code.startsWith('LIMIT_')) {
    return new BadRequestException('The upload could not be read.');
  }
  return error;
}

function limitCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }
  return typeof error.code === 'string' ? error.code : null;
}
