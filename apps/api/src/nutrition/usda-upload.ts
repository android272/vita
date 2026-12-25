import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { catchError, from, mergeAll, type Observable } from 'rxjs';
import { createUsdaTempDir } from './usda-temp.js';
import {
  USDA_ZIP_MAX_COMPRESSED_BYTES,
  USDA_ZIP_MAX_COMPRESSED_LABEL,
} from './usda-zip.js';

export interface UsdaReceivedZip {
  path: string;
  workDir: string;
  originalname: string;
  size: number;
}

/** Multipart field `file`, written to a managed temp directory. */
@Injectable()
export class UsdaZipUploadInterceptor implements NestInterceptor {
  private readonly upload = new (FileInterceptor('file', {
    storage: diskStorage({
      destination: (_req, _file, callback) => {
        createUsdaTempDir()
          .then((directory) => {
            callback(null, directory);
          })
          .catch((error: unknown) => {
            callback(
              error instanceof Error ? error : new Error('upload failed'),
              '',
            );
          });
      },
      filename: (_req, _file, callback) => {
        callback(null, 'upload.zip');
      },
    }),
    limits: {
      fileSize: USDA_ZIP_MAX_COMPRESSED_BYTES,
      files: 1,
      fields: 4,
      parts: 6,
      fieldSize: 1024,
    },
  }))();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return from(this.upload.intercept(context, next)).pipe(
      mergeAll(),
      catchError((error: unknown) => {
        throw uploadHttpError(error);
      }),
    );
  }
}

export function readUsdaZipUpload(file: unknown): UsdaReceivedZip {
  if (!isReceivedZip(file)) {
    throw new BadRequestException('Choose a USDA CSV zip file.');
  }
  const workDir = file.destination;
  return {
    path: file.path,
    workDir,
    originalname: file.originalname,
    size: file.size,
  };
}

function isReceivedZip(file: unknown): file is {
  path: string;
  destination: string;
  originalname: string;
  size: number;
} {
  if (typeof file !== 'object' || file === null) {
    return false;
  }
  const record = file as {
    path?: unknown;
    destination?: unknown;
    originalname?: unknown;
    size?: unknown;
  };
  return (
    typeof record.path === 'string' &&
    typeof record.destination === 'string' &&
    typeof record.originalname === 'string' &&
    typeof record.size === 'number'
  );
}

function uploadHttpError(error: unknown): unknown {
  const code = limitCode(error);
  if (error instanceof PayloadTooLargeException || code === 'LIMIT_FILE_SIZE') {
    return new PayloadTooLargeException(
      `USDA zip is larger than the ${USDA_ZIP_MAX_COMPRESSED_LABEL} limit.`,
    );
  }
  if (code !== null && code.startsWith('LIMIT_')) {
    return new BadRequestException('The USDA zip upload could not be read.');
  }
  return error;
}

function limitCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }
  return typeof error.code === 'string' ? error.code : null;
}
